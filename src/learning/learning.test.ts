import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  createEnvironmentBackup,
  evidencesCsv,
  parseCsv,
  prepareRestore,
  questionsCsv,
  snapshotToMarkdown,
  snapshotToObsidianMarkdown,
  sourcesCsv,
  validateEnvironmentBackup
} from './backup';
import { LearningRepository, guardedWrite, StorageQuotaError } from './database';
import { adaptiveRecommendations, intelligentSession, learningAnalytics, summarizeMastery } from './mastery';
import { dueQuestions, forecastLoad, ratingFromOutcome, retrievability, scheduleMemory } from './memory';
import { isOfficialBiblicalUrl, validateSourcePolicy } from './policy';
import { analyzeQuality } from './quality';
import { socraticSteps, tutorFeedback } from './tutor';
import type { Concept, Evidence, Expression, Question, Source } from './types';
import { clearProtectionReasons, currentProtectionState, setProtectionReason } from './work-protection';

let counter = 0;
function repo(): LearningRepository {
  counter += 1;
  return new LearningRepository(`muse-lab-test-${counter}-${Date.now()}`);
}

function source(ambiente: Source['ambiente'], overrides: Partial<Source> = {}): Source {
  return {
    id: '', ambiente, createdAt: '', updatedAt: '', revision: 0,
    titolo: 'Fonte di prova', riferimento: 'Capitolo 1, paragrafo 2',
    url: ambiente === 'biblico' ? 'https://wol.jw.org/it/wol/h/r6/lp-i' : 'https://example.org/fonte',
    origine: ambiente === 'biblico' ? 'riferimento-ufficiale' : 'fonte-generale',
    provenienza: 'Consultata direttamente', statoVerifica: ambiente === 'biblico' ? 'verificata' : 'da-verificare',
    notaPersonale: 'Nota distinta', consultataIl: '2026-12-30', stato: 'confermato',
    analisi: { ideaPrincipale: 'Idea', puntiChiave: 'Punti', domandeAperte: '', incertezze: '' },
    ...overrides
  };
}

function concept(ambiente: Concept['ambiente'], sourceId: string): Concept {
  return {
    id: '', ambiente, createdAt: '', updatedAt: '', revision: 0, sourceId,
    titolo: 'Concetto di prova', spiegazione: 'Spiegazione con parole proprie.', stato: 'confermato',
    analisi: { definizione: 'Definizione', esempi: 'Esempio', controesempi: 'Limite', collegamentiTesto: '' }
  };
}

function question(ambiente: Question['ambiente'], conceptId: string, sourceId: string): Question {
  return {
    id: '', ambiente, createdAt: '', updatedAt: '', revision: 0, conceptId, sourceId,
    testo: 'Che cosa significa il concetto?', capacita: 'spiegare',
    criteri: 'Definizione, motivo ed esempio.', indizio: 'Parti dalla definizione.', stato: 'confermato',
    dueAt: new Date().toISOString(), intervalDays: 0, stability: 1, difficulty: 5, reps: 0, lapses: 0
  };
}

async function seed(repository: LearningRepository, ambiente: 'generale' | 'biblico') {
  await repository.initialize();
  const savedSource = await repository.saveSource(ambiente, source(ambiente));
  const savedConcept = await repository.saveConcept(ambiente, concept(ambiente, savedSource.id));
  const savedQuestion = await repository.saveQuestion(
    ambiente,
    question(ambiente, savedConcept.id, savedSource.id)
  );
  const answer = await repository.saveAnswer(ambiente, {
    id: '', ambiente, createdAt: '', updatedAt: '', revision: 0,
    questionId: savedQuestion.id, testo: 'Risposta completa con definizione, motivo ed esempio.',
    indizioUsato: false, tipo: 'iniziale', submittedAt: new Date().toISOString()
  });
  const evidence: Evidence = {
    id: '', ambiente, createdAt: '', updatedAt: '', revision: 0,
    questionId: savedQuestion.id, answerId: answer.id, capacita: 'spiegare',
    criteri: savedQuestion.criteri, esito: 'solida', incertezza: 'bassa',
    origineValutazione: 'proposta-ai', autoreValutazione: 'AI esterna',
    statoRevisione: 'confermata', confermataDa: 'Utente',
    nota: 'Origine AI conservata dopo conferma.', ratingMemoria: 'good', revisions: []
  };
  const savedEvidence = await repository.saveEvidence(ambiente, evidence);
  return { source: savedSource, concept: savedConcept, question: savedQuestion, answer, evidence: savedEvidence };
}

