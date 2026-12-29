import type { Ambiente } from '../core/environment';
import { base64ToBytes, canonicalStringify, nowIso, sha256Hex } from './crypto';
import { snapshotCounts, type LearningRepository } from './database';
import { isOfficialBiblicalUrl, validateSourcePolicy } from './policy';
import {
  SCHEMA_VERSION,
  capacitaLabels,
  type EnvironmentSnapshot,
  type OperationRecord
} from './types';

export interface EnvironmentBackupPackage {
  app: 'MUSE LAB';
  kind: 'backup-ambiente';
  versione: 1;
  schemaVersion: number;
  ambiente: Ambiente;
  esportatoIl: string;
  manifest: {
    counts: Record<string, number>;
    attachmentHashes: string[];
  };
  data: EnvironmentSnapshot;
  checksum: string;
}

export interface ValidationReport {
  valid: boolean;
  errors: string[];
  warnings: string[];
  counts: Record<string, number>;
  ambiente?: Ambiente;
  checksumValid: boolean;
}

const tables = [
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

async function checksumForPackage(
  pkg: Omit<EnvironmentBackupPackage, 'checksum'>
): Promise<string> {
  return sha256Hex(canonicalStringify(pkg));
}

export async function createEnvironmentBackup(
  repository: LearningRepository,
  ambiente: Ambiente
): Promise<EnvironmentBackupPackage> {
  const data = await repository.snapshot(ambiente);
  const withoutChecksum: Omit<EnvironmentBackupPackage, 'checksum'> = {
    app: 'MUSE LAB',
    kind: 'backup-ambiente',
    versione: 1,
    schemaVersion: SCHEMA_VERSION,
    ambiente,
    esportatoIl: nowIso(),
    manifest: {
      counts: snapshotCounts(data),
      attachmentHashes: data.attachments.map((attachment) => attachment.hash).sort()
    },
    data
  };
  const pkg = { ...withoutChecksum, checksum: await checksumForPackage(withoutChecksum) };
  await repository.setSetting(`lastBackup:${ambiente}`, pkg.esportatoIl);
  await repository.recordOperation({
    id: `operazione-${crypto.randomUUID()}`,
    ambiente,
    type: 'export',
    state: 'completed',
    startedAt: pkg.esportatoIl,
    updatedAt: nowIso(),
    detail: 'Backup completo ambiente esportato.',
    report: { counts: pkg.manifest.counts, checksum: pkg.checksum }
  });
  return pkg;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function validDate(value: unknown): boolean {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value));
}

