import Dexie, { type Table } from 'dexie';
import type { Ambiente } from '../core/environment';
import { bytesToBase64, newId, nowIso, sha256Hex } from './crypto';
import { assertAmbiente, assertEntityAmbiente, normalizeSourceForEnvironment, validateSourcePolicy } from './policy';
import {
  SCHEMA_VERSION,
  type AiImport,
  type Answer,
  type Attachment,
  type Concept,
  type Draft,
  type EnvironmentSnapshot,
  type Evidence,
  type Expression,
  type ExpressionVersion,
  type GenerationRecord,
  type LearningEvent,
  type OperationRecord,
  type Question,
  type Relation,
  type Source,
  type StudySession
} from './types';

interface TechnicalSetting {
  key: string;
  value: unknown;
  updatedAt: string;
}

class TechnicalDatabase extends Dexie {
  generations!: Table<GenerationRecord, string>;
  operations!: Table<OperationRecord, string>;
  settings!: Table<TechnicalSetting, string>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      generations: 'id, ambiente, role, generationId',
      operations: 'id, ambiente, state, updatedAt',
      settings: 'key'
    });
  }
}

export class EnvironmentDatabase extends Dexie {
  sources!: Table<Source, string>;
  concepts!: Table<Concept, string>;
  relations!: Table<Relation, string>;
  questions!: Table<Question, string>;
  answers!: Table<Answer, string>;
  evidences!: Table<Evidence, string>;
  drafts!: Table<Draft, string>;
  attachments!: Table<Attachment, string>;
  events!: Table<LearningEvent, string>;
  sessions!: Table<StudySession, string>;
  expressions!: Table<Expression, string>;
  expressionVersions!: Table<ExpressionVersion, string>;
  aiImports!: Table<AiImport, string>;
  meta!: Table<{ key: string; value: unknown; updatedAt: string }, string>;

  constructor(name: string) {
    super(name);
    this.version(SCHEMA_VERSION).stores({
      sources: 'id, ambiente, statoVerifica, updatedAt',
      concepts: 'id, ambiente, sourceId, updatedAt',
      relations: 'id, ambiente, fromId, toId',
      questions: 'id, ambiente, conceptId, sourceId, dueAt, capacita',
      answers: 'id, ambiente, questionId, submittedAt',
      evidences: 'id, ambiente, questionId, answerId, capacita, origineValutazione, statoRevisione',
      drafts: 'id, ambiente, kind, updatedAt',
      attachments: 'id, ambiente, hash, updatedAt',
      events: 'id, ambiente, entityId, at',
      sessions: 'id, ambiente, stato, startedAt',
      expressions: 'id, ambiente, tipo, stato, updatedAt',
      expressionVersions: 'id, ambiente, expressionId, versione',
      aiImports: 'id, ambiente, stato, updatedAt',
      meta: 'key'
    });
  }
}

export class StorageQuotaError extends Error {
  constructor(message = 'Spazio di archiviazione insufficiente. I dati originali non sono stati sostituiti.') {
    super(message);
    this.name = 'StorageQuotaError';
  }
}

function isQuotaError(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')
  ) || (error instanceof Error && /quota|spazio insufficiente/i.test(error.message));
}

export async function guardedWrite<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (isQuotaError(error)) throw new StorageQuotaError();
    throw error;
  }
}

const snapshotTables = [
  'sources',
  'concepts',
  'relations',
  'questions',
  'answers',
  'evidences',
  'drafts',
  'attachments',
  'events',
  'sessions',
  'expressions',
  'expressionVersions',
  'aiImports'
] as const;

export type SnapshotTable = (typeof snapshotTables)[number];

export function emptySnapshot(ambiente: Ambiente): EnvironmentSnapshot {
  return {
    ambiente,
    sources: [],
    concepts: [],
    relations: [],
    questions: [],
    answers: [],
    evidences: [],
    drafts: [],
    attachments: [],
    events: [],
    sessions: [],
    expressions: [],
    expressionVersions: [],
    aiImports: []
  };
}

