import {
  capacitaLabels,
  type Capacita,
  type EnvironmentSnapshot,
  type Evidence
} from './types';
import { dueQuestions } from './memory';

export interface CapacitySummary {
  capacita: Capacita;
  label: string;
  total: number;
  byOrigin: Record<string, number>;
  confirmed: number;
  aiUnconfirmed: number;
  solidConfirmed: number;
  latest?: Evidence;
  level: 'nessuna prova' | 'prove iniziali' | 'in consolidamento' | 'solida con prove confermate';
  explanation: string;
}

export function summarizeMastery(snapshot: EnvironmentSnapshot): CapacitySummary[] {
  return (Object.keys(capacitaLabels) as Capacita[]).map((capacita) => {
    const evidences = snapshot.evidences
      .filter((evidence) => evidence.capacita === capacita)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const byOrigin: Record<string, number> = {};
    for (const evidence of evidences) {
      byOrigin[evidence.origineValutazione] = (byOrigin[evidence.origineValutazione] ?? 0) + 1;
    }
    const confirmed = evidences.filter(
      (evidence) => evidence.statoRevisione === 'confermata' || evidence.statoRevisione === 'corretta'
    ).length;
    const aiUnconfirmed = evidences.filter(
      (evidence) =>
        evidence.origineValutazione === 'proposta-ai' &&
        evidence.statoRevisione !== 'confermata' &&
        evidence.statoRevisione !== 'corretta'
    ).length;
    const solidConfirmed = evidences.filter(
      (evidence) =>
        evidence.esito === 'solida' &&
        (evidence.statoRevisione === 'confermata' || evidence.statoRevisione === 'corretta') &&
        evidence.incertezza !== 'alta' &&
        evidence.incertezza !== 'non-valutabile'
    ).length;
    const level =
      evidences.length === 0
        ? 'nessuna prova'
        : solidConfirmed >= 2
          ? 'solida con prove confermate'
          : confirmed >= 1 || evidences.length >= 3
            ? 'in consolidamento'
            : 'prove iniziali';
    return {
      capacita,
      label: capacitaLabels[capacita],
      total: evidences.length,
      byOrigin,
      confirmed,
      aiUnconfirmed,
      solidConfirmed,
      latest: evidences[0],
      level,
      explanation:
        evidences.length === 0
          ? 'Nessuna prova registrata: nessuna conclusione sulla padronanza.'
          : `${evidences.length} prove, ${confirmed} confermate/corretta, ${aiUnconfirmed} proposte AI non confermate. Le proposte AI non confermate non rendono solida la capacità.`
    };
  });
}

export interface Recommendation {
  id: string;
  title: string;
  reason: string;
  minutes: number;
  action: 'recupero' | 'domanda' | 'fonte' | 'espressione' | 'qualita' | 'tutor';
  entityId?: string;
}

