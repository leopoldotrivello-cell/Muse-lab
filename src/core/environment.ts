export type Ambiente = 'generale' | 'biblico';

export const ambienti: ReadonlyArray<{
  id: Ambiente;
  nome: string;
  descrizione: string;
}> = [
  {
    id: 'generale',
    nome: 'Generale',
    descrizione: 'Studio, strumenti e conoscenze generali.'
  },
  {
    id: 'biblico',
    nome: 'Biblico',
    descrizione: 'Ambiente separato, con sole fonti JW.ORG e WOL.'
  }
];

export function isAmbiente(value: unknown): value is Ambiente {
  return value === 'generale' || value === 'biblico';
}

export function nomeAmbiente(ambiente: Ambiente): string {
  return ambiente === 'biblico' ? 'Biblico' : 'Generale';
}