export function snapshotCounts(snapshot: EnvironmentSnapshot): Record<string, number> {
  return Object.fromEntries(snapshotTables.map((table) => [table, snapshot[table].length]));
}

export class LearningRepository {
  readonly technical: TechnicalDatabase;
  private readonly prefix: string;
  private readonly openDatabases = new Map<string, EnvironmentDatabase>();

  constructor(prefix = 'muse-lab') {
    this.prefix = prefix;
    this.technical = new TechnicalDatabase(`${prefix}-tecnico-v1`);
  }

  private environmentDbName(ambiente: Ambiente, generationId: string): string {
    return `${this.prefix}-${ambiente}-gen-${generationId}`;
  }

  private openEnvironmentDb(ambiente: Ambiente, generationId: string): EnvironmentDatabase {
    const name = this.environmentDbName(ambiente, generationId);
    let db = this.openDatabases.get(name);
    if (!db) {
      db = new EnvironmentDatabase(name);
      this.openDatabases.set(name, db);
    }
    return db;
  }

  async initialize(): Promise<void> {
    await this.technical.open();
    for (const ambiente of ['generale', 'biblico'] as Ambiente[]) {
      const active = await this.getGenerationByRole(ambiente, 'active');
      if (!active) {
        const generationId = 'iniziale';
        const db = this.openEnvironmentDb(ambiente, generationId);
        await db.open();
        await this.writeMeta(db, 'schemaVersion', SCHEMA_VERSION);
        await this.writeMeta(db, 'generationId', generationId);
        await this.technical.generations.put({
          id: `${ambiente}:${generationId}`,
          ambiente,
          generationId,
          role: 'active',
          state: 'active',
          createdAt: nowIso(),
          activatedAt: nowIso()
        });
      }
    }
    await this.reconcileInterruptedOperations();
  }

  async getGenerationByRole(
    ambiente: Ambiente,
    role: GenerationRecord['role']
  ): Promise<GenerationRecord | undefined> {
    assertAmbiente(ambiente);
    const all = await this.technical.generations.where('ambiente').equals(ambiente).toArray();
    return all.find((generation) => generation.role === role);
  }

  async listGenerations(ambiente: Ambiente): Promise<GenerationRecord[]> {
    assertAmbiente(ambiente);
    return this.technical.generations.where('ambiente').equals(ambiente).toArray();
  }

  async activeDb(ambiente: Ambiente): Promise<EnvironmentDatabase> {
    assertAmbiente(ambiente);
    await this.initializeIfNeeded();
    const active = await this.getGenerationByRole(ambiente, 'active');
    if (!active) throw new Error(`Nessuna generazione attiva per l’ambiente ${ambiente}.`);
    const db = this.openEnvironmentDb(ambiente, active.generationId);
    await db.open();
    return db;
  }

  private initialized = false;
  private async initializeIfNeeded(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    await this.initialize();
  }

  private async writeMeta(db: EnvironmentDatabase, key: string, value: unknown): Promise<void> {
    await db.meta.put({ key, value, updatedAt: nowIso() });
  }

  private async touch(db: EnvironmentDatabase): Promise<void> {
    await this.writeMeta(db, 'lastModifiedAt', nowIso());
  }

  async lastModifiedAt(ambiente: Ambiente): Promise<string | undefined> {
    const db = await this.activeDb(ambiente);
    return (await db.meta.get('lastModifiedAt'))?.value as string | undefined;
  }

  async snapshot(ambiente: Ambiente): Promise<EnvironmentSnapshot> {
    const db = await this.activeDb(ambiente);
    const result = emptySnapshot(ambiente);
    for (const table of snapshotTables) {
      const rows = await db.table(table).toArray();
      for (const row of rows) assertEntityAmbiente(ambiente, row);
      (result[table] as unknown[]) = rows;
    }
    return result;
  }

