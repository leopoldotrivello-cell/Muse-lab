import type { EnvironmentSnapshot } from './types';

export interface QualityIssue {
  id: string;
  severity: 'alta' | 'media' | 'bassa';
  category: string;
  title: string;
  explanation: string;
  entityType: string;
  entityId: string;
}

function normalized(value: string): string {
  return value.trim().toLocaleLowerCase('it').replace(/\s+/g, ' ');
}

export function analyzeQuality(
  snapshot: EnvironmentSnapshot,
  now = new Date()
): QualityIssue[] {
  const issues: QualityIssue[] = [];
  const add = (issue: Omit<QualityIssue, 'id'>) =>
    issues.push({ ...issue, id: `${issue.category}:${issue.entityId}` });

  const sourceKeys = new Map<string, string>();
  for (const source of snapshot.sources) {
    const key = `${normalized(source.titolo)}|${normalized(source.url)}|${normalized(source.riferimento)}`;
    const duplicate = sourceKeys.get(key);
    if (duplicate) {
      add({
        severity: 'media',
        category: 'duplicato-probabile',
        title: `Possibile duplicato: ${source.titolo}`,
        explanation: `Titolo, URL e riferimento coincidono con la fonte ${duplicate}. Nessuna fusione automatica.`,
        entityType: 'fonte',
        entityId: source.id
      });
    } else {
      sourceKeys.set(key, source.id);
    }
    if (!source.riferimento.trim()) {
      add({
        severity: 'alta',
        category: 'fonte-senza-riferimento',
        title: `Riferimento mancante: ${source.titolo}`,
        explanation: 'Senza riferimento preciso non è possibile verificare che cosa sostiene la fonte.',
        entityType: 'fonte',
        entityId: source.id
      });
    }
    if (!source.url.trim() && source.origine !== 'nota-personale') {
      add({
        severity: 'media',
        category: 'fonte-senza-url',
        title: `URL mancante: ${source.titolo}`,
        explanation: 'La fonte non può essere riaperta rapidamente per il controllo.',
        entityType: 'fonte',
        entityId: source.id
      });
    }
    if (snapshot.ambiente === 'biblico' && source.statoVerifica !== 'verificata') {
      add({
        severity: source.statoVerifica === 'quarantena' ? 'alta' : 'media',
        category: 'fonte-biblica-non-verificata',
        title: `Fonte biblica ${source.statoVerifica}: ${source.titolo}`,
        explanation: 'Non usarla come prova definitiva finché riferimento e contenuto ufficiale non sono stati controllati.',
        entityType: 'fonte',
        entityId: source.id
      });
    }
    const ageDays = (now.getTime() - Date.parse(source.updatedAt)) / 86_400_000;
    if (ageDays > 180) {
      add({
        severity: 'bassa',
        category: 'contenuto-non-aggiornato',
        title: `Da revisionare: ${source.titolo}`,
        explanation: `Ultimo aggiornamento oltre 180 giorni fa (${source.updatedAt.slice(0, 10)}).`,
        entityType: 'fonte',
        entityId: source.id
      });
    }
  }

  const sourceIds = new Set(snapshot.sources.map((source) => source.id));
  for (const concept of snapshot.concepts) {
    if (!sourceIds.has(concept.sourceId)) {
      add({
        severity: 'alta',
        category: 'concetto-senza-fonte',
        title: `Concetto senza fonte valida: ${concept.titolo}`,
        explanation: 'Il collegamento alla fonte è assente o appartiene a un altro ambiente.',
        entityType: 'concetto',
        entityId: concept.id
      });
    }
    if (!concept.spiegazione.trim()) {
      add({
        severity: 'media',
        category: 'concetto-senza-spiegazione',
        title: `Spiegazione mancante: ${concept.titolo}`,
        explanation: 'Aggiungi una spiegazione con parole tue prima di considerarlo compreso.',
        entityType: 'concetto',
        entityId: concept.id
      });
    }
  }

  for (const question of snapshot.questions) {
    if (!question.criteri.trim()) {
      add({
        severity: 'media',
        category: 'domanda-senza-criteri',
        title: `Criteri mancanti: ${question.testo}`,
        explanation: 'Senza criteri la valutazione rischia di essere arbitraria.',
        entityType: 'domanda',
        entityId: question.id
      });
    }
  }

  for (const evidence of snapshot.evidences) {
    if (
      evidence.origineValutazione === 'proposta-ai' &&
      evidence.statoRevisione !== 'confermata' &&
      evidence.statoRevisione !== 'corretta'
    ) {
      add({
        severity: 'media',
        category: 'prova-ai-non-confermata',
        title: 'Valutazione AI da revisionare',
        explanation: 'La proposta AI non è una prova oggettiva e non contribuisce come prova solida confermata.',
        entityType: 'prova',
        entityId: evidence.id
      });
    }
  }

  for (const relation of snapshot.relations) {
    if (!relation.verificata) {
      add({
        severity: 'bassa',
        category: 'relazione-non-verificata',
        title: `Relazione da verificare: ${relation.tipo}`,
        explanation: relation.nota || 'Controlla se il collegamento è sostenuto dalle fonti.',
        entityType: 'relazione',
        entityId: relation.id
      });
    }
  }

  for (const item of snapshot.aiImports) {
    if (item.stato === 'quarantena') {
      add({
        severity: 'alta',
        category: 'ai-quarantena',
        title: `Risposta AI in quarantena: ${item.titolo}`,
        explanation: 'Confrontala con le fonti prima di convertirla in conoscenza.',
        entityType: 'import-ai',
        entityId: item.id
      });
    }
  }

  return issues.sort((a, b) => {
    const rank = { alta: 0, media: 1, bassa: 2 };
    return rank[a.severity] - rank[b.severity] || a.title.localeCompare(b.title, 'it');
  });
}
