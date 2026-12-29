# MUSE LAB

Piattaforma web personale modulare per iPad: Svelte 5, TypeScript, Vite, PWA offline con Workbox e GitHub Pages.

## Stato

Fase 1, Passaggio 1 — Base PWA sicura:

- ambienti Generale e Biblico separati nella shell;
- strumenti esistenti conservati nell’ambiente Generale;
- moduli caricati progressivamente;
- aggiornamenti PWA notificati, rimandabili e mai forzati;
- versione e build visibili nell’interfaccia;
- controlli tipi e test eseguiti prima della build.

Moduli attuali: Calcolatore percentuale; Convertitore testo in Markdown.

Aggiungere un modulo: creare una cartella in `src/modules/` e registrarla in `src/core/registry.ts`, dichiarando il suo ambiente.

Nessun dato personale nel repository. Preferenze e backup restano sul dispositivo o nel file scelto dall’utente.