  async search(ambiente: Ambiente, query: string): Promise<EnvironmentSnapshot> {
    const snapshot = await this.snapshot(ambiente);
    const needle = query.trim().toLocaleLowerCase('it');
    if (!needle) return snapshot;
    const match = (value: unknown) => JSON.stringify(value).toLocaleLowerCase('it').includes(needle);
    return {
      ...snapshot,
      sources: snapshot.sources.filter(match),
      concepts: snapshot.concepts.filter(match),
      questions: snapshot.questions.filter(match),
      expressions: snapshot.expressions.filter(match),
      aiImports: snapshot.aiImports.filter(match)
    };
  }

  private async recordEvent(
    db: EnvironmentDatabase,
    ambiente: Ambiente,
    entityType: string,
    entityId: string,
    azione: string,
    dettaglio = ''
  ): Promise<void> {
    const at = nowIso();
    await db.events.put({
      id: newId('evento'),
      ambiente,
      entityType,
      entityId,
      azione,
      dettaglio,
      at,
      createdAt: at,
      updatedAt: at,
      revision: 1
    });
  }

  private prepareEntity<T extends { id?: string; ambiente: Ambiente; createdAt?: string; updatedAt?: string; revision?: number }>(
    ambiente: Ambiente,
    entity: T,
    prefix: string
  ): T & { id: string; createdAt: string; updatedAt: string; revision: number } {
    assertAmbiente(ambiente);
    assertEntityAmbiente(ambiente, entity);
    const at = nowIso();
    return {
      ...entity,
      id: entity.id || newId(prefix),
      createdAt: entity.createdAt || at,
      updatedAt: at,
      revision: (entity.revision ?? 0) + 1
    };
  }

  async saveSource(ambiente: Ambiente, input: Source): Promise<Source> {
    const normalized = normalizeSourceForEnvironment(ambiente, input);
    const errors = validateSourcePolicy(ambiente, normalized);
    if (errors.length) throw new Error(errors.join(' '));
    const source = this.prepareEntity(ambiente, normalized, 'fonte');
    const db = await this.activeDb(ambiente);
    await guardedWrite(() =>
      db.transaction('rw', db.sources, db.events, db.meta, async () => {
        await db.sources.put(source);
        await this.recordEvent(db, ambiente, 'fonte', source.id, 'salvata', source.titolo);
        await this.touch(db);
      })
    );
    return source;
  }

  async saveConcept(ambiente: Ambiente, input: Concept): Promise<Concept> {
    const db = await this.activeDb(ambiente);
    const source = await db.sources.get(input.sourceId);
    if (!source) throw new Error('Concetto non salvato: fonte collegata non trovata in questo ambiente.');
    assertEntityAmbiente(ambiente, source);
    const concept = this.prepareEntity(ambiente, input, 'concetto');
    await guardedWrite(() =>
      db.transaction('rw', db.concepts, db.events, db.meta, async () => {
        await db.concepts.put(concept);
        await this.recordEvent(db, ambiente, 'concetto', concept.id, 'salvato', concept.titolo);
        await this.touch(db);
      })
    );
    return concept;
  }

  async saveRelation(ambiente: Ambiente, input: Relation): Promise<Relation> {
    const db = await this.activeDb(ambiente);
    const tableFor = (type: Relation['fromType']) =>
      type === 'fonte' ? db.sources : type === 'concetto' ? db.concepts : type === 'domanda' ? db.questions : db.expressions;
    const from = await tableFor(input.fromType).get(input.fromId);
    const to = await tableFor(input.toType).get(input.toId);
    if (!from || !to) throw new Error('Relazione non salvata: uno dei contenuti collegati non esiste in questo ambiente.');
    assertEntityAmbiente(ambiente, from);
    assertEntityAmbiente(ambiente, to);
    const relation = this.prepareEntity(ambiente, input, 'relazione');
    await guardedWrite(() =>
      db.transaction('rw', db.relations, db.events, db.meta, async () => {
        await db.relations.put(relation);
        await this.recordEvent(db, ambiente, 'relazione', relation.id, 'salvata', relation.tipo);
        await this.touch(db);
      })
    );
    return relation;
  }

