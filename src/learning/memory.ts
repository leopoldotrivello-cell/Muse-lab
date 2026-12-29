import type { EsitoProva, Question, RatingMemoria } from './types';

/**
 * Pianificazione trasparente ispirata ai principi FSRS (stabilità, difficoltà,
 * recuperabilità), ma non è l’implementazione ufficiale FSRS e non usa pesi
 * ottimizzati su dati personali. Gli intervalli restano ispezionabili e
 * correggibili dall’utente.
 */
export interface MemoryState {
  stability: number;
  difficulty: number;
  intervalDays: number;
  reps: number;
  lapses: number;
  dueAt: string;
  lastReviewedAt: string;
  retrievability: number;
}

export function ratingFromOutcome(esito: EsitoProva, hintUsed: boolean): RatingMemoria {
  if (esito === 'non-ancora') return 'again';
  if (esito === 'parziale' || hintUsed) return 'hard';
  if (esito === 'solida') return 'good';
  return 'hard';
}

export function retrievability(elapsedDays: number, stability: number): number {
  if (stability <= 0) return 0;
  return Math.pow(1 + elapsedDays / (9 * stability), -1);
}

export function scheduleMemory(
  question: Pick<Question, 'stability' | 'difficulty' | 'reps' | 'lapses' | 'lastReviewedAt'>,
  rating: RatingMemoria,
  now = new Date()
): MemoryState {
  const elapsedDays = question.lastReviewedAt
    ? Math.max(0, (now.getTime() - Date.parse(question.lastReviewedAt)) / 86_400_000)
    : 0;
  const currentRetrievability = retrievability(elapsedDays, question.stability || 1);
  let difficulty = question.difficulty || 5;
  let stability = question.stability || 1;
  let lapses = question.lapses || 0;

  if (rating === 'again') {
    difficulty = Math.min(10, difficulty + 1.2);
    stability = Math.max(0.5, stability * 0.35);
    lapses += 1;
  } else if (rating === 'hard') {
    difficulty = Math.min(10, difficulty + 0.35);
    stability = Math.max(1, stability * (question.reps ? 1.25 : 1.6));
  } else if (rating === 'good') {
    difficulty = Math.max(1, difficulty - 0.15);
    stability = Math.max(2, stability * (question.reps ? 2.1 : 3));
  } else {
    difficulty = Math.max(1, difficulty - 0.5);
    stability = Math.max(4, stability * (question.reps ? 3.2 : 5));
  }

  const desiredRetention = 0.9;
  const intervalDays = Math.max(
    rating === 'again' ? 1 : 1,
    Math.min(365, Math.round(9 * stability * (1 / desiredRetention - 1)))
  );
  const due = new Date(now.getTime() + intervalDays * 86_400_000);
  return {
    stability: Number(stability.toFixed(3)),
    difficulty: Number(difficulty.toFixed(3)),
    intervalDays,
    reps: (question.reps || 0) + 1,
    lapses,
    dueAt: due.toISOString(),
    lastReviewedAt: now.toISOString(),
    retrievability: Number(currentRetrievability.toFixed(3))
  };
}

export function dueQuestions(questions: Question[], now = new Date()): Question[] {
  return questions
    .filter((question) => Date.parse(question.dueAt) <= now.getTime())
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

export function forecastLoad(questions: Question[], days = 14, now = new Date()): Array<{ date: string; count: number; overdue: number }> {
  const result = [];
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  for (let offset = 0; offset < days; offset += 1) {
    const date = new Date(start.getTime() + offset * 86_400_000);
    const next = new Date(date.getTime() + 86_400_000);
    const count = questions.filter((question) => {
      const due = Date.parse(question.dueAt);
      return due >= date.getTime() && due < next.getTime();
    }).length;
    const overdue = offset === 0
      ? questions.filter((question) => Date.parse(question.dueAt) < start.getTime()).length
      : 0;
    const localDate = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0')
    ].join('-');
    result.push({ date: localDate, count: count + overdue, overdue });
  }
  return result;
}