describe('Fondamenta e separazione ambienti', () => {
  it('mantiene database e contenuti separati', async () => {
    const repository = repo();
    await seed(repository, 'generale');
    const biblical = await repository.snapshot('biblico');
    expect(biblical.sources).toHaveLength(0);
    expect((await repository.snapshot('generale')).sources).toHaveLength(1);
    await expect(
      repository.saveConcept('biblico', concept('biblico', 'fonte-generale-inesistente'))
    ).rejects.toThrow(/fonte collegata non trovata/);
    await repository.close();
  });

  it('applica la politica biblica JW.ORG/WOL e quarantena', async () => {
    const repository = repo();
    await repository.initialize();
    expect(isOfficialBiblicalUrl('https://www.jw.org/it/')).toBe(true);
    expect(isOfficialBiblicalUrl('https://wol.jw.org/it/wol/h/r6/lp-i')).toBe(true);
    expect(isOfficialBiblicalUrl('https://example.org')).toBe(false);
    const external = await repository.saveSource(
      'biblico',
      source('biblico', {
        url: 'https://example.org/esterna',
        origine: 'riferimento-ufficiale',
        statoVerifica: 'verificata'
      })
    );
    expect(external.statoVerifica).toBe('quarantena');
    expect(external.origine).not.toBe('riferimento-ufficiale');
    expect(
      validateSourcePolicy('biblico', {
        url: 'https://example.org',
        origine: 'fonte-generale',
        statoVerifica: 'verificata',
        riferimento: 'x'
      }).length
    ).toBeGreaterThan(0);
    await repository.close();
  });

  it('salva bozze recuperabili e deduplica allegati tramite hash', async () => {
    const repository = repo();
    await repository.initialize();
    await repository.saveDraft('generale', 'risposta', '', { testo: 'Bozza recuperabile' });
    expect((await repository.loadDraft('generale', 'risposta'))?.payload.testo).toBe('Bozza recuperabile');
    const bytes = new TextEncoder().encode('allegato');
    const first = await repository.addAttachment('generale', { nome: 'a.txt', tipo: 'text/plain', bytes });
    const second = await repository.addAttachment('generale', { nome: 'b.txt', tipo: 'text/plain', bytes });
    expect(second.hash).toBe(first.hash);
    expect((await repository.snapshot('generale')).attachments).toHaveLength(1);
    await repository.close();
  });

  it('segnala errori quota senza trasformarli in successo', async () => {
    await expect(
      guardedWrite(async () => {
        throw new DOMException('quota', 'QuotaExceededError');
      })
    ).rejects.toBeInstanceOf(StorageQuotaError);
  });

  it('protezione attività blocca finché il motivo è attivo', () => {
    clearProtectionReasons();
    expect(setProtectionReason('bozza', true).blocked).toBe(true);
    expect(currentProtectionState().reasons).toContain('bozza');
    expect(setProtectionReason('bozza', false).blocked).toBe(false);
  });
});