export async function validateEnvironmentBackup(
  value: unknown,
  expectedAmbiente?: Ambiente
): Promise<{ report: ValidationReport; pkg?: EnvironmentBackupPackage }> {
  const errors: string[] = [];
  const warnings: string[] = [];
  let checksumValid = false;

  if (!isRecord(value)) {
    return { report: { valid: false, errors: ['Il file non contiene un oggetto JSON valido.'], warnings, counts: {}, checksumValid } };
  }
  const pkg = value as unknown as EnvironmentBackupPackage;
  if (pkg.app !== 'MUSE LAB' || pkg.kind !== 'backup-ambiente' || pkg.versione !== 1) {
    errors.push('Il file non è un backup ambiente MUSE LAB versione 1.');
  }
  if (pkg.schemaVersion !== SCHEMA_VERSION) {
    errors.push(`Versione schema non compatibile: ${String(pkg.schemaVersion)}.`);
  }
  if (pkg.ambiente !== 'generale' && pkg.ambiente !== 'biblico') {
    errors.push('Ambiente del backup mancante o non valido.');
  } else if (expectedAmbiente && pkg.ambiente !== expectedAmbiente) {
    errors.push(`Backup dell’ambiente ${pkg.ambiente} rifiutato nell’ambiente ${expectedAmbiente}.`);
  }
  if (!validDate(pkg.esportatoIl)) errors.push('Data di esportazione non valida.');
  if (!isRecord(pkg.data) || !isRecord(pkg.manifest)) {
    errors.push('Manifest o dati del backup mancanti.');
    return { report: { valid: false, errors, warnings, counts: {}, ambiente: pkg.ambiente, checksumValid } };
  }
  if (pkg.data.ambiente !== pkg.ambiente) errors.push('Ambiente dichiarato e ambiente dei dati non coincidono.');

  const { checksum, ...withoutChecksum } = pkg;
  if (typeof checksum !== 'string' || !/^[a-f0-9]{64}$/.test(checksum)) {
    errors.push('Checksum SHA-256 mancante o non valido.');
  } else {
    checksumValid = (await checksumForPackage(withoutChecksum)) === checksum;
    if (!checksumValid) errors.push('Checksum non corrispondente: il pacchetto è stato modificato o è danneggiato.');
  }

  const ids = new Map<string, Set<string>>();
  for (const table of tables) {
    const rows = pkg.data[table];
    if (!Array.isArray(rows)) {
      errors.push(`Tabella ${table} mancante o non valida.`);
      ids.set(table, new Set());
      continue;
    }
    const tableIds = new Set<string>();
    for (const row of rows as unknown as Array<Record<string, unknown>>) {
      if (!isRecord(row) || typeof row.id !== 'string' || !row.id) {
        errors.push(`Elemento senza ID valido in ${table}.`);
        continue;
      }
      if (tableIds.has(row.id)) errors.push(`ID duplicato ${row.id} in ${table}.`);
      tableIds.add(row.id);
      if (row.ambiente !== pkg.ambiente) {
        errors.push(`Elemento ${row.id} in ${table} appartiene a un altro ambiente.`);
      }
      if (!validDate(row.createdAt) || !validDate(row.updatedAt)) {
        errors.push(`Date non valide per ${row.id} in ${table}.`);
      }
    }
    ids.set(table, tableIds);
    const declared = pkg.manifest.counts?.[table];
    if (declared !== rows.length) errors.push(`Conteggio manifest non corrispondente per ${table}.`);
  }

  const has = (table: (typeof tables)[number], id: unknown) =>
    typeof id === 'string' && ids.get(table)?.has(id);

  for (const source of pkg.data.sources ?? []) {
    if (!source.titolo?.trim()) errors.push(`Fonte ${source.id} senza titolo.`);
    if (!isRecord(source.analisi)) errors.push(`Fonte ${source.id} senza analisi strutturata valida.`);
    errors.push(...validateSourcePolicy(pkg.ambiente, source).map((error) => `${source.titolo}: ${error}`));
    if (source.attachmentHash && !has('attachments', source.attachmentHash)) {
      errors.push(`Fonte ${source.titolo} riferisce un allegato mancante.`);
    }
    if (pkg.ambiente === 'biblico' && source.statoVerifica === 'verificata' && !isOfficialBiblicalUrl(source.url)) {
      errors.push(`Fonte biblica ${source.titolo} marcata verificata senza URL ufficiale.`);
    }
  }
  for (const concept of pkg.data.concepts ?? []) {
    if (!has('sources', concept.sourceId)) errors.push(`Concetto ${concept.titolo} senza fonte valida.`);
    if (!isRecord(concept.analisi)) errors.push(`Concetto ${concept.id} senza analisi strutturata valida.`);
  }
  for (const question of pkg.data.questions ?? []) {
    if (!has('concepts', question.conceptId)) errors.push(`Domanda ${question.id} senza concetto valido.`);
    if (!has('sources', question.sourceId)) errors.push(`Domanda ${question.id} senza fonte valida.`);
    if (!(question.capacita in capacitaLabels)) errors.push(`Domanda ${question.id} con capacità non valida.`);
    if (!validDate(question.dueAt)) errors.push(`Domanda ${question.id} con scadenza non valida.`);
  }
  for (const answer of pkg.data.answers ?? []) {
    if (!has('questions', answer.questionId)) errors.push(`Risposta ${answer.id} senza domanda valida.`);
  }
  const answerById = new Map((pkg.data.answers ?? []).map((answer) => [answer.id, answer]));
  for (const evidence of pkg.data.evidences ?? []) {
    if (!has('questions', evidence.questionId)) errors.push(`Prova ${evidence.id} senza domanda valida.`);
    const answer = answerById.get(evidence.answerId);
    if (!answer || answer.questionId !== evidence.questionId) {
      errors.push(`Prova ${evidence.id} con risposta non corrispondente.`);
    }
    if (!evidence.origineValutazione || !evidence.autoreValutazione || !evidence.statoRevisione) {
      errors.push(`Prova ${evidence.id} senza origine, autore o stato di revisione.`);
    }
    if (!Array.isArray(evidence.revisions)) errors.push(`Prova ${evidence.id} senza cronologia revisioni valida.`);
  }
  for (const relation of pkg.data.relations ?? []) {
    const tableFor = (type: string) =>
      type === 'fonte' ? 'sources' : type === 'concetto' ? 'concepts' : type === 'domanda' ? 'questions' : 'expressions';
    if (!has(tableFor(relation.fromType) as (typeof tables)[number], relation.fromId)) {
      errors.push(`Relazione ${relation.id} con origine mancante.`);
    }
    if (!has(tableFor(relation.toType) as (typeof tables)[number], relation.toId)) {
      errors.push(`Relazione ${relation.id} con destinazione mancante.`);
    }
  }
  for (const expression of pkg.data.expressions ?? []) {
    if (!Array.isArray(expression.sourceIds) || !Array.isArray(expression.conceptIds)) {
      errors.push(`Espressione ${expression.id} con collegamenti non validi.`);
    }
    for (const sourceId of expression.sourceIds ?? []) {
      if (!has('sources', sourceId)) errors.push(`Espressione ${expression.titolo} con fonte mancante.`);
    }
    for (const conceptId of expression.conceptIds ?? []) {
      if (!has('concepts', conceptId)) errors.push(`Espressione ${expression.titolo} con concetto mancante.`);
    }
  }
  for (const version of pkg.data.expressionVersions ?? []) {
    if (!has('expressions', version.expressionId)) errors.push(`Versione ${version.id} senza espressione valida.`);
  }

  for (const attachment of pkg.data.attachments ?? []) {
    if (attachment.id !== attachment.hash || !/^[a-f0-9]{64}$/.test(attachment.hash)) {
      errors.push(`Allegato ${attachment.nome} con hash non valido.`);
      continue;
    }
    try {
      const bytes = base64ToBytes(attachment.dataBase64);
      if (bytes.byteLength !== attachment.dimensione) {
        errors.push(`Allegato ${attachment.nome} con dimensione non corrispondente.`);
      }
      if ((await sha256Hex(bytes)) !== attachment.hash) {
        errors.push(`Allegato ${attachment.nome} con contenuto non corrispondente all’hash.`);
      }
    } catch {
      errors.push(`Allegato ${attachment.nome} non decodificabile.`);
    }
  }
  const manifestHashes = [...(pkg.manifest.attachmentHashes ?? [])].sort();
  const actualHashes = (pkg.data.attachments ?? []).map((item) => item.hash).sort();
  if (JSON.stringify(manifestHashes) !== JSON.stringify(actualHashes)) {
    errors.push('Elenco hash allegati nel manifest non corrispondente.');
  }
  if ((pkg.data.drafts ?? []).length) {
    warnings.push('Il backup contiene bozze salvate: saranno ripristinate come bozze, non come contenuti definitivi.');
  }

  const report: ValidationReport = {
    valid: errors.length === 0,
    errors,
    warnings,
    counts: isRecord(pkg.data) ? snapshotCounts(pkg.data) : {},
    ambiente: pkg.ambiente,
    checksumValid
  };
  return { report, pkg: report.valid ? pkg : undefined };
}

