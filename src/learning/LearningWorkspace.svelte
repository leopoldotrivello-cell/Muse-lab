<script lang="ts">
  import type { Ambiente } from '../core/environment';
  import { nomeAmbiente } from '../core/environment';
  import {
    createEnvironmentBackup,
    evidencesCsv,
    parseCsv,
    prepareRestore,
    questionsCsv,
    snapshotToMarkdown,
    snapshotToObsidianMarkdown,
    sourcesCsv,
    toCsv
  } from './backup';
  import { sha256Hex } from './crypto';
  import { emptySnapshot, learningRepository } from './database';
  import { adaptiveRecommendations, intelligentSession, learningAnalytics, summarizeMastery } from './mastery';
  import { dueQuestions, forecastLoad, ratingFromOutcome, scheduleMemory } from './memory';
  import { avvisoVerificaBiblica, isOfficialBiblicalUrl } from './policy';
  import { analyzeQuality } from './quality';
  import { formatBytes, storageHealth, type StorageHealth } from './storage-health';
  import { socraticSteps, tutorFeedback } from './tutor';
  import {
    capacitaLabels,
    type AiImport,
    type Capacita,
    type Concept,
    type EnvironmentSnapshot,
    type Evidence,
    type Expression,
    type GenerationRecord,
    type OperationRecord,
    type Question,
    type Relation,
    type Source,
    type StudySession
  } from './types';
  import { setProtectionReason } from './work-protection';

  let { ambiente }: { ambiente: Ambiente } = $props();

  type Section = 'percorso' | 'mappa' | 'tutor' | 'memoria' | 'espressione' | 'adattivita' | 'dati';
  let section = $state<Section>('percorso');
  let snapshot = $state<EnvironmentSnapshot>(emptySnapshot('generale'));
  let loading = $state(true);
  let loadedAmbiente = $state<Ambiente | ''>('');
  let message = $state('');
  let error = $state('');
  let draftStatus = $state('Nessuna bozza in attesa');
  let search = $state('');
  let health = $state<StorageHealth | null>(null);
  let generations = $state<GenerationRecord[]>([]);
  let operations = $state<OperationRecord[]>([]);
  let restoreReport = $state('');
  let readyOperationId = $state('');
  let rollbackConfirm = $state(false);
  let operationBusy = $state(false);

  const todayLocal = () => {
    const now = new Date();
    return [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0')
    ].join('-');
  };
  const blankSource = (amb: Ambiente = ambiente) => ({
    id: '', titolo: '', riferimento: '', url: '',
    origine: amb === 'biblico' ? 'riferimento-ufficiale' : 'fonte-generale', provenienza: '',
    statoVerifica: 'da-verificare', notaPersonale: '', consultataIl: todayLocal(),
    attachmentHash: '', stato: 'bozza', ideaPrincipale: '', puntiChiave: '', domandeAperte: '', incertezze: ''
  });
  const blankConcept = () => ({
    id: '', sourceId: '', titolo: '', spiegazione: '', stato: 'bozza',
    definizione: '', esempi: '', controesempi: '', collegamentiTesto: ''
  });
  const blankQuestion = () => ({
    id: '', conceptId: '', testo: '', capacita: 'comprendere' as Capacita,
    criteri: '', indizio: '', stato: 'bozza'
  });
  const blankAnswer = () => ({ questionId: '', testo: '', indizioUsato: false, tipo: 'iniziale' as 'iniziale' | 'recupero' | 'tutor' });
  const blankEvidence = () => ({
    answerId: '', esito: 'parziale', incertezza: 'media', origineValutazione: 'autovalutazione',
    autoreValutazione: 'Utente', statoRevisione: 'non-revisionata', nota: '', ratingMemoria: 'hard'
  });
  const blankExpression = () => ({
    id: '', tipo: 'spiegazione', titolo: '', corpo: '', sourceIds: [] as string[],
    conceptIds: [] as string[], criteri: '', stato: 'bozza'
  });

  let sourceForm = $state(blankSource());
  let conceptForm = $state(blankConcept());
  let questionForm = $state(blankQuestion());
  let answerForm = $state(blankAnswer());
  let evidenceForm = $state(blankEvidence());
  let expressionForm = $state(blankExpression());
  let relationForm = $state({ fromType: 'concetto', fromId: '', toType: 'concetto', toId: '', tipo: 'collegato a', nota: '', verificata: false });
  let aiForm = $state({ titolo: '', contesto: '', risposta: '', notaRevisione: '' });
  let demoActive = $state(false);
  let formsBeforeDemo = $state<{
    sourceForm: ReturnType<typeof blankSource>;
    conceptForm: ReturnType<typeof blankConcept>;
    questionForm: ReturnType<typeof blankQuestion>;
    answerForm: ReturnType<typeof blankAnswer>;
    evidenceForm: ReturnType<typeof blankEvidence>;
    expressionForm: ReturnType<typeof blankExpression>;
    relationForm: typeof relationForm;
    aiForm: typeof aiForm;
    tutorAnswer: string;
  } | null>(null);
  let tutorStage = $state(0);
  let tutorAnswer = $state('');
  let tutorFeedbackText = $state('');
  let activeSessionId = $state('');
  let compareVersionId = $state('');
  let importKind = $state('fonti-csv');

  const filteredSources = $derived(snapshot.sources.filter((item) => matches(item)));
  const filteredConcepts = $derived(snapshot.concepts.filter((item) => matches(item)));
  const filteredQuestions = $derived(snapshot.questions.filter((item) => matches(item)));
  const due = $derived(dueQuestions(snapshot.questions));
  const quality = $derived(analyzeQuality(snapshot));
  const mastery = $derived(summarizeMastery(snapshot));
  const analytics = $derived(learningAnalytics(snapshot));
  const recommendations = $derived(adaptiveRecommendations(snapshot));
  const sessionPlan = $derived(intelligentSession(snapshot));
  const forecast = $derived(forecastLoad(snapshot.questions));
  const selectedSource = $derived(snapshot.sources.find((item) => item.id === conceptForm.sourceId));
  const selectedConcept = $derived(snapshot.concepts.find((item) => item.id === questionForm.conceptId));
  const selectedQuestion = $derived(snapshot.questions.find((item) => item.id === answerForm.questionId));
  const tutorSteps = $derived(socraticSteps(selectedSource, selectedConcept, selectedQuestion));
  const compareVersion = $derived(snapshot.expressionVersions.find((item) => item.id === compareVersionId));
  const graphNodes = $derived([
    ...snapshot.sources.map((item) => ({ id: item.id, type: 'fonte', label: item.titolo })),
    ...snapshot.concepts.map((item) => ({ id: item.id, type: 'concetto', label: item.titolo })),
    ...snapshot.questions.map((item) => ({ id: item.id, type: 'domanda', label: item.testo })),
    ...snapshot.expressions.map((item) => ({ id: item.id, type: 'espressione', label: item.titolo }))
  ].slice(0, 40));
  const positionedGraphNodes = $derived(
    graphNodes.map((node, index) => ({ ...node, ...nodePosition(index, graphNodes.length) }))
  );
  const graphLines = $derived(
    graphEdges().map((edge) => {
      const from = positionedGraphNodes.find((node) => node.id === edge.from)!;
      const to = positionedGraphNodes.find((node) => node.id === edge.to)!;
      return { ...edge, x1: from.x, y1: from.y, x2: to.x, y2: to.y };
    })
  );

  function matches(value: unknown): boolean {
    const needle = search.trim().toLocaleLowerCase('it');
    return !needle || JSON.stringify(value).toLocaleLowerCase('it').includes(needle);
  }

  function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
  }

  function fillDemoFields() {
    if (!demoActive) {
      formsBeforeDemo = clone({
        sourceForm,
        conceptForm,
        questionForm,
        answerForm,
        evidenceForm,
        expressionForm,
        relationForm,
        aiForm,
        tutorAnswer
      });
    }

    const biblico = ambiente === 'biblico';
    sourceForm = {
      ...blankSource(ambiente),
      titolo: biblico
        ? '[Dimostrazione] Titolo della pubblicazione o dell’articolo'
        : '[Dimostrazione] Come funziona la ripetizione dilazionata',
      riferimento: biblico
        ? 'Sostituisci con pubblicazione, capitolo/pagina e paragrafo preciso'
        : 'Esempio dimostrativo — sostituisci con opera, capitolo e pagina della tua fonte',
      url: biblico ? 'https://wol.jw.org/' : '',
      origine: biblico ? 'riferimento-ufficiale' : 'fonte-generale',
      provenienza: biblico
        ? 'Dimostrazione: qui indicherai che il riferimento è stato consultato direttamente su WOL o JW.ORG.'
        : 'Dimostrazione: qui indicherai da dove proviene la fonte e come l’hai ottenuta.',
      statoVerifica: 'da-verificare',
      notaPersonale:
        'Nota personale dimostrativa: questa osservazione è mia e resta distinta dal contenuto della fonte.',
      stato: 'bozza',
      ideaPrincipale: biblico
        ? 'Dimostrazione: scrivi qui, con parole tue, l’idea principale realmente presente nel riferimento consultato.'
        : 'Ripassare poco prima di dimenticare rende il ricordo più stabile nel tempo.',
      puntiChiave: biblico
        ? '1. Primo punto presente nella fonte.\n2. Secondo punto presente nella fonte.\n3. Collegamento da controllare nel testo.'
        : '1. Il recupero attivo è più efficace della semplice rilettura.\n2. Gli intervalli aumentano quando il recupero riesce.\n3. Gli errori devono essere corretti con un riscontro.',
      domandeAperte: biblico
        ? 'Quali riferimenti devo ancora controllare direttamente?'
        : 'Quale intervallo iniziale è più adatto a questo argomento?',
      incertezze: biblico
        ? 'Non ho ancora verificato riferimento preciso e contenuto di sostegno.'
        : 'L’intervallo migliore varia in base a difficoltà e familiarità.'
    };

    conceptForm = {
      ...blankConcept(),
      titolo: biblico
        ? '[Dimostrazione] Concetto principale da formulare'
        : '[Dimostrazione] Recupero attivo',
      spiegazione: biblico
        ? 'Spiegazione dimostrativa: riformula il concetto con parole tue senza aggiungere affermazioni non presenti nella fonte.'
        : 'Il recupero attivo consiste nel provare a ricordare un’informazione prima di rileggerla. Lo sforzo di richiamarla rafforza la memoria e mostra ciò che non è ancora chiaro.',
      definizione: biblico
        ? 'Definizione operativa dimostrativa da sostituire dopo la verifica della fonte.'
        : 'Richiamare un’informazione dalla memoria, senza guardare la risposta, e poi controllare l’esito.',
      esempi: biblico
        ? 'Esempio dimostrativo da ricavare soltanto dal riferimento verificato.'
        : 'Chiudere il libro e spiegare ad alta voce un concetto; rispondere a una domanda prima di controllare la soluzione.',
      controesempi: biblico
        ? 'Limite dimostrativo: una deduzione personale non va presentata come contenuto della fonte.'
        : 'Rileggere passivamente una pagina evidenziata non è recupero attivo.',
      collegamentiTesto: biblico
        ? 'Collegamenti e riferimenti da verificare direttamente su WOL/JW.ORG.'
        : 'Collegato a ripetizione dilazionata, feedback immediato e difficoltà desiderabile.',
      stato: 'bozza'
    };

    questionForm = {
      ...blankQuestion(),
      testo: biblico
        ? '[Dimostrazione] Come spiegheresti questo concetto con parole tue, restando fedele al riferimento consultato?'
        : '[Dimostrazione] Perché provare a ricordare prima di rileggere può rafforzare la memoria?',
      capacita: 'spiegare',
      criteri: biblico
        ? 'La risposta deve restare fedele alla fonte, distinguere contenuto ufficiale e nota personale e indicare il riferimento preciso.'
        : 'La risposta deve menzionare richiamo dalla memoria, sforzo di recupero, controllo dell’esito e individuazione delle lacune.',
      indizio: biblico
        ? 'Pensa prima all’idea principale, poi al riferimento che la sostiene.'
        : 'Pensa alla differenza tra riconoscere una frase e produrla senza guardarla.',
      stato: 'bozza'
    };

    answerForm = {
      ...blankAnswer(),
      testo: biblico
        ? 'Risposta dimostrativa: prima espongo il concetto con parole mie, poi indico il riferimento verificato e separo le mie osservazioni personali.'
        : 'Provare a ricordare richiede di ricostruire l’informazione senza averla davanti. Questo sforzo rende il ricordo più accessibile e, quando controllo la risposta, vedo subito quali parti erano incomplete o sbagliate.',
      indizioUsato: false,
      tipo: 'iniziale'
    };

    evidenceForm = {
      ...blankEvidence(),
      esito: 'parziale',
      incertezza: 'media',
      origineValutazione: 'autovalutazione',
      autoreValutazione: 'Utente — dimostrazione',
      statoRevisione: 'non-revisionata',
      nota: 'Valutazione dimostrativa: la risposta contiene gli elementi principali, ma va confrontata con tutti i criteri prima della conferma.',
      ratingMemoria: 'hard'
    };

    expressionForm = {
      ...blankExpression(),
      tipo: 'spiegazione',
      titolo: biblico
        ? '[Dimostrazione] Spiegazione breve da revisionare'
        : '[Dimostrazione] Perché il recupero attivo funziona',
      corpo: biblico
        ? 'Testo dimostrativo: presenta il concetto in modo semplice, cita il riferimento preciso e non aggiungere conclusioni che la fonte non sostiene.'
        : 'Il recupero attivo funziona perché non ci limitiamo a riconoscere un’informazione: proviamo a produrla dalla memoria. Lo sforzo rende il ricordo più stabile e il controllo successivo corregge gli errori.',
      criteri:
        'Chiarezza, ordine logico, fedeltà alle fonti, parole proprie e assenza di affermazioni non sostenute.',
      stato: 'bozza'
    };

    relationForm = {
      fromType: 'concetto',
      fromId: '',
      toType: 'fonte',
      toId: '',
      tipo: 'sostenuto da',
      nota: 'Relazione dimostrativa: seleziona concetto e fonte dopo averli salvati, poi verifica la relazione prima di marcarla come verificata.',
      verificata: false
    };

    aiForm = {
      titolo: '[Dimostrazione] Richiesta di revisione controllata',
      contesto:
        'Contesto dimostrativo preparato da MUSE LAB. Ambiente dichiarato, fonte e concetto selezionati. La risposta AI dovrà essere importata in quarantena e verificata.',
      risposta:
        'Risposta AI dimostrativa in quarantena: non è una fonte e non diventa conoscenza definitiva finché non viene revisionata e confrontata con i riferimenti originali.',
      notaRevisione:
        'Nota dimostrativa: controllare affermazioni, riferimenti e differenze rispetto alla fonte prima di accettare o convertire il contenuto.'
    };

    tutorAnswer = biblico
      ? 'Risposta dimostrativa al tutor: osservo il riferimento, definisco il concetto, lo collego alla fonte e dichiaro ciò che devo ancora verificare.'
      : 'Risposta dimostrativa al tutor: il recupero attivo mi obbliga a produrre l’informazione, non soltanto a riconoscerla.';
    section = 'percorso';
    demoActive = true;
    message =
      'Campi riempiti con un esempio dimostrativo. Non è stato salvato nessun nuovo dato: per provare il percorso salva in ordine fonte, concetto, domanda e risposta.';
    error = '';
  }

  function clearDemoFields() {
    if (formsBeforeDemo) {
      sourceForm = clone(formsBeforeDemo.sourceForm);
      conceptForm = clone(formsBeforeDemo.conceptForm);
      questionForm = clone(formsBeforeDemo.questionForm);
      answerForm = clone(formsBeforeDemo.answerForm);
      evidenceForm = clone(formsBeforeDemo.evidenceForm);
      expressionForm = clone(formsBeforeDemo.expressionForm);
      relationForm = clone(formsBeforeDemo.relationForm);
      aiForm = clone(formsBeforeDemo.aiForm);
      tutorAnswer = formsBeforeDemo.tutorAnswer;
    } else {
      sourceForm = blankSource(ambiente);
      conceptForm = blankConcept();
      questionForm = blankQuestion();
      answerForm = blankAnswer();
      evidenceForm = blankEvidence();
      expressionForm = blankExpression();
      relationForm = { fromType: 'concetto', fromId: '', toType: 'concetto', toId: '', tipo: 'collegato a', nota: '', verificata: false };
      aiForm = { titolo: '', contesto: '', risposta: '', notaRevisione: '' };
      tutorAnswer = '';
    }
    formsBeforeDemo = null;
    demoActive = false;
    message = 'Esempio rimosso dai campi e contenuto precedente ripristinato.';
    error = '';
  }

  const draftTimers = new Map<string, number>();
  function queueDraft(kind: string, payload: Record<string, unknown>) {
    const amb = ambiente;
    setProtectionReason('bozza-non-ancora-salvata', true);
    draftStatus = 'Bozza da salvare…';
    const old = draftTimers.get(kind);
    if (old) window.clearTimeout(old);
    draftTimers.set(kind, window.setTimeout(async () => {
      try {
        await learningRepository.saveDraft(amb, kind, '', clone(payload));
        draftStatus = `Bozza salvata alle ${new Date().toLocaleTimeString('it-IT')}`;
        setProtectionReason('bozza-non-ancora-salvata', false);
      } catch (cause) {
        draftStatus = 'Bozza non salvata: controlla lo spazio disponibile.';
        error = cause instanceof Error ? cause.message : 'Salvataggio bozza non riuscito.';
      }
    }, 450));
  }

  async function loadAll(amb: Ambiente) {
    loading = true;
    error = '';
    message = '';
    search = '';
    sourceForm = blankSource(amb);
    conceptForm = blankConcept();
    questionForm = blankQuestion();
    answerForm = blankAnswer();
    evidenceForm = blankEvidence();
    expressionForm = blankExpression();
    relationForm = { fromType: 'concetto', fromId: '', toType: 'concetto', toId: '', tipo: 'collegato a', nota: '', verificata: false };
    aiForm = { titolo: '', contesto: '', risposta: '', notaRevisione: '' };
    demoActive = false;
    formsBeforeDemo = null;
    tutorStage = 0;
    tutorAnswer = '';
    tutorFeedbackText = '';
    activeSessionId = '';
    compareVersionId = '';
    restoreReport = '';
    readyOperationId = '';
    rollbackConfirm = false;
    try {
      await learningRepository.initialize();
      snapshot = await learningRepository.snapshot(amb);
      generations = await learningRepository.listGenerations(amb);
      operations = await learningRepository.listOperations(amb);
      health = await storageHealth(learningRepository, amb);
      const drafts = await Promise.all([
        learningRepository.loadDraft(amb, 'fonte'),
        learningRepository.loadDraft(amb, 'concetto'),
        learningRepository.loadDraft(amb, 'domanda'),
        learningRepository.loadDraft(amb, 'risposta'),
        learningRepository.loadDraft(amb, 'espressione'),
        learningRepository.loadDraft(amb, 'tutor')
      ]);
      if (drafts[0]) sourceForm = { ...blankSource(), ...(drafts[0].payload as object) };
      if (drafts[1]) conceptForm = { ...blankConcept(), ...(drafts[1].payload as object) };
      if (drafts[2]) questionForm = { ...blankQuestion(), ...(drafts[2].payload as object) };
      if (drafts[3]) answerForm = { ...blankAnswer(), ...(drafts[3].payload as object) };
      if (drafts[4]) expressionForm = { ...blankExpression(), ...(drafts[4].payload as object) };
      if (drafts[5]) tutorAnswer = String((drafts[5].payload as { testo?: string }).testo ?? '');
      if (!conceptForm.sourceId && snapshot.sources[0]) conceptForm.sourceId = snapshot.sources[0].id;
      if (!questionForm.conceptId && snapshot.concepts[0]) questionForm.conceptId = snapshot.concepts[0].id;
      if (!answerForm.questionId && snapshot.questions[0]) answerForm.questionId = snapshot.questions[0].id;
      if (!evidenceForm.answerId && snapshot.answers.at(-1)) evidenceForm.answerId = snapshot.answers.at(-1)!.id;
      loadedAmbiente = amb;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'Caricamento dati non riuscito.';
    } finally {
      loading = false;
    }
  }

  $effect(() => {
    const amb = ambiente;
    if (loadedAmbiente !== amb) {
      sourceForm = blankSource();
      conceptForm = blankConcept();
      questionForm = blankQuestion();
      answerForm = blankAnswer();
      evidenceForm = blankEvidence();
      expressionForm = blankExpression();
      demoActive = false;
      formsBeforeDemo = null;
      readyOperationId = '';
      restoreReport = '';
      void loadAll(amb);
    }
  });

  async function refresh() {
    snapshot = await learningRepository.snapshot(ambiente);
    generations = await learningRepository.listGenerations(ambiente);
    operations = await learningRepository.listOperations(ambiente);
    health = await storageHealth(learningRepository, ambiente);
  }

  async function run(label: string, action: () => Promise<void>) {
    error = '';
    message = '';
    try {
      await action();
      await refresh();
      message = label;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'Operazione non riuscita.';
    }
  }

  function existing<T extends { id: string }>(items: T[], id: string): T | undefined {
    return items.find((item) => item.id === id);
  }

  async function saveSource() {
    await run('Fonte salvata. Controlla stato e verifica prima di usarla come prova.', async () => {
      const old = existing(snapshot.sources, sourceForm.id);
      const source: Source = {
        id: sourceForm.id, ambiente, createdAt: old?.createdAt ?? '', updatedAt: old?.updatedAt ?? '',
        revision: old?.revision ?? 0, titolo: sourceForm.titolo.trim(), riferimento: sourceForm.riferimento.trim(),
        url: sourceForm.url.trim(), origine: sourceForm.origine as Source['origine'],
        provenienza: sourceForm.provenienza.trim(), statoVerifica: sourceForm.statoVerifica as Source['statoVerifica'],
        notaPersonale: sourceForm.notaPersonale, consultataIl: sourceForm.consultataIl,
        attachmentHash: sourceForm.attachmentHash || undefined, stato: sourceForm.stato as Source['stato'],
        analisi: {
          ideaPrincipale: sourceForm.ideaPrincipale, puntiChiave: sourceForm.puntiChiave,
          domandeAperte: sourceForm.domandeAperte, incertezze: sourceForm.incertezze
        }
      };
      if (!source.titolo) throw new Error('Inserisci il titolo della fonte.');
      const saved = await learningRepository.saveSource(ambiente, source);
      sourceForm.id = saved.id;
      conceptForm.sourceId = saved.id;
      await learningRepository.deleteDraft(ambiente, 'fonte');
      draftStatus = 'Fonte salvata; nessuna bozza fonte in attesa.';
    });
  }

  async function attachToSource(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    await run('Allegato salvato e deduplicato tramite hash SHA-256.', async () => {
      const attachment = await learningRepository.addAttachment(ambiente, {
        nome: file.name, tipo: file.type, bytes: new Uint8Array(await file.arrayBuffer())
      });
      sourceForm.attachmentHash = attachment.hash;
      queueDraft('fonte', sourceForm as unknown as Record<string, unknown>);
    });
    input.value = '';
  }

  function editSource(source: Source) {
    sourceForm = {
      id: source.id, titolo: source.titolo, riferimento: source.riferimento, url: source.url,
      origine: source.origine, provenienza: source.provenienza, statoVerifica: source.statoVerifica,
      notaPersonale: source.notaPersonale, consultataIl: source.consultataIl,
      attachmentHash: source.attachmentHash ?? '', stato: source.stato,
      ideaPrincipale: source.analisi.ideaPrincipale, puntiChiave: source.analisi.puntiChiave,
      domandeAperte: source.analisi.domandeAperte, incertezze: source.analisi.incertezze
    };
    section = 'percorso';
  }

  async function saveConcept() {
    await run('Concetto salvato.', async () => {
      const old = existing(snapshot.concepts, conceptForm.id);
      const concept: Concept = {
        id: conceptForm.id, ambiente, createdAt: old?.createdAt ?? '', updatedAt: old?.updatedAt ?? '',
        revision: old?.revision ?? 0, sourceId: conceptForm.sourceId, titolo: conceptForm.titolo.trim(),
        spiegazione: conceptForm.spiegazione, stato: conceptForm.stato as Concept['stato'],
        analisi: {
          definizione: conceptForm.definizione, esempi: conceptForm.esempi,
          controesempi: conceptForm.controesempi, collegamentiTesto: conceptForm.collegamentiTesto
        }
      };
      if (!concept.titolo || !concept.sourceId) throw new Error('Inserisci titolo e fonte del concetto.');
      const saved = await learningRepository.saveConcept(ambiente, concept);
      conceptForm.id = saved.id;
      questionForm.conceptId = saved.id;
      await learningRepository.deleteDraft(ambiente, 'concetto');
    });
  }

  function editConcept(concept: Concept) {
    conceptForm = {
      id: concept.id, sourceId: concept.sourceId, titolo: concept.titolo,
      spiegazione: concept.spiegazione, stato: concept.stato,
      definizione: concept.analisi.definizione, esempi: concept.analisi.esempi,
      controesempi: concept.analisi.controesempi, collegamentiTesto: concept.analisi.collegamentiTesto
    };
    section = 'percorso';
  }

  async function saveQuestion() {
    await run('Domanda salvata e inserita nella coda di recupero.', async () => {
      const old = existing(snapshot.questions, questionForm.id);
      const concept = snapshot.concepts.find((item) => item.id === questionForm.conceptId);
      if (!concept) throw new Error('Scegli un concetto valido.');
      const question: Question = {
        id: questionForm.id, ambiente, createdAt: old?.createdAt ?? '', updatedAt: old?.updatedAt ?? '',
        revision: old?.revision ?? 0, conceptId: concept.id, sourceId: concept.sourceId,
        testo: questionForm.testo.trim(), capacita: questionForm.capacita,
        criteri: questionForm.criteri, indizio: questionForm.indizio,
        stato: questionForm.stato as Question['stato'],
        dueAt: old?.dueAt ?? new Date().toISOString(), intervalDays: old?.intervalDays ?? 0,
        stability: old?.stability ?? 1, difficulty: old?.difficulty ?? 5,
        reps: old?.reps ?? 0, lapses: old?.lapses ?? 0, lastReviewedAt: old?.lastReviewedAt
      };
      if (!question.testo) throw new Error('Inserisci il testo della domanda.');
      const saved = await learningRepository.saveQuestion(ambiente, question);
      questionForm.id = saved.id;
      answerForm.questionId = saved.id;
      await learningRepository.deleteDraft(ambiente, 'domanda');
    });
  }

  function editQuestion(question: Question) {
    questionForm = {
      id: question.id, conceptId: question.conceptId, testo: question.testo,
      capacita: question.capacita, criteri: question.criteri, indizio: question.indizio, stato: question.stato
    };
    answerForm.questionId = question.id;
    section = 'percorso';
  }

  async function submitAnswer(kind: 'iniziale' | 'recupero' | 'tutor' = answerForm.tipo) {
    await run('Risposta inviata. Ora registra la prova con criteri, origine e incertezza.', async () => {
      if (!answerForm.questionId || !answerForm.testo.trim()) throw new Error('Scegli una domanda e scrivi la risposta.');
      const answer = await learningRepository.saveAnswer(ambiente, {
        id: '', ambiente, createdAt: '', updatedAt: '', revision: 0,
        questionId: answerForm.questionId, testo: answerForm.testo,
        indizioUsato: answerForm.indizioUsato, tipo: kind, submittedAt: new Date().toISOString()
      });
      evidenceForm.answerId = answer.id;
      const question = snapshot.questions.find((item) => item.id === answer.questionId);
      evidenceForm.ratingMemoria = ratingFromOutcome('parziale', answer.indizioUsato);
      if (question) evidenceForm.nota = `Criteri domanda: ${question.criteri}`;
      await learningRepository.deleteDraft(ambiente, 'risposta');
      answerForm.testo = '';
      answerForm.indizioUsato = false;
    });
  }

  async function saveEvidence() {
    await run('Prova registrata e recupero successivo aggiornato.', async () => {
      const answer = snapshot.answers.find((item) => item.id === evidenceForm.answerId);
      if (!answer) throw new Error('Scegli una risposta inviata.');
      const question = snapshot.questions.find((item) => item.id === answer.questionId);
      if (!question) throw new Error('Domanda collegata non trovata.');
      const evidence: Evidence = {
        id: '', ambiente, createdAt: '', updatedAt: '', revision: 0,
        questionId: question.id, answerId: answer.id, capacita: question.capacita,
        criteri: question.criteri, esito: evidenceForm.esito as Evidence['esito'],
        incertezza: evidenceForm.incertezza as Evidence['incertezza'],
        origineValutazione: evidenceForm.origineValutazione as Evidence['origineValutazione'],
        autoreValutazione: evidenceForm.autoreValutazione.trim() || 'Non indicato',
        statoRevisione: evidenceForm.statoRevisione as Evidence['statoRevisione'],
        confermataDa: evidenceForm.statoRevisione === 'confermata' ? 'Utente' : undefined,
        nota: evidenceForm.nota, ratingMemoria: evidenceForm.ratingMemoria as Evidence['ratingMemoria'],
        revisions: []
      };
      await learningRepository.saveEvidence(ambiente, evidence);
      const schedule = scheduleMemory(question, evidence.ratingMemoria);
      await learningRepository.saveQuestion(ambiente, { ...question, ...schedule });
    });
  }

  async function confirmEvidence(evidence: Evidence) {
    await run('Valutazione confermata. L’origine originale è stata conservata.', async () => {
      await learningRepository.saveEvidence(ambiente, {
        ...evidence,
        statoRevisione: 'confermata',
        confermataDa: 'Utente',
        revisions: [
          ...evidence.revisions,
          { at: new Date().toISOString(), autore: 'Utente', nota: 'Revisione e conferma utente; origine valutazione invariata.' }
        ]
      });
    });
  }

  async function saveRelation() {
    await run('Collegamento salvato nella Knowledge Mapper.', async () => {
      const relation: Relation = {
        id: '', ambiente, createdAt: '', updatedAt: '', revision: 0,
        fromType: relationForm.fromType as Relation['fromType'], fromId: relationForm.fromId,
        toType: relationForm.toType as Relation['toType'], toId: relationForm.toId,
        tipo: relationForm.tipo.trim() || 'collegato a', nota: relationForm.nota,
        verificata: relationForm.verificata
      };
      await learningRepository.saveRelation(ambiente, relation);
    });
  }

  function nodePosition(index: number, total: number) {
    const angle = total <= 1 ? 0 : (index / total) * Math.PI * 2;
    return { x: 50 + Math.cos(angle) * 38, y: 50 + Math.sin(angle) * 38 };
  }

  function graphEdges() {
    const edges: Array<{ from: string; to: string; label: string }> = [];
    for (const concept of snapshot.concepts) edges.push({ from: concept.sourceId, to: concept.id, label: 'genera' });
    for (const question of snapshot.questions) edges.push({ from: question.conceptId, to: question.id, label: 'verifica' });
    for (const relation of snapshot.relations) edges.push({ from: relation.fromId, to: relation.toId, label: relation.tipo });
    return edges.filter((edge) => graphNodes.some((node) => node.id === edge.from) && graphNodes.some((node) => node.id === edge.to));
  }

  async function startSession(fromPlan = false) {
    await run('Sessione di studio avviata e protetta localmente.', async () => {
      const session: StudySession = {
        id: '', ambiente, createdAt: '', updatedAt: '', revision: 0,
        titolo: fromPlan ? sessionPlan.title : 'Sessione Socratic Tutor',
        obiettivo: fromPlan ? sessionPlan.explanation : `Approfondire ${selectedConcept?.titolo ?? 'il concetto scelto'}`,
        stato: 'in-corso', startedAt: new Date().toISOString(),
        attivita: fromPlan ? sessionPlan.activities.map((item) => `${item.minutes} min — ${item.title}`) : tutorSteps.map((item) => item.prompt),
        tutorTranscript: [], notaFinale: ''
      };
      const saved = await learningRepository.saveSession(ambiente, session);
      activeSessionId = saved.id;
    });
  }

  async function tutorNext() {
    const step = tutorSteps[tutorStage];
    tutorFeedbackText = tutorFeedback(tutorAnswer, selectedQuestion?.criteri ?? '');
    await run('Risposta tutor salvata nella sessione.', async () => {
      let session = snapshot.sessions.find((item) => item.id === activeSessionId);
      if (!session) {
        session = await learningRepository.saveSession(ambiente, {
          id: '', ambiente, createdAt: '', updatedAt: '', revision: 0,
          titolo: 'Sessione Socratic Tutor', obiettivo: selectedConcept?.titolo ?? 'Studio guidato',
          stato: 'in-corso', startedAt: new Date().toISOString(),
          attivita: tutorSteps.map((item) => item.prompt), tutorTranscript: [], notaFinale: ''
        });
        activeSessionId = session.id;
      }
      const at = new Date().toISOString();
      await learningRepository.saveSession(ambiente, {
        ...session,
        tutorTranscript: [
          ...session.tutorTranscript,
          { ruolo: 'tutor', testo: step.prompt, at },
          { ruolo: 'utente', testo: tutorAnswer, at }
        ]
      });
      await learningRepository.deleteDraft(ambiente, 'tutor');
      tutorAnswer = '';
      tutorStage = Math.min(tutorSteps.length - 1, tutorStage + 1);
    });
  }

  async function completeSession(session: StudySession) {
    await run('Sessione completata.', async () => {
      await learningRepository.saveSession(ambiente, {
        ...session, stato: 'completata', completedAt: new Date().toISOString()
      });
      if (activeSessionId === session.id) activeSessionId = '';
    });
  }

  async function postponeQuestion(question: Question, days: number) {
    await run(`Recupero rimandato di ${days} giorno/i.`, async () => {
      await learningRepository.saveQuestion(ambiente, {
        ...question,
        dueAt: new Date(Date.now() + days * 86_400_000).toISOString(),
        intervalDays: days
      });
    });
  }

  async function saveExpression() {
    await run('Espressione salvata con nuova versione nella cronologia.', async () => {
      const old = existing(snapshot.expressions, expressionForm.id);
      const expression: Expression = {
        id: expressionForm.id, ambiente, createdAt: old?.createdAt ?? '', updatedAt: old?.updatedAt ?? '',
        revision: old?.revision ?? 0, tipo: expressionForm.tipo as Expression['tipo'],
        titolo: expressionForm.titolo.trim(), corpo: expressionForm.corpo,
        sourceIds: expressionForm.sourceIds, conceptIds: expressionForm.conceptIds,
        criteri: expressionForm.criteri, stato: expressionForm.stato as Expression['stato'],
        versione: old?.versione ?? 1
      };
      if (!expression.titolo || !expression.corpo.trim()) throw new Error('Inserisci titolo e testo dell’espressione.');
      const saved = await learningRepository.saveExpression(ambiente, expression);
      expressionForm.id = saved.id;
      await learningRepository.deleteDraft(ambiente, 'espressione');
    });
  }

  function editExpression(expression: Expression) {
    expressionForm = {
      id: expression.id, tipo: expression.tipo, titolo: expression.titolo, corpo: expression.corpo,
      sourceIds: [...expression.sourceIds], conceptIds: [...expression.conceptIds],
      criteri: expression.criteri, stato: expression.stato
    };
    section = 'espressione';
  }

  function download(filename: string, content: string, type = 'text/plain;charset=utf-8') {
    const blob = new Blob([content], { type });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function exportBackup() {
    operationBusy = true;
    setProtectionReason('operazione-export-in-corso', true);
    try {
      await run('Backup completo esportato. Conserva il file fuori dall’app.', async () => {
        const pkg = await createEnvironmentBackup(learningRepository, ambiente);
        download(`muse-lab-${ambiente}-backup.json`, JSON.stringify(pkg, null, 2), 'application/json');
      });
    } finally {
      operationBusy = false;
      setProtectionReason('operazione-export-in-corso', false);
    }
  }

  async function importBackup(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    operationBusy = true;
    setProtectionReason('operazione-ripristino-in-corso', true);
    try {
      error = '';
      const value = JSON.parse(await file.text());
      const { report, operation } = await prepareRestore(learningRepository, ambiente, value);
      restoreReport = [
        report.valid ? 'Validazione superata.' : 'Validazione non superata.',
        `Checksum: ${report.checksumValid ? 'valido' : 'non valido'}.`,
        `Conteggi: ${JSON.stringify(report.counts)}.`,
        ...report.errors.map((item) => `Errore: ${item}`),
        ...report.warnings.map((item) => `Avviso: ${item}`),
        operation ? 'Database candidato costruito e verificato. La generazione attiva è ancora intatta.' : ''
      ].filter(Boolean).join('\n');
      readyOperationId = operation?.id ?? '';
      await refresh();
      message = operation ? 'Simulazione e candidata pronte: conferma l’attivazione solo se il rapporto è corretto.' : '';
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'Importazione backup non riuscita.';
    } finally {
      operationBusy = false;
      setProtectionReason('operazione-ripristino-in-corso', false);
      input.value = '';
    }
  }

  async function activateRestore() {
    if (!readyOperationId) return;
    operationBusy = true;
    setProtectionReason('operazione-ripristino-in-corso', true);
    try {
      await run('Ripristino completato: nuova generazione attiva verificata.', async () => {
        await learningRepository.activateCandidate(ambiente, readyOperationId);
        readyOperationId = '';
      });
    } finally {
      operationBusy = false;
      setProtectionReason('operazione-ripristino-in-corso', false);
    }
  }

  async function rollback() {
    operationBusy = true;
    setProtectionReason('operazione-ripristino-in-corso', true);
    try {
      await run('Ritorno alla generazione precedente completato.', async () => {
        await learningRepository.rollback(ambiente, rollbackConfirm);
        rollbackConfirm = false;
      });
    } finally {
      operationBusy = false;
      setProtectionReason('operazione-ripristino-in-corso', false);
    }
  }

  async function discardCandidate() {
    await run('Candidata eliminata su tua richiesta esplicita.', async () => {
      await learningRepository.discardCandidate(ambiente);
      readyOperationId = '';
    });
  }

  async function requestPersistence() {
    await run('Stato persistenza aggiornato.', async () => {
      health = await storageHealth(learningRepository, ambiente, true);
    });
  }

  function buildAiContext(): string {
    return JSON.stringify({
      app: 'MUSE LAB',
      tipo: 'pacchetto-contesto-ai-manuale',
      ambiente,
      istruzioni:
        ambiente === 'biblico'
          ? 'Usa esclusivamente le fonti JW.ORG/WOL fornite. Distingui citazione, deduzione e nota personale. Non inventare riferimenti.'
          : 'Distingui fonte, deduzione e proposta. Indica incertezze e criteri.',
      fonte: selectedSource ?? null,
      concetto: selectedConcept ?? null,
      domanda: selectedQuestion ?? null,
      richiesta: aiForm.titolo || 'Analizza il materiale e proponi domande, lacune e criteri di verifica.'
    }, null, 2);
  }

  async function copyAiContext() {
    aiForm.contesto = buildAiContext();
    await run('Pacchetto AI preparato e copiato. Nessun invio automatico è avvenuto.', async () => {
      await navigator.clipboard.writeText(aiForm.contesto);
    });
  }

  async function importAiResponse() {
    await run('Risposta AI importata in quarantena.', async () => {
      if (!aiForm.risposta.trim()) throw new Error('Incolla o importa la risposta AI.');
      const contesto = aiForm.contesto || buildAiContext();
      const item: AiImport = {
        id: '', ambiente, createdAt: '', updatedAt: '', revision: 0,
        titolo: aiForm.titolo.trim() || 'Risposta AI da revisionare',
        contesto, risposta: aiForm.risposta,
        contestoHash: await sha256Hex(contesto),
        stato: 'quarantena', notaRevisione: aiForm.notaRevisione
      };
      await learningRepository.saveAiImport(ambiente, item);
      aiForm.risposta = '';
    });
  }

  async function reviewAi(item: AiImport, stato: AiImport['stato']) {
    await run(`Risposta AI marcata: ${stato}.`, async () => {
      await learningRepository.saveAiImport(ambiente, {
        ...item, stato, notaRevisione: aiForm.notaRevisione || item.notaRevisione
      });
    });
  }

  async function convertAiToConcept(item: AiImport) {
    await run('Risposta AI convertita in concetto bozza, non in conoscenza definitiva.', async () => {
      if (!conceptForm.sourceId) throw new Error('Scegli prima una fonte collegata nel percorso.');
      const concept = await learningRepository.saveConcept(ambiente, {
        id: '', ambiente, createdAt: '', updatedAt: '', revision: 0,
        sourceId: conceptForm.sourceId, titolo: item.titolo, spiegazione: item.risposta,
        stato: 'bozza',
        analisi: { definizione: '', esempi: '', controesempi: '', collegamentiTesto: 'Origine: elaborazione AI revisionata manualmente.' }
      });
      await learningRepository.saveAiImport(ambiente, {
        ...item, stato: 'convertita', convertedEntityId: concept.id
      });
    });
  }

  async function importSelective(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    operationBusy = true;
    setProtectionReason('operazione-import-in-corso', true);
    try {
      const text = await file.text();
      let imported = 0;
      const problems: string[] = [];
      if (importKind === 'fonti-csv' || importKind === 'notion-fonti-csv') {
        for (const row of parseCsv(text)) {
          try {
            await learningRepository.saveSource(ambiente, {
              id: row.id || '', ambiente, createdAt: '', updatedAt: '', revision: 0,
              titolo: row.titolo || row.Titolo || 'Fonte importata',
              riferimento: row.riferimento || row.Riferimento || '',
              url: row.url || row.URL || '',
              origine: (row.origine || 'fonte-generale') as Source['origine'],
              provenienza: row.provenienza || 'Importazione CSV manuale',
              statoVerifica: (row.verifica || 'da-verificare') as Source['statoVerifica'],
              notaPersonale: row.nota_personale || '', consultataIl: todayLocal(),
              stato: 'bozza',
              analisi: { ideaPrincipale: '', puntiChiave: '', domandeAperte: '', incertezze: '' }
            });
            imported += 1;
          } catch (cause) {
            problems.push(cause instanceof Error ? cause.message : 'Riga fonte rifiutata.');
          }
        }
      } else if (importKind === 'domande-csv') {
        for (const row of parseCsv(text)) {
          const concept = snapshot.concepts.find((item) => item.id === row.concetto_id || item.titolo === row.concetto);
          if (!concept) {
            problems.push(`Domanda rifiutata: concetto non trovato (${row.concetto || row.concetto_id}).`);
            continue;
          }
          const capacity = (Object.entries(capacitaLabels).find(([, label]) => label === row.capacita)?.[0] ?? 'comprendere') as Capacita;
          await learningRepository.saveQuestion(ambiente, {
            id: row.id || '', ambiente, createdAt: '', updatedAt: '', revision: 0,
            conceptId: concept.id, sourceId: concept.sourceId,
            testo: row.domanda || 'Domanda importata', capacita: capacity,
            criteri: row.criteri || '', indizio: row.indizio || '', stato: 'bozza',
            dueAt: row.scadenza || new Date().toISOString(), intervalDays: 0,
            stability: 1, difficulty: 5, reps: 0, lapses: 0
          });
          imported += 1;
        }
      } else if (importKind === 'obsidian-markdown' || importKind === 'markdown') {
        const blocks = text
          .split(/\n\n---\n\n(?=---\n|#\s)/)
          .map((block) => block.trim())
          .filter(Boolean);
        for (const block of blocks) {
          const title = block.match(/^#\s+(.+)$/m)?.[1]?.trim() || 'Nota importata';
          const type = block.match(/muse_lab_tipo:\s*(\S+)/)?.[1] ?? 'espressione';
          const declaredAmbiente = block.match(/muse_lab_ambiente:\s*(\S+)/)?.[1];
          if (declaredAmbiente && declaredAmbiente !== ambiente) {
            problems.push(`Nota “${title}” rifiutata: ambiente dichiarato ${declaredAmbiente}.`);
            continue;
          }
          const body = block.replace(/^---[\s\S]*?---\s*/m, '').replace(/^#\s+.+\n?/m, '').trim();
          if (type === 'fonte') {
            await learningRepository.saveSource(ambiente, {
              id: block.match(/muse_lab_id:\s*(\S+)/)?.[1] ?? '', ambiente,
              createdAt: '', updatedAt: '', revision: 0, titolo: title,
              riferimento: block.match(/Riferimento:\s*(.+)/)?.[1] ?? '',
              url: block.match(/URL:\s*(\S+)/)?.[1] ?? '',
              origine: 'nota-personale', provenienza: 'Importazione Markdown/Obsidian manuale',
              statoVerifica: 'da-verificare', notaPersonale: body,
              consultataIl: todayLocal(), stato: 'bozza',
              analisi: { ideaPrincipale: '', puntiChiave: '', domandeAperte: '', incertezze: '' }
            });
          } else {
            await learningRepository.saveExpression(ambiente, {
              id: block.match(/muse_lab_id:\s*(\S+)/)?.[1] ?? '', ambiente,
              createdAt: '', updatedAt: '', revision: 0, tipo: 'testo-strutturato',
              titolo: title, corpo: body, sourceIds: [], conceptIds: [],
              criteri: 'Importazione Markdown da revisionare.', stato: 'bozza', versione: 1
            }, 'Importazione Markdown/Obsidian');
          }
          imported += 1;
        }
      } else if (importKind === 'json-selettivo') {
        const value = JSON.parse(text) as { ambiente?: string; sources?: Source[]; concepts?: Concept[] };
        if (value.ambiente !== ambiente) throw new Error('JSON selettivo rifiutato: ambiente diverso.');
        for (const source of value.sources ?? []) {
          await learningRepository.saveSource(ambiente, { ...source, ambiente });
          imported += 1;
        }
        for (const concept of value.concepts ?? []) {
          await learningRepository.saveConcept(ambiente, { ...concept, ambiente });
          imported += 1;
        }
      }
      await refresh();
      message = `Importazione completata: ${imported} elementi.`;
      if (problems.length) error = problems.join('\n');
    } catch (cause) {
      error = cause instanceof Error ? cause.message : 'Importazione selettiva non riuscita.';
    } finally {
      operationBusy = false;
      setProtectionReason('operazione-import-in-corso', false);
      input.value = '';
    }
  }

  function exportSelectiveJson() {
    const source = selectedSource;
    const concepts = snapshot.concepts.filter((item) => !source || item.sourceId === source.id);
    download(
      `muse-lab-${ambiente}-selettivo.json`,
      JSON.stringify({ app: 'MUSE LAB', ambiente, esportatoIl: new Date().toISOString(), sources: source ? [source] : snapshot.sources, concepts }, null, 2),
      'application/json'
    );
  }

  function entityLabel(type: string, id: string): string {
    const all = [...snapshot.sources, ...snapshot.concepts, ...snapshot.questions, ...snapshot.expressions] as Array<{ id: string; titolo?: string; testo?: string }>;
    const found = all.find((item) => item.id === id);
    return found?.titolo || found?.testo || `${type}: ${id}`;
  }
</script>

<section class="workspace" aria-label={`Learning Engine ambiente ${nomeAmbiente(ambiente)}`}>
  <div class="workspace-head">
    <div>
      <p class="eyebrow">LEARNING ENGINE · {nomeAmbiente(ambiente).toUpperCase()}</p>
      <h2>Comprendi, ricorda, esprimi e applica</h2>
      <p class="muted">
        Dati locali separati per ambiente. {draftStatus}
      </p>
    </div>
    <label class="search">
      Cerca in questo ambiente
      <input bind:value={search} placeholder="Fonte, concetto, domanda…" />
    </label>
  </div>

  <div class="actions-row demo-actions">
    {#if demoActive}
      <button onclick={clearDemoFields}>Svuota esempio e ripristina campi</button>
      <span class="small">Esempio attivo: i contenuti sono dimostrativi e non sono ancora dati salvati.</span>
    {:else}
      <button class="secondary" onclick={fillDemoFields}>Riempi campi con esempio</button>
      <span class="small">Compila i moduli per mostrarti come vanno usati, senza salvare nuovi dati.</span>
    {/if}
  </div>

  {#if demoActive}
    <p class="notice-inline" aria-live="polite">
      <strong>Dimostrazione attiva.</strong>
      Scorri Source Manager, Concetto, Domanda e Risposta. Se vuoi provare il salvataggio, premi in
      ordine <strong>Salva fonte</strong>, <strong>Salva concetto</strong>,
      <strong>Salva domanda</strong> e <strong>Invia risposta</strong>. Anche Expression Lab,
      Knowledge Mapper, Socratic Tutor e Ponte AI contengono esempi nei rispettivi campi.
    </p>
  {/if}

  {#if ambiente === 'biblico'}
    <p class="policy">{avvisoVerificaBiblica}</p>
  {/if}
  {#if loading}<p aria-live="polite">Caricamento dati locali…</p>{/if}
  {#if message}<p class="success" aria-live="polite">{message}</p>{/if}
  {#if error}<p class="error-box" role="alert">{error}</p>{/if}

  <nav class="module-nav" aria-label="Moduli Learning Engine">
    <button class={{ active: section === 'percorso' }} onclick={() => (section = 'percorso')}>Source Manager · Analysis</button>
    <button class={{ active: section === 'mappa' }} onclick={() => (section = 'mappa')}>Knowledge Mapper</button>
    <button class={{ active: section === 'tutor' }} onclick={() => (section = 'tutor')}>Socratic Tutor</button>
    <button class={{ active: section === 'memoria' }} onclick={() => (section = 'memoria')}>Memory Engine ({due.length})</button>
    <button class={{ active: section === 'espressione' }} onclick={() => (section = 'espressione')}>Expression Lab</button>
    <button class={{ active: section === 'adattivita' }} onclick={() => (section = 'adattivita')}>Analytics · Adaptive</button>
    <button class={{ active: section === 'dati' }} onclick={() => (section = 'dati')}>Knowledge Export · Dati</button>
  </nav>

  {#if section === 'percorso'}
    <div class="grid-two">
      <article class="card-panel">
        <h3>1. Source Manager</h3>
        <div class="form-grid">
          <label>Titolo<input bind:value={sourceForm.titolo} oninput={() => queueDraft('fonte', sourceForm)} /></label>
          <label>Riferimento preciso<input bind:value={sourceForm.riferimento} oninput={() => queueDraft('fonte', sourceForm)} placeholder="Opera, capitolo, pagina, paragrafo…" /></label>
          <label>URL<input bind:value={sourceForm.url} oninput={() => queueDraft('fonte', sourceForm)} inputmode="url" /></label>
          <label>Origine
            <select bind:value={sourceForm.origine} onchange={() => queueDraft('fonte', sourceForm)}>
              <option value="riferimento-ufficiale">Riferimento ufficiale consultato</option>
              <option value="fonte-generale">Fonte generale</option>
              <option value="nota-personale">Nota personale</option>
              <option value="elaborazione-ai">Elaborazione AI</option>
              <option value="deduzione">Deduzione</option>
            </select>
          </label>
          <label>Stato verifica
            <select bind:value={sourceForm.statoVerifica} onchange={() => queueDraft('fonte', sourceForm)}>
              <option value="da-verificare">Da verificare</option>
              <option value="verificata">Verificata nel contenuto</option>
              <option value="quarantena">Quarantena</option>
              <option value="non-applicabile">Non applicabile</option>
            </select>
          </label>
          <label>Stato contenuto
            <select bind:value={sourceForm.stato} onchange={() => queueDraft('fonte', sourceForm)}>
              <option value="bozza">Bozza</option><option value="confermato">Confermato</option>
            </select>
          </label>
          <label>Consultata il<input type="date" bind:value={sourceForm.consultataIl} onchange={() => queueDraft('fonte', sourceForm)} /></label>
          <label>Allegato facoltativo<input type="file" onchange={attachToSource} /></label>
        </div>
        {#if sourceForm.attachmentHash}<p class="small">Allegato hash: {sourceForm.attachmentHash.slice(0, 16)}…</p>{/if}
        {#if ambiente === 'biblico' && sourceForm.url}
          <p class={isOfficialBiblicalUrl(sourceForm.url) ? 'success' : 'error-box'}>
            {isOfficialBiblicalUrl(sourceForm.url)
              ? 'Dominio ufficiale JW.ORG/WOL riconosciuto. Controlla comunque riferimento e contenuto.'
              : 'Dominio esterno: la fonte sarà messa in quarantena e non potrà essere verificata.'}
          </p>
        {/if}
        <label>Provenienza<textarea rows="2" bind:value={sourceForm.provenienza} oninput={() => queueDraft('fonte', sourceForm)}></textarea></label>
        <label>Nota personale distinta<textarea rows="3" bind:value={sourceForm.notaPersonale} oninput={() => queueDraft('fonte', sourceForm)}></textarea></label>
        <h4>Analysis Engine guidato</h4>
        <label>Idea principale<textarea rows="3" bind:value={sourceForm.ideaPrincipale} oninput={() => queueDraft('fonte', sourceForm)}></textarea></label>
        <label>Punti chiave<textarea rows="3" bind:value={sourceForm.puntiChiave} oninput={() => queueDraft('fonte', sourceForm)}></textarea></label>
        <div class="form-grid">
          <label>Domande aperte<textarea rows="3" bind:value={sourceForm.domandeAperte} oninput={() => queueDraft('fonte', sourceForm)}></textarea></label>
          <label>Incertezze<textarea rows="3" bind:value={sourceForm.incertezze} oninput={() => queueDraft('fonte', sourceForm)}></textarea></label>
        </div>
        <div class="actions-row">
          <button onclick={saveSource}>Salva fonte</button>
          <button class="secondary" onclick={() => (sourceForm = blankSource())}>Nuova fonte</button>
          {#if sourceForm.url}<a class="button-link" href={sourceForm.url} target="_blank" rel="noreferrer">Apri fonte</a>{/if}
        </div>
        <h4>Fonti in questo ambiente ({filteredSources.length})</h4>
        <ul class="item-list">
          {#each filteredSources as source}
            <li>
              <button class="list-button" onclick={() => editSource(source)}>
                <strong>{source.titolo}</strong>
                <span>{source.riferimento || 'Riferimento mancante'} · {source.statoVerifica} · {source.stato}</span>
              </button>
            </li>
          {/each}
        </ul>
      </article>

      <article class="card-panel">
        <h3>2. Concetto e analisi</h3>
        <label>Fonte collegata
          <select bind:value={conceptForm.sourceId} onchange={() => queueDraft('concetto', conceptForm)}>
            <option value="">Scegli una fonte</option>
            {#each snapshot.sources as source}<option value={source.id}>{source.titolo}</option>{/each}
          </select>
        </label>
        <label>Titolo concetto<input bind:value={conceptForm.titolo} oninput={() => queueDraft('concetto', conceptForm)} /></label>
        <label>Spiegazione con parole tue<textarea rows="5" bind:value={conceptForm.spiegazione} oninput={() => queueDraft('concetto', conceptForm)}></textarea></label>
        <label>Definizione operativa<textarea rows="3" bind:value={conceptForm.definizione} oninput={() => queueDraft('concetto', conceptForm)}></textarea></label>
        <div class="form-grid">
          <label>Esempi<textarea rows="3" bind:value={conceptForm.esempi} oninput={() => queueDraft('concetto', conceptForm)}></textarea></label>
          <label>Controesempi / limiti<textarea rows="3" bind:value={conceptForm.controesempi} oninput={() => queueDraft('concetto', conceptForm)}></textarea></label>
        </div>
        <label>Collegamenti da verificare<textarea rows="3" bind:value={conceptForm.collegamentiTesto} oninput={() => queueDraft('concetto', conceptForm)}></textarea></label>
        <label>Stato
          <select bind:value={conceptForm.stato} onchange={() => queueDraft('concetto', conceptForm)}>
            <option value="bozza">Bozza salvata</option><option value="confermato">Confermato</option>
          </select>
        </label>
        <div class="actions-row">
          <button onclick={saveConcept}>Salva concetto</button>
          <button class="secondary" onclick={() => (conceptForm = blankConcept())}>Nuovo concetto</button>
        </div>
        <ul class="item-list">
          {#each filteredConcepts as concept}
            <li><button class="list-button" onclick={() => editConcept(concept)}><strong>{concept.titolo}</strong><span>{concept.stato}</span></button></li>
          {/each}
        </ul>
      </article>

      <article class="card-panel">
        <h3>3. Domanda</h3>
        <label>Concetto
          <select bind:value={questionForm.conceptId} onchange={() => queueDraft('domanda', questionForm)}>
            <option value="">Scegli un concetto</option>
            {#each snapshot.concepts as concept}<option value={concept.id}>{concept.titolo}</option>{/each}
          </select>
        </label>
        <label>Domanda<textarea rows="4" bind:value={questionForm.testo} oninput={() => queueDraft('domanda', questionForm)}></textarea></label>
        <label>Capacità
          <select bind:value={questionForm.capacita} onchange={() => queueDraft('domanda', questionForm)}>
            {#each Object.entries(capacitaLabels) as [value, label]}<option value={value}>{label}</option>{/each}
          </select>
        </label>
        <label>Criteri di valutazione<textarea rows="4" bind:value={questionForm.criteri} oninput={() => queueDraft('domanda', questionForm)} placeholder="Elementi che una risposta solida deve contenere…"></textarea></label>
        <label>Indizio facoltativo<textarea rows="2" bind:value={questionForm.indizio} oninput={() => queueDraft('domanda', questionForm)}></textarea></label>
        <label>Stato
          <select bind:value={questionForm.stato} onchange={() => queueDraft('domanda', questionForm)}>
            <option value="bozza">Bozza</option><option value="confermato">Confermata</option>
          </select>
        </label>
        <div class="actions-row">
          <button onclick={saveQuestion}>Salva domanda</button>
          <button class="secondary" onclick={() => (questionForm = blankQuestion())}>Nuova domanda</button>
        </div>
        <ul class="item-list">
          {#each filteredQuestions as question}
            <li><button class="list-button" onclick={() => editQuestion(question)}><strong>{question.testo}</strong><span>{capacitaLabels[question.capacita]} · scadenza {question.dueAt.slice(0, 10)}</span></button></li>
          {/each}
        </ul>
      </article>

      <article class="card-panel">
        <h3>4. Risposta e prova</h3>
        <label>Domanda
          <select bind:value={answerForm.questionId} onchange={() => queueDraft('risposta', answerForm)}>
            <option value="">Scegli una domanda</option>
            {#each snapshot.questions as question}<option value={question.id}>{question.testo}</option>{/each}
          </select>
        </label>
        {#if selectedQuestion}
          <p><strong>Criteri:</strong> {selectedQuestion.criteri || 'Non indicati'}</p>
          {#if selectedQuestion.indizio}
            <button class="secondary" onclick={() => { answerForm.indizioUsato = true; message = `Indizio: ${selectedQuestion.indizio}`; }}>Mostra indizio</button>
          {/if}
        {/if}
        <label>Risposta — bozza autosalvata
          <textarea rows="7" bind:value={answerForm.testo} oninput={() => queueDraft('risposta', answerForm)}></textarea>
        </label>
        <label>Tipo risposta
          <select bind:value={answerForm.tipo} onchange={() => queueDraft('risposta', answerForm)}>
            <option value="iniziale">Iniziale</option><option value="recupero">Recupero</option><option value="tutor">Tutor</option>
          </select>
        </label>
        <p class="state-line">Stato: {answerForm.testo ? 'bozza salvata / in salvataggio' : 'nessuna risposta'} · Indizio usato: {answerForm.indizioUsato ? 'sì' : 'no'}</p>
        <button onclick={() => submitAnswer()}>Invia risposta</button>

        <h4>Valutazione e prova</h4>
        <label>Risposta inviata
          <select bind:value={evidenceForm.answerId}>
            <option value="">Scegli una risposta</option>
            {#each [...snapshot.answers].reverse() as answer}
              <option value={answer.id}>{answer.submittedAt.slice(0, 16).replace('T', ' ')} — {answer.testo.slice(0, 70)}</option>
            {/each}
          </select>
        </label>
        <div class="form-grid">
          <label>Esito
            <select bind:value={evidenceForm.esito}>
              <option value="non-ancora">Non ancora</option><option value="parziale">Parziale</option>
              <option value="solida">Solida</option><option value="da-valutare">Da valutare</option>
            </select>
          </label>
          <label>Incertezza
            <select bind:value={evidenceForm.incertezza}>
              <option value="bassa">Bassa</option><option value="media">Media</option>
              <option value="alta">Alta</option><option value="non-valutabile">Non valutabile</option>
            </select>
          </label>
          <label>Origine valutazione
            <select bind:value={evidenceForm.origineValutazione}>
              <option value="automatica-regole">Automatica a regole</option>
              <option value="autovalutazione">Autovalutazione</option>
              <option value="proposta-ai">Proposta AI</option>
              <option value="confermata-utente">Confermata dall’utente</option>
            </select>
          </label>
          <label>Autore valutazione<input bind:value={evidenceForm.autoreValutazione} /></label>
          <label>Revisione / conferma
            <select bind:value={evidenceForm.statoRevisione}>
              <option value="non-revisionata">Non revisionata</option>
              <option value="revisionata">Revisionata</option>
              <option value="confermata">Confermata</option>
              <option value="corretta">Corretta</option>
            </select>
          </label>
          <label>Rating memoria
            <select bind:value={evidenceForm.ratingMemoria}>
              <option value="again">Again — da ripetere presto</option>
              <option value="hard">Hard</option><option value="good">Good</option><option value="easy">Easy</option>
            </select>
          </label>
        </div>
        <label>Nota valutazione<textarea rows="3" bind:value={evidenceForm.nota}></textarea></label>
        <button onclick={saveEvidence}>Registra prova e pianifica recupero</button>
        <p class="small">Una proposta AI confermata resta di origine AI revisionata/confermata, non una prova oggettiva.</p>
      </article>
    </div>

    <article class="card-panel wide">
      <h3>Prove recenti e padronanza per capacità</h3>
      <div class="mastery-grid">
        {#each mastery as item}
          <div class="mini-card">
            <strong>{item.label}</strong>
            <span>{item.level}</span>
            <small>{item.explanation}</small>
          </div>
        {/each}
      </div>
      <ul class="item-list">
        {#each [...snapshot.evidences].reverse().slice(0, 12) as evidence}
          <li class="evidence-row">
            <div>
              <strong>{capacitaLabels[evidence.capacita]} — {evidence.esito}</strong>
              <span>Origine {evidence.origineValutazione} · autore {evidence.autoreValutazione} · revisione {evidence.statoRevisione} · incertezza {evidence.incertezza}</span>
            </div>
            {#if evidence.statoRevisione !== 'confermata'}
              <button class="secondary" onclick={() => confirmEvidence(evidence)}>Conferma valutazione</button>
            {/if}
          </li>
        {/each}
      </ul>
    </article>
  {/if}

  {#if section === 'mappa'}
    <article class="card-panel wide">
      <h3>Knowledge Mapper</h3>
      <p class="muted">Vista grafo dei contenuti di questo ambiente. I collegamenti fonte→concetto→domanda sono automatici dalla struttura; gli altri sono modificabili.</p>
      {#if graphNodes.length}
        <svg class="graph" viewBox="0 0 100 100" role="img" aria-label="Mappa delle conoscenze">
          {#each graphLines as edge}
            <line x1={edge.x1} y1={edge.y1} x2={edge.x2} y2={edge.y2} />
          {/each}
          {#each positionedGraphNodes as node}
            <g>
              <circle cx={node.x} cy={node.y} r="3.2" class={node.type} />
              <text x={node.x} y={node.y - 4.2} text-anchor="middle">{node.label.slice(0, 24)}</text>
            </g>
          {/each}
        </svg>
      {:else}
        <p>Nessun nodo ancora: crea una fonte e un concetto nel percorso.</p>
      {/if}

      <h4>Aggiungi collegamento modificabile</h4>
      <div class="form-grid">
        <label>Da tipo
          <select bind:value={relationForm.fromType}>
            <option value="fonte">Fonte</option><option value="concetto">Concetto</option>
            <option value="domanda">Domanda</option><option value="espressione">Espressione</option>
          </select>
        </label>
        <label>Da
          <select bind:value={relationForm.fromId}>
            <option value="">Scegli</option>
            {#each graphNodes.filter((node) => node.type === relationForm.fromType) as node}<option value={node.id}>{node.label}</option>{/each}
          </select>
        </label>
        <label>A tipo
          <select bind:value={relationForm.toType}>
            <option value="fonte">Fonte</option><option value="concetto">Concetto</option>
            <option value="domanda">Domanda</option><option value="espressione">Espressione</option>
          </select>
        </label>
        <label>A
          <select bind:value={relationForm.toId}>
            <option value="">Scegli</option>
            {#each graphNodes.filter((node) => node.type === relationForm.toType) as node}<option value={node.id}>{node.label}</option>{/each}
          </select>
        </label>
        <label>Tipo relazione<input bind:value={relationForm.tipo} /></label>
        <label class="check"><input type="checkbox" bind:checked={relationForm.verificata} /> Relazione verificata</label>
      </div>
      <label>Nota<textarea rows="3" bind:value={relationForm.nota}></textarea></label>
      <button onclick={saveRelation}>Salva collegamento</button>
      <ul class="item-list">
        {#each snapshot.relations as relation}
          <li class="evidence-row">
            <div><strong>{entityLabel(relation.fromType, relation.fromId)} → {entityLabel(relation.toType, relation.toId)}</strong><span>{relation.tipo} · {relation.verificata ? 'verificata' : 'da verificare'} · {relation.nota}</span></div>
            <button class="secondary" onclick={() => run('Collegamento eliminato su tua richiesta.', async () => learningRepository.deleteRelation(ambiente, relation.id))}>Elimina</button>
          </li>
        {/each}
      </ul>
    </article>
  {/if}

  {#if section === 'tutor'}
    <div class="grid-two">
      <article class="card-panel">
        <h3>Socratic Tutor locale</h3>
        <p class="muted">Domande progressive a regole, senza AI e senza risposta pronta. Usa fonte, concetto e domanda selezionati nel percorso.</p>
        <p><strong>Fonte:</strong> {selectedSource?.titolo ?? 'non selezionata'}<br /><strong>Concetto:</strong> {selectedConcept?.titolo ?? 'non selezionato'}</p>
        <div class="actions-row">
          <button onclick={() => startSession(false)}>Avvia sessione tutor</button>
          <button class="secondary" onclick={() => startSession(true)}>Avvia sessione intelligente 15 min</button>
        </div>
        <h4>Passaggio {tutorStage + 1} di {tutorSteps.length}: {tutorSteps[tutorStage].stage}</h4>
        <p class="tutor-prompt">{tutorSteps[tutorStage].prompt}</p>
        <button class="secondary" onclick={() => (tutorFeedbackText = `Indizio: ${tutorSteps[tutorStage].hint}`)}>Mostra indizio</button>
        <label>La tua risposta — bozza autosalvata
          <textarea rows="7" bind:value={tutorAnswer} oninput={() => queueDraft('tutor', { testo: tutorAnswer })}></textarea>
        </label>
        {#if tutorFeedbackText}<p class="notice-inline">{tutorFeedbackText}</p>{/if}
        <div class="actions-row">
          <button onclick={tutorNext}>Salva e continua</button>
          <button class="secondary" disabled={tutorStage === 0} onclick={() => (tutorStage -= 1)}>Indietro</button>
        </div>
      </article>
      <article class="card-panel">
        <h3>Sessioni di studio</h3>
        <ul class="item-list">
          {#each [...snapshot.sessions].reverse() as session}
            <li class="evidence-row">
              <div>
                <strong>{session.titolo}</strong>
                <span>{session.stato} · {session.startedAt.slice(0, 16).replace('T', ' ')} · {session.tutorTranscript.length} interventi</span>
                <small>{session.attivita.join(' · ')}</small>
              </div>
              {#if session.stato === 'in-corso'}
                <button class="secondary" onclick={() => completeSession(session)}>Completa</button>
              {/if}
            </li>
          {/each}
        </ul>
      </article>
    </div>
  {/if}

  {#if section === 'memoria'}
    <div class="grid-two">
      <article class="card-panel">
        <h3>Memory Engine — recuperi dovuti ({due.length})</h3>
        <p class="muted">Pianificazione trasparente ispirata ai principi FSRS: stabilità, difficoltà e recuperabilità. Non è l’algoritmo ufficiale FSRS e non usa pesi ottimizzati sui tuoi dati.</p>
        <ul class="item-list">
          {#each due as question}
            <li class="evidence-row">
              <div>
                <strong>{question.testo}</strong>
                <span>Scadenza {question.dueAt.slice(0, 10)} · intervallo {question.intervalDays} giorni · stabilità {question.stability} · difficoltà {question.difficulty} · ripetizioni {question.reps} · errori {question.lapses}</span>
              </div>
              <div class="actions-row">
                <button onclick={() => { answerForm.questionId = question.id; answerForm.tipo = 'recupero'; section = 'percorso'; }}>Recupera ora</button>
                <button class="secondary" onclick={() => postponeQuestion(question, 1)}>Rimanda 1 giorno</button>
              </div>
            </li>
          {/each}
        </ul>
        {#if !due.length}<p>Nessun recupero dovuto ora.</p>{/if}
      </article>
      <article class="card-panel">
        <h3>Previsione carico 14 giorni</h3>
        <ul class="item-list">
          {#each forecast as day}
            <li class="evidence-row"><strong>{day.date}</strong><span>{day.count} recuperi{day.overdue ? `, inclusi ${day.overdue} arretrati` : ''}</span></li>
          {/each}
        </ul>
        <h4>Cronologia prove</h4>
        <ul class="item-list">
          {#each [...snapshot.evidences].reverse().slice(0, 15) as evidence}
            <li><strong>{evidence.createdAt.slice(0, 10)} — {evidence.esito}</strong><span>{capacitaLabels[evidence.capacita]} · rating {evidence.ratingMemoria}</span></li>
          {/each}
        </ul>
      </article>
    </div>
  {/if}

  {#if section === 'espressione'}
    <div class="grid-two">
      <article class="card-panel">
        <h3>Expression Lab</h3>
        <label>Tipo
          <select bind:value={expressionForm.tipo} onchange={() => queueDraft('espressione', expressionForm)}>
            <option value="spiegazione">Spiegazione</option>
            <option value="riassunto">Riassunto</option>
            <option value="commento-breve">Commento breve</option>
            <option value="testo-strutturato">Testo strutturato</option>
          </select>
        </label>
        <label>Titolo<input bind:value={expressionForm.titolo} oninput={() => queueDraft('espressione', expressionForm)} /></label>
        <label>Testo — bozza autosalvata<textarea rows="12" bind:value={expressionForm.corpo} oninput={() => queueDraft('espressione', expressionForm)}></textarea></label>
        <div class="form-grid">
          <label>Fonti collegate
            <select multiple size="5" bind:value={expressionForm.sourceIds} onchange={() => queueDraft('espressione', expressionForm)}>
              {#each snapshot.sources as source}<option value={source.id}>{source.titolo}</option>{/each}
            </select>
          </label>
          <label>Concetti collegati
            <select multiple size="5" bind:value={expressionForm.conceptIds} onchange={() => queueDraft('espressione', expressionForm)}>
              {#each snapshot.concepts as concept}<option value={concept.id}>{concept.titolo}</option>{/each}
            </select>
          </label>
        </div>
        <label>Criteri di confronto<textarea rows="4" bind:value={expressionForm.criteri} oninput={() => queueDraft('espressione', expressionForm)}></textarea></label>
        <label>Stato
          <select bind:value={expressionForm.stato} onchange={() => queueDraft('espressione', expressionForm)}>
            <option value="bozza">Bozza salvata</option><option value="confermato">Confermato</option>
          </select>
        </label>
        <p class="state-line">
          Parole: {expressionForm.corpo.trim() ? expressionForm.corpo.trim().split(/\s+/).length : 0} ·
          Fonti: {expressionForm.sourceIds.length} · Concetti: {expressionForm.conceptIds.length}
        </p>
        <div class="actions-row">
          <button onclick={saveExpression}>Salva nuova versione</button>
          <button class="secondary" onclick={() => (expressionForm = blankExpression())}>Nuova espressione</button>
        </div>
      </article>
      <article class="card-panel">
        <h3>Versioni e confronto</h3>
        <ul class="item-list">
          {#each snapshot.expressions as expression}
            <li><button class="list-button" onclick={() => editExpression(expression)}><strong>{expression.titolo}</strong><span>{expression.tipo} · v{expression.versione} · {expression.stato}</span></button></li>
          {/each}
        </ul>
        <label>Versione precedente da confrontare
          <select bind:value={compareVersionId}>
            <option value="">Scegli una versione</option>
            {#each snapshot.expressionVersions.filter((item) => item.expressionId === expressionForm.id) as version}
              <option value={version.id}>v{version.versione} — {version.createdAt.slice(0, 16).replace('T', ' ')}</option>
            {/each}
          </select>
        </label>
        {#if compareVersion}
          <div class="compare-grid">
            <div><h4>Versione {compareVersion.versione}</h4><p>{compareVersion.corpo}</p></div>
            <div><h4>Testo corrente</h4><p>{expressionForm.corpo}</p></div>
          </div>
        {/if}
        <h4>Criteri e fonti</h4>
        <p>{expressionForm.criteri || 'Nessun criterio indicato.'}</p>
        <ul>
          {#each expressionForm.sourceIds as sourceId}
            <li>{entityLabel('fonte', sourceId)}</li>
          {/each}
        </ul>
      </article>
    </div>
  {/if}

  {#if section === 'adattivita'}
    <div class="grid-two">
      <article class="card-panel">
        <h3>Learning Analytics — dati reali locali</h3>
        <div class="stats-grid">
          <div><strong>{analytics.sources}</strong><span>fonti</span></div>
          <div><strong>{analytics.verifiedSources}</strong><span>fonti verificate</span></div>
          <div><strong>{analytics.concepts}</strong><span>concetti</span></div>
          <div><strong>{analytics.questions}</strong><span>domande</span></div>
          <div><strong>{analytics.evidences}</strong><span>prove</span></div>
          <div><strong>{analytics.recentEvidence}</strong><span>prove 30 giorni</span></div>
          <div><strong>{analytics.due}</strong><span>recuperi dovuti</span></div>
          <div><strong>{analytics.expressions}</strong><span>espressioni</span></div>
          <div><strong>{analytics.sessionsCompleted}</strong><span>sessioni completate</span></div>
          <div><strong>{analytics.aiQuarantine}</strong><span>AI in quarantena</span></div>
        </div>
        <h4>Esiti prove</h4>
        <ul>
          {#each Object.entries(analytics.byOutcome) as [outcome, count]}<li>{outcome}: {count}</li>{/each}
        </ul>
        <h4>Qualità dati ({quality.length})</h4>
        <ul class="item-list">
          {#each quality as issue}
            <li><strong>[{issue.severity}] {issue.title}</strong><span>{issue.explanation}</span></li>
          {/each}
        </ul>
        {#if !quality.length}<p>Nessuna segnalazione qualità con le regole attuali.</p>{/if}
      </article>
      <article class="card-panel">
        <h3>Adaptive Learning</h3>
        <p class="muted">Raccomandazioni spiegabili da scadenze, prove, origine/conferma, recenza e qualità. Nessun punteggio unico.</p>
        <ul class="item-list">
          {#each recommendations as recommendation}
            <li><strong>{recommendation.title} · {recommendation.minutes} min</strong><span>{recommendation.reason}</span></li>
          {/each}
        </ul>
        <h4>{sessionPlan.title}</h4>
        <p>{sessionPlan.explanation}</p>
        <ol>
          {#each sessionPlan.activities as activity}
            <li><strong>{activity.minutes} min — {activity.title}</strong><br /><span>{activity.reason}</span></li>
          {/each}
        </ol>
        <button onclick={() => startSession(true)}>Avvia sessione intelligente</button>
        <h4>Padronanza per capacità</h4>
        {#each mastery as item}
          <p><strong>{item.label}:</strong> {item.level}. {item.explanation}</p>
        {/each}
      </article>
    </div>
  {/if}

  {#if section === 'dati'}
    <div class="grid-two">
      <article class="card-panel">
        <h3>Knowledge Export e portabilità</h3>
        <p class="muted">Backup JSON completo separato per ambiente, con manifest, checksum, relazioni, cronologia, provenienza e allegati. Markdown/CSV sono per consultazione o importazione selettiva e non sostituiscono il backup completo.</p>
        <div class="actions-row">
          <button disabled={operationBusy} onclick={exportBackup}>Esporta backup completo JSON</button>
          <button class="secondary" onclick={() => download(`muse-lab-${ambiente}.md`, snapshotToMarkdown(snapshot), 'text/markdown;charset=utf-8')}>Markdown consultazione</button>
          <button class="secondary" onclick={exportSelectiveJson}>JSON selettivo</button>
        </div>
        <h4>Pacchetti Obsidian / Notion senza integrazione diretta</h4>
        <div class="actions-row">
          <button class="secondary" onclick={() => download(`muse-lab-${ambiente}-obsidian.md`, snapshotToObsidianMarkdown(snapshot), 'text/markdown;charset=utf-8')}>Pacchetto Obsidian Markdown</button>
          <button class="secondary" onclick={() => download(`muse-lab-${ambiente}-notion-fonti.csv`, sourcesCsv(snapshot), 'text/csv;charset=utf-8')}>Notion CSV fonti</button>
          <button class="secondary" onclick={() => download(`muse-lab-${ambiente}-notion-domande.csv`, questionsCsv(snapshot), 'text/csv;charset=utf-8')}>Notion CSV domande</button>
          <button class="secondary" onclick={() => download(`muse-lab-${ambiente}-notion-prove.csv`, evidencesCsv(snapshot), 'text/csv;charset=utf-8')}>Notion CSV prove</button>
        </div>
        <h4>Importazione selettiva</h4>
        <label>Tipo importazione
          <select bind:value={importKind}>
            <option value="fonti-csv">Fonti CSV</option>
            <option value="domande-csv">Domande CSV</option>
            <option value="obsidian-markdown">Obsidian Markdown</option>
            <option value="markdown">Markdown generico</option>
            <option value="json-selettivo">JSON selettivo</option>
          </select>
        </label>
        <label>File da importare<input type="file" accept=".csv,.md,.markdown,.json,text/csv,text/markdown,application/json" onchange={importSelective} /></label>

        <h4>Ripristino backup completo</h4>
        <p class="muted">Validazione e simulazione prima dell’attivazione. La generazione attiva resta intatta finché non confermi.</p>
        <label>File backup JSON<input type="file" accept="application/json,.json" onchange={importBackup} /></label>
        {#if restoreReport}<pre class="report">{restoreReport}</pre>{/if}
        {#if readyOperationId}
          <div class="actions-row">
            <button disabled={operationBusy} onclick={activateRestore}>Conferma attivazione candidata</button>
            <button class="secondary" disabled={operationBusy} onclick={discardCandidate}>Elimina candidata</button>
          </div>
        {/if}
        <label class="check"><input type="checkbox" bind:checked={rollbackConfirm} /> Confermo il ritorno alla precedente anche se la generazione attiva ha modifiche successive</label>
        <button class="secondary" disabled={operationBusy} onclick={rollback}>Torna alla generazione precedente</button>
      </article>

      <article class="card-panel">
        <h3>Storage Health e generazioni</h3>
        {#if health}
          <ul>
            <li>Persistenza supportata: {health.persistenceSupported ? 'sì' : 'no'}</li>
            <li>Persistenza attiva: {health.persisted === undefined ? 'non leggibile' : health.persisted ? 'sì' : 'no'}</li>
            <li>Spazio stimato: {formatBytes(health.usage)} su {formatBytes(health.quota)}{health.usagePercent !== undefined ? ` (${health.usagePercent}%)` : ''}</li>
            <li>Ultimo backup ambiente: {health.lastBackupAt ?? 'mai'}</li>
          </ul>
          {#each health.warnings as warning}<p class="notice-inline">{warning}</p>{/each}
        {/if}
        <button class="secondary" onclick={requestPersistence}>Richiedi / ricontrolla persistenza</button>
        <h4>Generazioni</h4>
        <ul class="item-list">
          {#each generations as generation}
            <li><strong>{generation.role}</strong><span>{generation.generationId} · {generation.state} · {generation.createdAt.slice(0, 16).replace('T', ' ')}</span></li>
          {/each}
        </ul>
        <h4>Operazioni recenti</h4>
        <ul class="item-list">
          {#each operations.slice(0, 10) as operation}
            <li><strong>{operation.type} — {operation.state}</strong><span>{operation.detail} · {operation.updatedAt.slice(0, 16).replace('T', ' ')}</span></li>
          {/each}
        </ul>
        <h4>Allegati deduplicati ({snapshot.attachments.length})</h4>
        <ul class="item-list">
          {#each snapshot.attachments as attachment}
            <li><strong>{attachment.nome}</strong><span>{formatBytes(attachment.dimensione)} · SHA-256 {attachment.hash.slice(0, 16)}… · nessuna pulizia automatica</span></li>
          {/each}
        </ul>
      </article>

      <article class="card-panel wide">
        <h3>Ponte AI manuale controllato</h3>
        <p class="muted">Nessuna chiave API, nessun invio automatico. Prepari e copi/scarichi il contesto; incolli la risposta; resta in quarantena finché non la revisioni.</p>
        <label>Titolo / richiesta<input bind:value={aiForm.titolo} /></label>
        <div class="actions-row">
          <button onclick={copyAiContext}>Prepara e copia contesto</button>
          <button class="secondary" onclick={() => { aiForm.contesto = buildAiContext(); download(`muse-lab-${ambiente}-contesto-ai.json`, aiForm.contesto, 'application/json'); }}>Scarica contesto JSON</button>
        </div>
        <label>Contesto preparato<textarea rows="8" bind:value={aiForm.contesto}></textarea></label>
        <label>Risposta AI da importare in quarantena<textarea rows="8" bind:value={aiForm.risposta}></textarea></label>
        <label>Nota di revisione<textarea rows="3" bind:value={aiForm.notaRevisione}></textarea></label>
        <button onclick={importAiResponse}>Importa risposta in quarantena</button>
        <ul class="item-list">
          {#each [...snapshot.aiImports].reverse() as item}
            <li class="evidence-row">
              <div>
                <strong>{item.titolo}</strong>
                <span>Stato {item.stato} · hash contesto {item.contestoHash.slice(0, 16)}…</span>
                <small>{item.risposta.slice(0, 240)}</small>
              </div>
              <div class="actions-row">
                <button class="secondary" onclick={() => reviewAi(item, 'revisionata')}>Revisionata</button>
                <button class="secondary" onclick={() => reviewAi(item, 'rifiutata')}>Rifiuta</button>
                <button onclick={() => convertAiToConcept(item)}>Converti in concetto bozza</button>
              </div>
            </li>
          {/each}
        </ul>
      </article>
    </div>
  {/if}
</section>

<style>
  .workspace {
    max-width: 1100px;
    margin: 28px auto 0;
    padding: 28px;
    border-radius: 28px;
    background: rgb(255 255 255 / 78%);
    box-shadow: 0 16px 45px #7aa7c722;
  }
  :global(main.dark) .workspace { background: #16222e; }
  .workspace-head { display: flex; justify-content: space-between; gap: 24px; align-items: start; }
  .search { min-width: min(340px, 100%); }
  .module-nav { display: flex; flex-wrap: wrap; gap: 8px; margin: 22px 0; }
  .module-nav button { background: #e8eef5; color: #174a7c; }
  :global(main.dark) .module-nav button { background: #26384a; color: #eaf4ff; }
  .module-nav button.active { background: #007aff; color: white; }
  .grid-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
  .card-panel {
    padding: 24px; border-radius: 24px; background: white; color: #111;
    box-shadow: 0 10px 32px #7aa7c71f; min-width: 0;
  }
  :global(main.dark) .card-panel { background: #1a2633; color: white; }
  .card-panel.wide { margin-top: 18px; }
  .form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
  label { margin: 12px 0; }
  select {
    font: inherit; padding: 14px; border: 1px solid #d0d7e3; border-radius: 14px;
    width: 100%; background: white; color: #111;
  }
  .actions-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin: 14px 0; }
  .button-link {
    display: inline-flex; min-height: 44px; align-items: center; padding: 12px 16px;
    border-radius: 14px; background: #e8eef5; color: #174a7c; font-weight: 600; text-decoration: none;
  }
  .item-list { list-style: none; padding: 0; margin: 14px 0; display: grid; gap: 10px; }
  .item-list li { display: grid; gap: 4px; }
  .item-list span, .item-list small, .small { color: #667085; }
  :global(main.dark) .item-list span, :global(main.dark) .item-list small, :global(main.dark) .small { color: #aeb9c6; }
  .list-button {
    width: 100%; text-align: left; background: #f2f7fc; color: #111;
    display: grid; gap: 4px; border-radius: 16px;
  }
  :global(main.dark) .list-button { background: #223447; color: white; }
  .evidence-row {
    display: flex !important; justify-content: space-between; gap: 16px; align-items: start;
    padding: 14px; border: 1px solid #dbe5ef; border-radius: 16px;
  }
  .evidence-row > div:first-child { display: grid; gap: 4px; min-width: 0; }
  .success { padding: 14px 16px; border-radius: 16px; background: #effaf2; color: #14532d; }
  .error-box { padding: 14px 16px; border-radius: 16px; background: #fff1f0; color: #8a1c13; white-space: pre-wrap; }
  .policy, .notice-inline { padding: 14px 16px; border-radius: 16px; background: #fff7e8; color: #5c3a00; }
  .state-line { font-weight: 600; }
  .mastery-grid, .stats-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
  .mini-card, .stats-grid > div {
    display: grid; gap: 5px; padding: 16px; border-radius: 18px; background: #f2f7fc;
  }
  :global(main.dark) .mini-card, :global(main.dark) .stats-grid > div { background: #223447; }
  .stats-grid strong { font-size: 28px; }
  .graph { width: 100%; min-height: 420px; background: #f7fbff; border-radius: 22px; }
  :global(main.dark) .graph { background: #101c28; }
  .graph line { stroke: #8fb8dd; stroke-width: 0.35; }
  .graph circle { fill: #007aff; }
  .graph circle.fonte { fill: #ff9500; }
  .graph circle.domanda { fill: #34c759; }
  .graph circle.espressione { fill: #af52de; }
  .graph text { font-size: 2.4px; fill: currentColor; }
  .tutor-prompt { font-size: 1.15rem; line-height: 1.55; }
  .compare-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .compare-grid > div { padding: 16px; border-radius: 16px; background: #f2f7fc; white-space: pre-wrap; }
  :global(main.dark) .compare-grid > div { background: #223447; }
  .report { white-space: pre-wrap; padding: 16px; border-radius: 16px; background: #f2f7fc; color: #111; }
  .check { display: flex; flex-direction: row; align-items: center; gap: 10px; }
  .check input { width: auto; }
  @media (max-width: 850px) {
    .workspace { padding: 20px; }
    .workspace-head, .grid-two, .form-grid, .mastery-grid, .stats-grid, .compare-grid { grid-template-columns: 1fr; }
    .workspace-head { display: grid; }
    .evidence-row { flex-direction: column; }
    .graph { min-height: 320px; }
  }
</style>
