import type { Ambiente } from '../core/environment';

export const SCHEMA_VERSION = 1;

export type Capacita =
  | 'comprendere'
  | 'ricordare'
  | 'spiegare'
  | 'collegare'
  | 'individuare-errori'
  | 'applicare';

export const capacitaLabels: Record<Capacita, string> = {
  comprendere: 'Comprendere',
  ricordare: 'Ricordare senza suggerimenti',
  spiegare: 'Spiegare con parole proprie',
  collegare: 'Collegare',
  'individuare-errori': 'Individuare errori',
  applicare: 'Applicare a situazioni nuove'
};

export type OrigineFonte =
  | 'riferimento-ufficiale'
  | 'fonte-generale'
  | 'nota-personale'
  | 'elaborazione-ai'
  | 'deduzione';

export type StatoVerifica = 'da-verificare' | 'verificata' | 'quarantena' | 'non-applicabile';
export type StatoContenuto = 'bozza' | 'confermato';
export type Incertezza = 'bassa' | 'media' | 'alta' | 'non-valutabile';
export type EsitoProva = 'non-ancora' | 'parziale' | 'solida' | 'da-valutare';
export type OrigineValutazione =
  | 'automatica-regole'
  | 'autovalutazione'
  | 'proposta-ai'
  | 'confermata-utente';
export type StatoRevisione = 'non-revisionata' | 'revisionata' | 'confermata' | 'corretta';
export type RatingMemoria = 'again' | 'hard' | 'good' | 'easy';

export interface EntityBase {
  id: string;
  ambiente: Ambiente;
  createdAt: string;
  updatedAt: string;
  revision: number;
}

export interface Source extends EntityBase {
  titolo: string;
  riferimento: string;
  url: string;
  origine: OrigineFonte;
  provenienza: string;
  statoVerifica: StatoVerifica;
  notaPersonale: string;
  consultataIl: string;
  attachmentHash?: string;
  stato: StatoContenuto;
  analisi: {
    ideaPrincipale: string;
    puntiChiave: string;
    domandeAperte: string;
    incertezze: string;
  };
}

export interface Concept extends EntityBase {
  sourceId: string;
  titolo: string;
  spiegazione: string;
  stato: StatoContenuto;
  analisi: {
    definizione: string;
    esempi: string;
    controesempi: string;
    collegamentiTesto: string;
  };
}

export interface Relation extends EntityBase {
  fromType: 'fonte' | 'concetto' | 'domanda' | 'espressione';
  fromId: string;
  toType: 'fonte' | 'concetto' | 'domanda' | 'espressione';
  toId: string;
  tipo: string;
  nota: string;
  verificata: boolean;
}

export interface Question extends EntityBase {
  conceptId: string;
  sourceId: string;
  testo: string;
  capacita: Capacita;
  criteri: string;
  indizio: string;
  stato: StatoContenuto;
  dueAt: string;
  intervalDays: number;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  lastReviewedAt?: string;
}

export interface Answer extends EntityBase {
  questionId: string;
  testo: string;
  indizioUsato: boolean;
  tipo: 'iniziale' | 'recupero' | 'tutor';
  submittedAt: string;
}

export interface EvidenceRevision {
  at: string;
  autore: string;
  nota: string;
  esitoPrecedente?: EsitoProva;
  esitoNuovo?: EsitoProva;
}

export interface Evidence extends EntityBase {
  questionId: string;
  answerId: string;
  capacita: Capacita;
  criteri: string;
  esito: EsitoProva;
  incertezza: Incertezza;
  origineValutazione: OrigineValutazione;
  autoreValutazione: string;
  statoRevisione: StatoRevisione;
  confermataDa?: string;
  nota: string;
  ratingMemoria: RatingMemoria;
  revisions: EvidenceRevision[];
}

export interface Draft extends EntityBase {
  kind: string;
  entityId: string;
  payload: Record<string, unknown>;
  stato: 'bozza-salvata';
}

export interface Attachment extends EntityBase {
  hash: string;
  nome: string;
  tipo: string;
  dimensione: number;
  dataBase64: string;
  lastVerifiedAt: string;
}

export interface LearningEvent extends EntityBase {
  entityType: string;
  entityId: string;
  azione: string;
  dettaglio: string;
  at: string;
}

export interface StudySession extends EntityBase {
  titolo: string;
  obiettivo: string;
  stato: 'in-corso' | 'completata' | 'interrotta';
  startedAt: string;
  completedAt?: string;
  attivita: string[];
  tutorTranscript: Array<{ ruolo: 'tutor' | 'utente'; testo: string; at: string }>;
  notaFinale: string;
}

export interface Expression extends EntityBase {
  tipo: 'spiegazione' | 'riassunto' | 'commento-breve' | 'testo-strutturato';
  titolo: string;
  corpo: string;
  sourceIds: string[];
  conceptIds: string[];
  criteri: string;
  stato: StatoContenuto;
  versione: number;
}

export interface ExpressionVersion extends EntityBase {
  expressionId: string;
  versione: number;
  titolo: string;
  corpo: string;
  nota: string;
}

export interface AiImport extends EntityBase {
  titolo: string;
  contesto: string;
  risposta: string;
  contestoHash: string;
  stato: 'quarantena' | 'revisionata' | 'rifiutata' | 'convertita';
  notaRevisione: string;
  convertedEntityId?: string;
}

export interface EnvironmentSnapshot {
  ambiente: Ambiente;
  sources: Source[];
  concepts: Concept[];
  relations: Relation[];
  questions: Question[];
  answers: Answer[];
  evidences: Evidence[];
  drafts: Draft[];
  attachments: Attachment[];
  events: LearningEvent[];
  sessions: StudySession[];
  expressions: Expression[];
  expressionVersions: ExpressionVersion[];
  aiImports: AiImport[];
}

export type GenerationRole = 'active' | 'previous' | 'candidate' | 'archived';
export type OperationState =
  | 'prepared'
  | 'validating'
  | 'building-candidate'
  | 'verifying'
  | 'ready'
  | 'switching'
  | 'verifying-active'
  | 'completed'
  | 'failed'
  | 'interrupted';

export interface GenerationRecord {
  id: string;
  ambiente: Ambiente;
  generationId: string;
  role: GenerationRole;
  state: string;
  createdAt: string;
  activatedAt?: string;
  sourceChecksum?: string;
  counts?: Record<string, number>;
}

export interface OperationRecord {
  id: string;
  ambiente: Ambiente;
  type: 'restore' | 'rollback' | 'export' | 'import';
  state: OperationState;
  startedAt: string;
  updatedAt: string;
  candidateGenerationId?: string;
  previousGenerationId?: string;
  detail: string;
  report?: Record<string, unknown>;
}