  async deleteRelation(ambiente: Ambiente, id: string): Promise<void> {
    const db = await this.activeDb(ambiente);
    const relation = await db.relations.get(id);
    if (!relation) return;
    assertEntityAmbiente(ambiente, relation);
    await guardedWrite(() =>
      db.transaction('rw', db.relations, db.events, db.meta, async () => {
        await db.relations.delete(id);
        await this.recordEvent(db, ambiente, 'relazione', id, 'eliminata-dall-utente');
        await this.touch(db);
      })
    );
  }

  async saveQuestion(ambiente: Ambiente, input: Question): Promise<Question> {
    const db = await this.activeDb(ambiente);
    const concept = await db.concepts.get(input.conceptId);
    if (!concept) throw new Error('Domanda non salvata: concetto non trovato in questo ambiente.');
    assertEntityAmbiente(ambiente, concept);
    const question = this.prepareEntity(
      ambiente,
      { ...input, sourceId: concept.sourceId },
      'domanda'
    );
    await guardedWrite(() =>
      db.transaction('rw', db.questions, db.events, db.meta, async () => {
        await db.questions.put(question);
        await this.recordEvent(db, ambiente, 'domanda', question.id, 'salvata', question.testo);
        await this.touch(db);
      })
    );
    return question;
  }

  async saveAnswer(ambiente: Ambiente, input: Answer): Promise<Answer> {
    const db = await this.activeDb(ambiente);
    const question = await db.questions.get(input.questionId);
    if (!question) throw new Error('Risposta non salvata: domanda non trovata in questo ambiente.');
    assertEntityAmbiente(ambiente, question);
    const answer = this.prepareEntity(ambiente, input, 'risposta');
    await guardedWrite(() =>
      db.transaction('rw', db.answers, db.events, db.meta, async () => {
        await db.answers.put(answer);
        await this.recordEvent(db, ambiente, 'risposta', answer.id, 'inviata', answer.tipo);
        await this.touch(db);
      })
    );
    return answer;
  }

  async saveEvidence(ambiente: Ambiente, input: Evidence): Promise<Evidence> {
    const db = await this.activeDb(ambiente);
    const [question, answer] = await Promise.all([
      db.questions.get(input.questionId),
      db.answers.get(input.answerId)
    ]);
    if (!question || !answer || answer.questionId !== question.id) {
      throw new Error('Prova non salvata: domanda e risposta non corrispondono in questo ambiente.');
    }
    assertEntityAmbiente(ambiente, question);
    assertEntityAmbiente(ambiente, answer);
    const evidence = this.prepareEntity(ambiente, input, 'prova');
    await guardedWrite(() =>
      db.transaction('rw', db.evidences, db.events, db.meta, async () => {
        await db.evidences.put(evidence);
        await this.recordEvent(db, ambiente, 'prova', evidence.id, 'registrata', evidence.esito);
        await this.touch(db);
      })
    );
    return evidence;
  }

  async saveSession(ambiente: Ambiente, input: StudySession): Promise<StudySession> {
    const session = this.prepareEntity(ambiente, input, 'sessione');
    const db = await this.activeDb(ambiente);
    await guardedWrite(() =>
      db.transaction('rw', db.sessions, db.events, db.meta, async () => {
        await db.sessions.put(session);
        await this.recordEvent(db, ambiente, 'sessione', session.id, session.stato, session.titolo);
        await this.touch(db);
      })
    );
    return session;
  }