export async function prepareRestore(
  repository: LearningRepository,
  ambiente: Ambiente,
  value: unknown
): Promise<{ report: ValidationReport; operation?: OperationRecord }> {
  const { report, pkg } = await validateEnvironmentBackup(value, ambiente);
  if (!report.valid || !pkg) return { report };
  const { operation } = await repository.createCandidate(ambiente, pkg.data, pkg.checksum);
  return { report, operation };
}

function csvCell(value: unknown): string {
  const text = String(value ?? '');
  return /[",\n;]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(rows: Array<Record<string, unknown>>): string {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  return [headers.join(','), ...rows.map((row) => headers.map((header) => csvCell(row[header])).join(','))].join('\n');
}

export function parseCsv(text: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (quoted && char === '"' && next === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (!quoted && char === ',') {
      row.push(cell);
      cell = '';
    } else if (!quoted && (char === '\n' || char === '\r')) {
      if (char === '\r' && next === '\n') index += 1;
      row.push(cell);
      if (row.some((item) => item.trim())) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  row.push(cell);
  if (row.some((item) => item.trim())) rows.push(row);
  if (!rows.length) return [];
  const headers = rows[0].map((header) => header.trim());
  return rows.slice(1).map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, values[index] ?? '']))
  );
}

export function snapshotToMarkdown(snapshot: EnvironmentSnapshot): string {
  const lines = [
    `# MUSE LAB — Ambiente ${snapshot.ambiente}`,
    '',
    '> Esportazione di consultazione. Non sostituisce il backup JSON completo con checksum e allegati.',
    '',
    '## Fonti'
  ];
  for (const source of snapshot.sources) {
    lines.push(
      '',
      `### ${source.titolo}`,
      `- Riferimento: ${source.riferimento || '—'}`,
      `- URL: ${source.url || '—'}`,
      `- Origine: ${source.origine}`,
      `- Verifica: ${source.statoVerifica}`,
      `- Provenienza: ${source.provenienza || '—'}`,
      `- Nota personale: ${source.notaPersonale || '—'}`,
      `- Idea principale: ${source.analisi.ideaPrincipale || '—'}`
    );
  }
  lines.push('', '## Concetti');
  for (const concept of snapshot.concepts) {
    lines.push('', `### ${concept.titolo}`, concept.spiegazione || '—', `- Stato: ${concept.stato}`);
  }
  lines.push('', '## Domande e prove');
  for (const question of snapshot.questions) {
    lines.push(
      '',
      `### ${question.testo}`,
      `- Capacità: ${capacitaLabels[question.capacita]}`,
      `- Criteri: ${question.criteri || '—'}`,
      `- Scadenza recupero: ${question.dueAt}`
    );
    for (const evidence of snapshot.evidences.filter((item) => item.questionId === question.id)) {
      lines.push(
        `- Prova: ${evidence.esito}; origine ${evidence.origineValutazione}; autore ${evidence.autoreValutazione}; revisione ${evidence.statoRevisione}; incertezza ${evidence.incertezza}`
      );
    }
  }
  lines.push('', '## Espressioni');
  for (const expression of snapshot.expressions) {
    lines.push('', `### ${expression.titolo}`, expression.corpo, `- Versione: ${expression.versione}; stato: ${expression.stato}`);
  }
  return lines.join('\n');
}