export function adaptiveRecommendations(
  snapshot: EnvironmentSnapshot,
  now = new Date()
): Recommendation[] {
  const recommendations: Recommendation[] = [];
  const due = dueQuestions(snapshot.questions, now);
  if (due.length) {
    recommendations.push({
      id: 'recuperi-scaduti',
      title: `Recupera ${Math.min(due.length, 5)} domande in scadenza`,
      reason: `${due.length} recuperi sono dovuti; iniziare dai più vecchi riduce l’arretrato.`,
      minutes: Math.min(10, Math.max(3, due.length * 2)),
      action: 'recupero',
      entityId: due[0].id
    });
  }

  const mastery = summarizeMastery(snapshot);
  const weakest = [...mastery].sort((a, b) => a.solidConfirmed - b.solidConfirmed || a.total - b.total)[0];
  if (weakest) {
    recommendations.push({
      id: `capacita-${weakest.capacita}`,
      title: `Allena: ${weakest.label}`,
      reason: weakest.explanation,
      minutes: 5,
      action: 'domanda'
    });
  }

  const unverified = snapshot.sources.filter(
    (source) => source.statoVerifica === 'da-verificare' || source.statoVerifica === 'quarantena'
  );
  if (unverified.length) {
    recommendations.push({
      id: 'fonti-da-verificare',
      title: `Revisiona ${unverified.length} fonti non verificate`,
      reason: 'Le fonti in quarantena o da verificare non devono sostenere conclusioni definitive.',
      minutes: 4,
      action: 'qualita',
      entityId: unverified[0].id
    });
  }

  const aiPending = snapshot.aiImports.filter((item) => item.stato === 'quarantena');
  if (aiPending.length) {
    recommendations.push({
      id: 'ai-quarantena',
      title: `Revisiona ${aiPending.length} risposte AI in quarantena`,
      reason: 'Il contenuto AI resta provvisorio finché non lo confronti con fonti e criteri.',
      minutes: 4,
      action: 'qualita',
      entityId: aiPending[0].id
    });
  }

  if (!snapshot.expressions.length && snapshot.concepts.length) {
    recommendations.push({
      id: 'prima-espressione',
      title: 'Scrivi una spiegazione breve con parole tue',
      reason: 'Esprimere un concetto rende visibili lacune che il solo riconoscimento non mostra.',
      minutes: 5,
      action: 'espressione',
      entityId: snapshot.concepts[0].id
    });
  }

  if (!snapshot.sources.length) {
    recommendations.unshift({
      id: 'prima-fonte',
      title: 'Inserisci la prima fonte con riferimento preciso',
      reason: 'Senza fonte e provenienza non è possibile costruire prove verificabili.',
      minutes: 5,
      action: 'fonte'
    });
  }

  return recommendations.slice(0, 6);
}

export function intelligentSession(snapshot: EnvironmentSnapshot, now = new Date()): {
  title: string;
  totalMinutes: number;
  activities: Recommendation[];
  explanation: string;
} {
  const candidates = adaptiveRecommendations(snapshot, now);
  const activities: Recommendation[] = [];
  let total = 0;
  for (const candidate of candidates) {
    const minutes = Math.min(candidate.minutes, 15 - total);
    if (minutes <= 0) break;
    activities.push({ ...candidate, minutes });
    total += minutes;
    if (total >= 15) break;
  }
  if (total < 15) {
    activities.push({
      id: 'chiusura-session',
      title: 'Chiusura: nota che cosa è cambiato nella tua comprensione',
      reason: 'Una breve autovalutazione rende confrontabile la prossima sessione.',
      minutes: 15 - total,
      action: 'tutor'
    });
    total = 15;
  }
  return {
    title: 'Sessione intelligente da 15 minuti',
    totalMinutes: total,
    activities,
    explanation:
      'Ordine basato su scadenze, capacità con meno prove solide confermate, fonti da verificare e contenuti AI in quarantena. Nessun punteggio unico di padronanza.'
  };
}

export function learningAnalytics(snapshot: EnvironmentSnapshot, now = new Date()) {
  const last30 = new Date(now.getTime() - 30 * 86_400_000);
  const recentEvidence = snapshot.evidences.filter((item) => Date.parse(item.createdAt) >= last30.getTime());
  const byOutcome = Object.fromEntries(
    ['non-ancora', 'parziale', 'solida', 'da-valutare'].map((outcome) => [
      outcome,
      snapshot.evidences.filter((item) => item.esito === outcome).length
    ])
  );
  return {
    sources: snapshot.sources.length,
    verifiedSources: snapshot.sources.filter((item) => item.statoVerifica === 'verificata').length,
    concepts: snapshot.concepts.length,
    questions: snapshot.questions.length,
    answers: snapshot.answers.length,
    evidences: snapshot.evidences.length,
    recentEvidence: recentEvidence.length,
    due: dueQuestions(snapshot.questions, now).length,
    expressions: snapshot.expressions.length,
    sessionsCompleted: snapshot.sessions.filter((item) => item.stato === 'completata').length,
    aiQuarantine: snapshot.aiImports.filter((item) => item.stato === 'quarantena').length,
    byOutcome,
    mastery: summarizeMastery(snapshot)
  };
}
