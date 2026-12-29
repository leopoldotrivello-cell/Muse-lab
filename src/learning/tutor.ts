import type { Concept, Question, Source } from './types';

export interface TutorStep {
  stage: 'osserva' | 'spiega' | 'collega' | 'verifica' | 'applica';
  prompt: string;
  hint: string;
}

export function socraticSteps(source?: Source, concept?: Concept, question?: Question): TutorStep[] {
  const conceptName = concept?.titolo || 'il concetto scelto';
  const reference = source?.riferimento || 'il riferimento della fonte';
  return [
    {
      stage: 'osserva',
      prompt: `Che cosa dice esattamente ${reference} su ${conceptName}? Distingui il contenuto della fonte dalla tua interpretazione.`,
      hint: 'Cerca soggetto, azione e condizione principale; non aggiungere ancora esempi personali.'
    },
    {
      stage: 'spiega',
      prompt: `Spiega ${conceptName} con parole tue in due o tre frasi.`,
      hint: concept?.spiegazione
        ? 'Confronta la tua risposta con la spiegazione già salvata, senza copiarla.'
        : 'Usa la struttura: significa…, quindi…, per esempio…'
    },
    {
      stage: 'collega',
      prompt: `A quale altro concetto o principio si collega ${conceptName}? Che cosa dimostra il collegamento?`,
      hint: 'Un collegamento utile spiega una relazione, non si limita ad associare due parole.'
    },
    {
      stage: 'verifica',
      prompt: 'Quale affermazione su questo argomento sarebbe sbagliata o troppo ampia? Perché?',
      hint: question?.criteri || 'Controlla limiti, condizioni ed eccezioni presenti nella fonte.'
    },
    {
      stage: 'applica',
      prompt: `In quale situazione nuova useresti ${conceptName}? Che cosa faresti concretamente?`,
      hint: 'Descrivi situazione, decisione e motivo; poi verifica che la fonte sostenga davvero la decisione.'
    }
  ];
}

export function tutorFeedback(answer: string, criteria: string): string {
  const words = answer.trim().split(/\s+/).filter(Boolean).length;
  if (!answer.trim()) return 'Scrivi prima una risposta tua: anche incompleta è utile per capire dove sei bloccato.';
  if (words < 12) return 'La risposta è molto breve. Aggiungi il perché e un elemento concreto della fonte.';
  if (!/[.!?]$/.test(answer.trim())) return 'Chiudi il ragionamento con una conclusione esplicita e controlla i criteri.';
  return criteria
    ? `Ora confronta la risposta con questi criteri: ${criteria}`
    : 'Ora verifica: hai distinto fonte, spiegazione tua e applicazione?';
}