describe('Backup, candidata, attivazione e ritorno', () => {
  it('esporta, valida checksum/relazioni, ripristina e torna indietro', async () => {
    const repository = repo();
    const seeded = await seed(repository, 'generale');
    await repository.addAttachment('generale', {
      nome: 'prova.txt', tipo: 'text/plain', bytes: new TextEncoder().encode('contenuto')
    });
    const backup = await createEnvironmentBackup(repository, 'generale');
    expect(backup.manifest.counts.sources).toBe(1);
    expect((await validateEnvironmentBackup(backup, 'generale')).report.valid).toBe(true);
    expect((await validateEnvironmentBackup(backup, 'biblico')).report.valid).toBe(false);

    const tampered = structuredClone(backup);
    tampered.data.sources[0].titolo = 'Modificata';
    const tamperedReport = await validateEnvironmentBackup(tampered, 'generale');
    expect(tamperedReport.report.valid).toBe(false);
    expect(tamperedReport.report.checksumValid).toBe(false);

    await repository.saveSource('generale', source('generale', { titolo: 'Seconda fonte' }));
    expect((await repository.snapshot('generale')).sources).toHaveLength(2);

    const prepared = await prepareRestore(repository, 'generale', backup);
    expect(prepared.report.valid).toBe(true);
    expect(prepared.operation?.state).toBe('ready');
    expect((await repository.snapshot('generale')).sources).toHaveLength(2);

    await repository.activateCandidate('generale', prepared.operation!.id);
    expect((await repository.snapshot('generale')).sources).toHaveLength(1);
    expect((await repository.snapshot('generale')).sources[0].id).toBe(seeded.source.id);

    await repository.saveSource('generale', source('generale', { titolo: 'Modifica successiva' }));
    await expect(repository.rollback('generale', false)).rejects.toThrow(/modifiche successive/);
    await repository.rollback('generale', true);
    expect((await repository.snapshot('generale')).sources).toHaveLength(2);
    await repository.close();
  });

  it('rifiuta relazioni e allegati incoerenti', async () => {
    const repository = repo();
    await seed(repository, 'generale');
    const backup = await createEnvironmentBackup(repository, 'generale');
    const broken = structuredClone(backup);
    broken.data.concepts[0].sourceId = 'mancante';
    const report = await validateEnvironmentBackup(broken, 'generale');
    expect(report.report.valid).toBe(false);
    expect(report.report.errors.join(' ')).toMatch(/senza fonte valida|Checksum/);
    await repository.close();
  });

  it('recupera operazioni interrotte proteggendo la generazione attiva', async () => {
    const repository = repo();
    await repository.initialize();
    await repository.recordOperation({
      id: 'operazione-interrotta', ambiente: 'generale', type: 'restore',
      state: 'building-candidate', startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(), detail: 'Test'
    });
    await repository.reconcileInterruptedOperations();
    const operations = await repository.listOperations('generale');
    expect(operations.find((item) => item.id === 'operazione-interrotta')?.state).toBe('interrupted');
    expect(await repository.getGenerationByRole('generale', 'active')).toBeTruthy();
    await repository.close();
  });
});

describe('Comprensione, apprendimento e memoria', () => {
  it('collega fonte, concetto, domanda, risposta e prova', async () => {
    const repository = repo();
    const seeded = await seed(repository, 'biblico');
    const snapshot = await repository.snapshot('biblico');
    expect(snapshot.concepts[0].sourceId).toBe(seeded.source.id);
    expect(snapshot.questions[0].conceptId).toBe(seeded.concept.id);
    expect(snapshot.answers[0].questionId).toBe(seeded.question.id);
    expect(snapshot.evidences[0].origineValutazione).toBe('proposta-ai');
    expect(snapshot.evidences[0].statoRevisione).toBe('confermata');
    await repository.close();
  });

  it('tutor socratico progressivo e feedback senza risposta pronta', () => {
    const steps = socraticSteps();
    expect(steps).toHaveLength(5);
    expect(steps.map((step) => step.stage)).toEqual(['osserva', 'spiega', 'collega', 'verifica', 'applica']);
    expect(tutorFeedback('', '')).toMatch(/Scrivi prima/);
    expect(tutorFeedback('Breve', '')).toMatch(/molto breve/);
  });

  it('pianifica recuperi con stabilità e difficoltà trasparenti', () => {
    const base = { stability: 1, difficulty: 5, reps: 0, lapses: 0 };
    const good = scheduleMemory(base, 'good', new Date('2026-12-30T00:00:00Z'));
    const again = scheduleMemory({ ...base, reps: 2, stability: 10 }, 'again', new Date('2026-12-30T00:00:00Z'));
    expect(good.intervalDays).toBeGreaterThan(1);
    expect(again.lapses).toBe(1);
    expect(retrievability(0, 10)).toBe(1);
    expect(ratingFromOutcome('solida', true)).toBe('hard');
    expect(dueQuestions([{ dueAt: '2026-12-29T00:00:00Z' } as Question], new Date('2026-12-30T00:00:00Z'))).toHaveLength(1);
    expect(forecastLoad([{ dueAt: '2026-12-29T00:00:00Z' } as Question], 3, new Date('2026-12-30T00:00:00Z'))[0].overdue).toBe(1);
  });
});