  async saveExpression(
    ambiente: Ambiente,
    input: Expression,
    notaVersione = 'Versione salvata dall’utente'
  ): Promise<Expression> {
    const db = await this.activeDb(ambiente);
    for (const sourceId of input.sourceIds) {
      const source = await db.sources.get(sourceId);
      if (!source) throw new Error('Espressione non salvata: una fonte collegata non esiste in questo ambiente.');
      assertEntityAmbiente(ambiente, source);
    }
    for (const conceptId of input.conceptIds) {
      const concept = await db.concepts.get(conceptId);
      if (!concept) throw new Error('Espressione non salvata: un concetto collegato non esiste in questo ambiente.');
      assertEntityAmbiente(ambiente, concept);
    }
    const existing = input.id ? await db.expressions.get(input.id) : undefined;
    const expression = this.prepareEntity(
      ambiente,
      { ...input, versione: existing ? existing.versione + 1 : Math.max(1, input.versione || 1) },
      'espressione'
    );
    const version: ExpressionVersion = {
      id: newId('versione-espressione'),
      ambiente,
      expressionId: expression.id,
      versione: expression.versione,
      titolo: expression.titolo,
      corpo: expression.corpo,
      nota: notaVersione,
      createdAt: expression.updatedAt,
      updatedAt: expression.updatedAt,
      revision: 1
    };
    await guardedWrite(() =>
      db.transaction('rw', db.expressions, db.expressionVersions, db.events, db.meta, async () => {
        await db.expressions.put(expression);
        await db.expressionVersions.put(version);
        await this.recordEvent(db, ambiente, 'espressione', expression.id, 'versione-salvata', `v${expression.versione}`);
        await this.touch(db);
      })
    );
    return expression;
  }

  async saveAiImport(ambiente: Ambiente, input: AiImport): Promise<AiImport> {
    const item = this.prepareEntity(ambiente, input, 'import-ai');
    const db = await this.activeDb(ambiente);
    await guardedWrite(() =>
      db.transaction('rw', db.aiImports, db.events, db.meta, async () => {
        await db.aiImports.put(item);
        await this.recordEvent(db, ambiente, 'import-ai', item.id, item.stato, item.titolo);
        await this.touch(db);
      })
    );
    return item;
  }

  async saveDraft(
    ambiente: Ambiente,
    kind: string,
    entityId: string,
    payload: Record<string, unknown>
  ): Promise<Draft> {
    const db = await this.activeDb(ambiente);
    const id = `${kind}:${entityId || 'nuovo'}`;
    const existing = await db.drafts.get(id);
    const draft: Draft = {
      id,
      ambiente,
      kind,
      entityId,
      payload,
      stato: 'bozza-salvata',
      createdAt: existing?.createdAt ?? nowIso(),
      updatedAt: nowIso(),
      revision: (existing?.revision ?? 0) + 1
    };
    await guardedWrite(() => db.drafts.put(draft));
    return draft;
  }

  async loadDraft(
    ambiente: Ambiente,
    kind: string,
    entityId = ''
  ): Promise<Draft | undefined> {
    const db = await this.activeDb(ambiente);
    const draft = await db.drafts.get(`${kind}:${entityId || 'nuovo'}`);
    if (draft) assertEntityAmbiente(ambiente, draft);
    return draft;
  }

  async deleteDraft(ambiente: Ambiente, kind: string, entityId = ''): Promise<void> {
    const db = await this.activeDb(ambiente);
    await db.drafts.delete(`${kind}:${entityId || 'nuovo'}`);
  }