export function snapshotToObsidianMarkdown(snapshot: EnvironmentSnapshot): string {
  const notes: string[] = [];
  for (const source of snapshot.sources) {
    notes.push(
      [
        '---',
        `muse_lab_id: ${source.id}`,
        `muse_lab_ambiente: ${snapshot.ambiente}`,
        'muse_lab_tipo: fonte',
        `verifica: ${source.statoVerifica}`,
        '---',
        `# ${source.titolo}`,
        '',
        `- Riferimento: ${source.riferimento}`,
        `- URL: ${source.url}`,
        `- Origine: ${source.origine}`,
        '',
        source.analisi.ideaPrincipale,
        '',
        `Nota personale: ${source.notaPersonale}`
      ].join('\n')
    );
  }
  for (const concept of snapshot.concepts) {
    notes.push(
      [
        '---',
        `muse_lab_id: ${concept.id}`,
        `muse_lab_ambiente: ${snapshot.ambiente}`,
        'muse_lab_tipo: concetto',
        `fonte_id: ${concept.sourceId}`,
        '---',
        `# ${concept.titolo}`,
        '',
        concept.spiegazione
      ].join('\n')
    );
  }
  for (const expression of snapshot.expressions) {
    notes.push(
      [
        '---',
        `muse_lab_id: ${expression.id}`,
        `muse_lab_ambiente: ${snapshot.ambiente}`,
        'muse_lab_tipo: espressione',
        `tipo: ${expression.tipo}`,
        '---',
        `# ${expression.titolo}`,
        '',
        expression.corpo
      ].join('\n')
    );
  }
  return notes.join('\n\n---\n\n');
}

export function questionsCsv(snapshot: EnvironmentSnapshot): string {
  return toCsv(
    snapshot.questions.map((question) => ({
      id: question.id,
      ambiente: question.ambiente,
      domanda: question.testo,
      capacita: capacitaLabels[question.capacita],
      criteri: question.criteri,
      scadenza: question.dueAt,
      intervallo_giorni: question.intervalDays,
      ripetizioni: question.reps,
      errori: question.lapses
    }))
  );
}

export function evidencesCsv(snapshot: EnvironmentSnapshot): string {
  return toCsv(
    snapshot.evidences.map((evidence) => ({
      id: evidence.id,
      ambiente: evidence.ambiente,
      domanda_id: evidence.questionId,
      risposta_id: evidence.answerId,
      capacita: capacitaLabels[evidence.capacita],
      esito: evidence.esito,
      incertezza: evidence.incertezza,
      origine_valutazione: evidence.origineValutazione,
      autore_valutazione: evidence.autoreValutazione,
      stato_revisione: evidence.statoRevisione,
      criteri: evidence.criteri,
      nota: evidence.nota
    }))
  );
}

export function sourcesCsv(snapshot: EnvironmentSnapshot): string {
  return toCsv(
    snapshot.sources.map((source) => ({
      id: source.id,
      ambiente: source.ambiente,
      titolo: source.titolo,
      riferimento: source.riferimento,
      url: source.url,
      origine: source.origine,
      verifica: source.statoVerifica,
      provenienza: source.provenienza,
      nota_personale: source.notaPersonale
    }))
  );
}