describe('Espressione, adattività, qualità ed ecosistema', () => {
  it('versiona espressioni, sessioni e import AI in quarantena', async () => {
    const repository = repo();
    const seeded = await seed(repository, 'generale');
    const expression: Expression = {
      id: '', ambiente: 'generale', createdAt: '', updatedAt: '', revision: 0,
      tipo: 'commento-breve', titolo: 'Commento', corpo: 'Prima versione.',
      sourceIds: [seeded.source.id], conceptIds: [seeded.concept.id],
      criteri: 'Chiarezza e riferimento.', stato: 'bozza', versione: 1
    };
    const saved = await repository.saveExpression('generale', expression);
    const updated = await repository.saveExpression('generale', { ...saved, corpo: 'Seconda versione più chiara.' });
    expect(updated.versione).toBe(2);
    expect((await repository.snapshot('generale')).expressionVersions).toHaveLength(2);

    const session = await repository.saveSession('generale', {
      id: '', ambiente: 'generale', createdAt: '', updatedAt: '', revision: 0,
      titolo: 'Sessione', obiettivo: 'Comprendere', stato: 'in-corso',
      startedAt: new Date().toISOString(), attivita: ['Tutor'], tutorTranscript: [], notaFinale: ''
    });
    await repository.saveSession('generale', { ...session, stato: 'completata', completedAt: new Date().toISOString() });

    const ai = await repository.saveAiImport('generale', {
      id: '', ambiente: 'generale', createdAt: '', updatedAt: '', revision: 0,
      titolo: 'Proposta AI', contesto: '{}', risposta: 'Da verificare',
      contestoHash: 'a'.repeat(64), stato: 'quarantena', notaRevisione: ''
    });
    expect(ai.stato).toBe('quarantena');
    const snapshot = await repository.snapshot('generale');
    expect(analyzeQuality(snapshot).some((issue) => issue.category === 'ai-quarantena')).toBe(true);
    await repository.close();
  });

  it('analytics, padronanza e sessione 15 minuti usano prove reali', async () => {
    const repository = repo();
    await seed(repository, 'generale');
    const snapshot = await repository.snapshot('generale');
    const mastery = summarizeMastery(snapshot);
    expect(mastery).toHaveLength(6);
    expect(mastery.find((item) => item.capacita === 'spiegare')?.aiUnconfirmed).toBe(0);
    expect(learningAnalytics(snapshot).evidences).toBe(1);
    expect(adaptiveRecommendations(snapshot).length).toBeGreaterThan(0);
    const plan = intelligentSession(snapshot);
    expect(plan.totalMinutes).toBe(15);
    expect(plan.activities.reduce((sum, item) => sum + item.minutes, 0)).toBe(15);
    await repository.close();
  });

  it('qualità segnala duplicati, criteri e fonti non verificate senza correggere', async () => {
    const repository = repo();
    await repository.initialize();
    const first = await repository.saveSource('generale', source('generale', { riferimento: '' }));
    await repository.saveSource('generale', source('generale', { riferimento: '' }));
    const conceptSaved = await repository.saveConcept('generale', concept('generale', first.id));
    await repository.saveQuestion('generale', {
      ...question('generale', conceptSaved.id, first.id), criteri: ''
    });
    const issues = analyzeQuality(await repository.snapshot('generale'));
    expect(issues.some((issue) => issue.category === 'duplicato-probabile')).toBe(true);
    expect(issues.some((issue) => issue.category === 'fonte-senza-riferimento')).toBe(true);
    expect(issues.some((issue) => issue.category === 'domanda-senza-criteri')).toBe(true);
    await repository.close();
  });

  it('export Markdown, Obsidian e CSV sono leggibili e importabili', async () => {
    const repository = repo();
    await seed(repository, 'generale');
    const snapshot = await repository.snapshot('generale');
    expect(snapshotToMarkdown(snapshot)).toContain('Non sostituisce il backup JSON completo');
    expect(snapshotToObsidianMarkdown(snapshot)).toContain('muse_lab_tipo: fonte');
    expect(parseCsv(sourcesCsv(snapshot))[0].titolo).toBe('Fonte di prova');
    expect(parseCsv(questionsCsv(snapshot))[0].domanda).toContain('Che cosa significa');
    expect(parseCsv(evidencesCsv(snapshot))[0].origine_valutazione).toBe('proposta-ai');
    await repository.close();
  });
});