  async addAttachment(
    ambiente: Ambiente,
    file: { nome: string; tipo: string; bytes: Uint8Array }
  ): Promise<Attachment> {
    const hash = await sha256Hex(file.bytes);
    const db = await this.activeDb(ambiente);
    const existing = await db.attachments.get(hash);
    if (existing) {
      assertEntityAmbiente(ambiente, existing);
      const verified = { ...existing, lastVerifiedAt: nowIso(), updatedAt: nowIso() };
      await guardedWrite(() => db.attachments.put(verified));
      return verified;
    }
    const attachment: Attachment = {
      id: hash,
      ambiente,
      hash,
      nome: file.nome,
      tipo: file.tipo || 'application/octet-stream',
      dimensione: file.bytes.byteLength,
      dataBase64: bytesToBase64(file.bytes),
      lastVerifiedAt: nowIso(),
      createdAt: nowIso(),
      updatedAt: nowIso(),
      revision: 1
    };
    await guardedWrite(() =>
      db.transaction('rw', db.attachments, db.events, db.meta, async () => {
        await db.attachments.put(attachment);
        await this.recordEvent(db, ambiente, 'allegato', hash, 'aggiunto', file.nome);
        await this.touch(db);
      })
    );
    return attachment;
  }

  async setSetting(key: string, value: unknown): Promise<void> {
    await this.technical.settings.put({ key, value, updatedAt: nowIso() });
  }

  async getSetting<T>(key: string): Promise<T | undefined> {
    return (await this.technical.settings.get(key))?.value as T | undefined;
  }

  async recordOperation(operation: OperationRecord): Promise<OperationRecord> {
    const updated = { ...operation, updatedAt: nowIso() };
    await this.technical.operations.put(updated);
    return updated;
  }

