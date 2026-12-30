# MUSE LAB — Learning Engine

Piattaforma personale local-first per iPad: Svelte 5, TypeScript, Vite, Dexie/IndexedDB, PWA offline con Workbox e GitHub Pages.

## Ambienti

- **Generale**: studio e conoscenze generali, più Calcolatore percentuale e Convertitore Markdown.
- **Biblico**: database completamente separato; come prove sono ammesse soltanto fonti JW.ORG/WOL, con provenienza, verifica e quarantena distinte.

Ogni operazione dichiara l’ambiente. Ricerca, statistiche, raccomandazioni, import ed export lavorano soltanto sull’ambiente attivo.

## Nove moduli

1. **Source Manager** — fonti, riferimento preciso, URL, origine, provenienza, verifica, nota personale e allegato deduplicato tramite SHA-256.
2. **Analysis Engine** — analisi guidata di fonte e concetto: idea principale, punti chiave, domande, incertezze, esempi e limiti.
3. **Knowledge Mapper** — grafo locale e collegamenti modificabili tra fonti, concetti, domande ed espressioni.
4. **Socratic Tutor** — domande progressive locali con indizi, sessioni e trascrizione.
5. **Memory Engine** — recuperi programmati con stabilità, difficoltà e recuperabilità trasparenti, ispirati ai principi FSRS ma senza presentarsi come implementazione ufficiale FSRS.
6. **Expression Lab** — spiegazioni, riassunti, commenti brevi e testi strutturati con versioni e confronto.
7. **Learning Analytics** — indicatori calcolati dai dati reali locali, senza punteggio unico di padronanza.
8. **Adaptive Learning** — raccomandazioni spiegabili e sessione intelligente da 15 minuti.
9. **Knowledge Export** — backup completo separato per ambiente, Markdown, CSV, pacchetto Obsidian, pacchetti CSV per Notion e ponte AI manuale.

## Dati e sicurezza

- Database tecnico comune solo per registro generazioni e operazioni.
- Database Dexie separati per ambiente e generazione.
- Ripristino con validazione completa, checksum SHA-256, simulazione, database candidato verificato, conferma di attivazione e ritorno alla generazione precedente.
- Allegati deduplicati tramite hash; nessuna pulizia automatica.
- Bozze autosalvate e recuperabili; aggiornamenti PWA rimandabili e bloccati durante attività non protette o operazioni in corso.
- Storage Health con persistenza, stima spazio, età backup e gestione errori reali di quota.
- Valutazioni con origine e autore separati da revisione/conferma. Una proposta AI confermata resta di origine AI.
- Ponte AI esclusivamente manuale: nessuna chiave API e nessun invio automatico; risposte importate in quarantena.
- Nessun backend, sincronizzazione automatica, integrazione diretta Notion/Obsidian o database vettoriale.

Nessun dato personale nel repository. I dati restano sul dispositivo o nei file esportati dall’utente.

La **Guida all’uso** integrata, disponibile anche offline dal pulsante in alto, spiega percorso iniziale, ambienti, nove moduli, backup, ponte AI, aggiornamenti, routine consigliata e risoluzione dei problemi.

Il pulsante **Riempi campi con esempio** compila i moduli con una dimostrazione chiaramente etichettata, senza salvare nuovi dati; **Svuota esempio e ripristina campi** rimuove l’esempio e ripristina il contenuto precedente.
