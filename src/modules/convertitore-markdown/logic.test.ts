import { describe, expect, it } from 'vitest';
import { testoInMarkdown } from './logic';

describe('convertitore Markdown', () => {
  it('riconosce titolo, paragrafo ed elenco predefiniti', () => {
    const testo = 'Titolo di prova\n\nQuesto è un paragrafo.\n\n- Primo punto\n- Secondo punto';

    expect(testoInMarkdown(testo)).toBe(
      '## Titolo di prova\n\nQuesto è un paragrafo.\n\n- Primo punto\n- Secondo punto'
    );
  });
});