  async listOperations(ambiente: Ambiente): Promise<OperationRecord[]> {
    assertAmbiente(ambiente);
    const operations = await this.technical.operations.where('ambiente').equals(ambiente).toArray();
    return operations.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  async createCandidate(
    ambiente: Ambiente,
    snapshot: EnvironmentSnapshot,
    checksum: string
  ): Promise<{ generation: GenerationRecord; operation: OperationRecord }> {
    assertAmbiente(ambiente);
    if (snapshot.ambiente !== ambiente) throw new Error('Candidata rifiutata: ambiente del pacchetto diverso.');
    const generationId = `candidata-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const operation: OperationRecord = {
      id: newId('operazione'),
      ambiente,
      type: 'restore',
      state: 'building-candidate',
      startedAt: nowIso(),
      updatedAt: nowIso(),
      candidateGenerationId: generationId,
      detail: 'Costruzione database candidato; generazione attiva intatta.'
    };
    await this.recordOperation(operation);

    const db = this.openEnvironmentDb(ambiente, generationId);
    try {
      await db.open();
      await guardedWrite(() =>
        db.transaction(
          'rw',
          [
            db.sources, db.concepts, db.relations, db.questions, db.answers, db.evidences,
            db.drafts, db.attachments, db.events, db.sessions, db.expressions,
            db.expressionVersions, db.aiImports, db.meta
          ],
          async () => {
            for (const table of snapshotTables) {
              const rows = snapshot[table] as Array<{ ambiente: Ambiente }>;
              for (const row of rows) assertEntityAmbiente(ambiente, row);
              if (rows.length) await db.table(table).bulkAdd(rows);
            }
            await this.writeMeta(db, 'schemaVersion', SCHEMA_VERSION);
            await this.writeMeta(db, 'generationId', generationId);
            await this.writeMeta(db, 'sourceChecksum', checksum);
            await this.writeMeta(db, 'lastModifiedAt', nowIso());
          }
        )
      );

      operation.state = 'verifying';
      operation.detail = 'Verifica conteggi e ambiente del database candidato.';
      await this.recordOperation(operation);
      const candidateSnapshot = await this.snapshotFromDb(ambiente, db);
      const expected = snapshotCounts(snapshot);
      const actual = snapshotCounts(candidateSnapshot);
      if (JSON.stringify(expected) !== JSON.stringify(actual)) {
        throw new Error('Verifica candidata fallita: conteggi diversi dal pacchetto.');
      }

      const generation: GenerationRecord = {
        id: `${ambiente}:${generationId}`,
        ambiente,
        generationId,
        role: 'candidate',
        state: 'ready',
        createdAt: nowIso(),
        sourceChecksum: checksum,
        counts: actual
      };
      await this.technical.transaction('rw', this.technical.generations, this.technical.operations, async () => {
        const oldCandidates = await this.technical.generations
          .where('ambiente')
          .equals(ambiente)
          .filter((item) => item.role === 'candidate')
          .toArray();
        for (const old of oldCandidates) {
          await this.technical.generations.put({ ...old, role: 'archived', state: 'superseded-candidate' });
        }
        await this.technical.generations.put(generation);
        operation.state = 'ready';
        operation.detail = 'Candidata verificata. Attivazione possibile solo dopo conferma.';
        operation.report = { counts: actual, checksum };
        await this.technical.operations.put({ ...operation, updatedAt: nowIso() });
      });
      return { generation, operation };
    } catch (error) {
      operation.state = 'failed';
      operation.detail = error instanceof Error ? error.message : 'Costruzione candidata fallita.';
      await this.recordOperation(operation);
      throw error;
    }
  }

  private async snapshotFromDb(
    ambiente: Ambiente,
    db: EnvironmentDatabase
  ): Promise<EnvironmentSnapshot> {
    const result = emptySnapshot(ambiente);
    for (const table of snapshotTables) {
      const rows = await db.table(table).toArray();
      for (const row of rows) assertEntityAmbiente(ambiente, row);
      (result[table] as unknown[]) = rows;
    }
    return result;
  }

  async activateCandidate(ambiente: Ambiente, operationId: string): Promise<OperationRecord> {
    assertAmbiente(ambiente);
    const operation = await this.technical.operations.get(operationId);
    if (!operation || operation.ambiente !== ambiente || operation.state !== 'ready' || !operation.candidateGenerationId) {
      throw new Error('Attivazione bloccata: nessuna candidata verificata pronta per questo ambiente.');
    }
    const active = await this.getGenerationByRole(ambiente, 'active');
    const candidate = await this.getGenerationByRole(ambiente, 'candidate');
    if (!active || !candidate || candidate.generationId !== operation.candidateGenerationId) {
      throw new Error('Attivazione bloccata: registro generazioni incoerente.');
    }

    operation.state = 'switching';
    operation.previousGenerationId = active.generationId;
    operation.detail = 'Cambio generazione in corso; originale conservato come precedente.';
    await this.recordOperation(operation);

    try {
      await this.technical.transaction('rw', this.technical.generations, this.technical.operations, async () => {
        const oldPrevious = await this.technical.generations
          .where('ambiente')
          .equals(ambiente)
          .filter((item) => item.role === 'previous')
          .toArray();
        for (const item of oldPrevious) {
          await this.technical.generations.put({ ...item, role: 'archived', state: 'archived' });
        }
        await this.technical.generations.put({ ...active, role: 'previous', state: 'previous' });
        await this.technical.generations.put({
          ...candidate,
          role: 'active',
          state: 'active',
          activatedAt: nowIso()
        });
        operation.state = 'verifying-active';
        operation.detail = 'Verifica apertura della nuova generazione attiva.';
        await this.technical.operations.put({ ...operation, updatedAt: nowIso() });
      });

      const snapshot = await this.snapshot(ambiente);
      operation.state = 'completed';
      operation.detail = 'Ripristino completato e nuova generazione verificata.';
      operation.report = { ...(operation.report ?? {}), counts: snapshotCounts(snapshot) };
      await this.recordOperation(operation);
      return operation;
    } catch (error) {
      // Recupero sicuro: se la verifica post-cambio fallisce, il registro torna all’originale.
      await this.technical.transaction('rw', this.technical.generations, async () => {
        const currentActive = await this.getGenerationByRole(ambiente, 'active');
        const previous = await this.getGenerationByRole(ambiente, 'previous');
        if (currentActive && previous) {
          await this.technical.generations.put({ ...currentActive, role: 'candidate', state: 'ready' });
          await this.technical.generations.put({ ...previous, role: 'active', state: 'active' });
        }
      });
      operation.state = 'failed';
      operation.detail = 'Verifica post-attivazione fallita; registro riportato alla generazione originale.';
      await this.recordOperation(operation);
      throw error;
    }
  }

  async rollback(ambiente: Ambiente, confirmPossibleLoss = false): Promise<OperationRecord> {
    assertAmbiente(ambiente);
    const active = await this.getGenerationByRole(ambiente, 'active');
    const previous = await this.getGenerationByRole(ambiente, 'previous');
    if (!active || !previous) throw new Error('Nessuna generazione precedente disponibile per il ritorno.');
    const modified = await this.lastModifiedAt(ambiente);
    const hasLaterChanges = Boolean(
      active.activatedAt && modified && modified > active.activatedAt
    );
    if (hasLaterChanges && !confirmPossibleLoss) {
      throw new Error(
        'La generazione attiva contiene modifiche successive all’attivazione. Esporta un backup o conferma consapevolmente il ritorno alla precedente.'
      );
    }
    const operation: OperationRecord = {
      id: newId('operazione'),
      ambiente,
      type: 'rollback',
      state: 'switching',
      startedAt: nowIso(),
      updatedAt: nowIso(),
      candidateGenerationId: previous.generationId,
      previousGenerationId: active.generationId,
      detail: 'Ritorno alla generazione precedente in corso.'
    };
    await this.recordOperation(operation);
    await this.technical.transaction('rw', this.technical.generations, this.technical.operations, async () => {
      await this.technical.generations.put({ ...active, role: 'candidate', state: 'ready' });
      await this.technical.generations.put({
        ...previous,
        role: 'active',
        state: 'active',
        activatedAt: nowIso()
      });
      operation.state = 'verifying-active';
      await this.technical.operations.put({ ...operation, updatedAt: nowIso() });
    });
    await this.snapshot(ambiente);
    operation.state = 'completed';
    operation.detail = 'Ritorno alla generazione precedente completato e verificato.';
    await this.recordOperation(operation);
    return operation;
  }

  async discardCandidate(ambiente: Ambiente): Promise<void> {
    const candidate = await this.getGenerationByRole(ambiente, 'candidate');
    if (!candidate) return;
    const name = this.environmentDbName(ambiente, candidate.generationId);
    const db = this.openDatabases.get(name);
    db?.close();
    this.openDatabases.delete(name);
    await Dexie.delete(name);
    await this.technical.generations.delete(candidate.id);
  }

  async reconcileInterruptedOperations(): Promise<void> {
    const operations = await this.technical.operations.toArray();
    for (const operation of operations) {
      if (['validating', 'building-candidate', 'verifying', 'prepared'].includes(operation.state)) {
        await this.recordOperation({
          ...operation,
          state: 'interrupted',
          detail: 'Operazione interrotta prima dell’attivazione; generazione attiva originale protetta.'
        });
      } else if (operation.state === 'switching' || operation.state === 'verifying-active') {
        const active = await this.getGenerationByRole(operation.ambiente, 'active');
        const candidateActivated = active?.generationId === operation.candidateGenerationId;
        if (candidateActivated) {
          try {
            await this.snapshot(operation.ambiente);
            await this.recordOperation({
              ...operation,
              state: 'completed',
              detail: 'Interruzione recuperata: nuova generazione attiva verificata al riavvio.'
            });
          } catch {
            await this.recordOperation({
              ...operation,
              state: 'failed',
              detail: 'Interruzione durante il cambio: verifica della nuova generazione non riuscita.'
            });
          }
        } else {
          await this.recordOperation({
            ...operation,
            state: 'interrupted',
            detail: 'Interruzione durante il cambio: generazione originale ancora attiva.'
          });
        }
      }
    }
  }

  async close(): Promise<void> {
    for (const db of this.openDatabases.values()) db.close();
    this.openDatabases.clear();
    this.technical.close();
    this.initialized = false;
  }
}

export const learningRepository = new LearningRepository();
