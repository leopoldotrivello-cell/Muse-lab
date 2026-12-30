<script lang="ts">
  import type { Ambiente } from '../core/environment';
  import { nomeAmbiente } from '../core/environment';

  let { ambiente, onClose }: { ambiente: Ambiente; onClose: () => void } = $props();
  let ricerca = $state('');

  const sezioni = [
    {
      id: 'inizio',
      titolo: '1. Inizia da qui: il percorso in 10 minuti',
      parole: 'inizio primo uso fonte concetto domanda risposta prova recupero',
      punti: [
        'Per vedere subito un esempio completo, premi Riempi campi con esempio: fonte, concetto, domanda, risposta, valutazione, espressione, relazione, tutor e ponte AI vengono compilati senza salvare nuovi dati. Svuota esempio e ripristina campi rimuove la dimostrazione e ripristina il contenuto precedente.',
        'Scegli l’ambiente: Generale per studio e strumenti generali, Biblico per materiale proveniente soltanto da JW.ORG e WOL.',
        'Apri Source Manager · Analysis e salva una fonte con titolo, riferimento preciso e collegamento.',
        'Crea un concetto collegato alla fonte e spiegalo con parole tue.',
        'Crea una domanda sul concetto, scegliendo la capacità da allenare e i criteri di una risposta solida.',
        'Rispondi senza guardare subito la fonte. La bozza viene salvata automaticamente; premi Invia risposta solo quando hai finito.',
        'Registra la prova: esito, incertezza, origine della valutazione e conferma. MUSE LAB pianificherà il recupero successivo.',
        'Quando il recupero è dovuto, apri Memory Engine e rispondi di nuovo prima di consultare la fonte.'
      ]
    },
    {
      id: 'ambienti',
      titolo: '2. Ambienti Generale e Biblico',
      parole: 'ambiente generale biblico separazione contaminazione jw wol',
      punti: [
        'I due ambienti hanno dati, ricerca, statistiche, backup ed export separati.',
        'Un contenuto salvato in Generale non compare in Biblico, e viceversa.',
        'In Biblico possono essere usate come prove soltanto fonti JW.ORG e WOL. Una fonte esterna viene messa in quarantena e non può essere marcata come verificata.',
        'Il dominio corretto non dimostra da solo che una citazione sia esatta: controlla sempre riferimento preciso e contenuto che sostiene l’affermazione.',
        'Calcolatore percentuale e Testo in Markdown sono strumenti dell’ambiente Generale.'
      ]
    },
    {
      id: 'fonti',
      titolo: '3. Source Manager e Analysis Engine',
      parole: 'fonte riferimento provenienza verifica nota allegato analisi idea principale',
      punti: [
        'Titolo: dai alla fonte un nome riconoscibile.',
        'Riferimento preciso: indica opera, capitolo, pagina, paragrafo o sezione. Evita riferimenti vaghi.',
        'URL: incolla il collegamento diretto quando disponibile.',
        'Origine e provenienza: distingui riferimento ufficiale, fonte generale, nota personale, elaborazione AI e deduzione.',
        'Stato di verifica: usa Da verificare finché non hai controllato personalmente; usa Verificata solo dopo il controllo.',
        'Nota personale: scrivi qui le tue osservazioni, separate dal contenuto della fonte.',
        'Analysis Engine: registra idea principale, punti chiave, domande aperte e incertezze. Non trasformare una deduzione in un fatto della fonte.',
        'Allegato: puoi collegare un file; viene identificato tramite hash e deduplicato. Non viene eliminato automaticamente.'
      ]
    },
    {
      id: 'concetti-domande',
      titolo: '4. Concetti, domande, risposte e prove',
      parole: 'concetto domanda risposta prova capacità criteri indizio valutazione incertezza',
      punti: [
        'Concetto: una sola idea chiara per scheda, collegata alla fonte e spiegata con parole tue.',
        'Domanda: deve richiedere un’operazione precisa, non soltanto riconoscere una frase già vista.',
        'Sei capacità: comprendere, ricordare senza suggerimenti, spiegare con parole proprie, collegare, individuare errori e applicare a una situazione nuova.',
        'Criteri: scrivi prima gli elementi che una risposta solida deve contenere. Servono a valutare senza improvvisare.',
        'Indizio: usalo solo se necessario; MUSE LAB registra che è stato usato.',
        'Bozza salvata non significa risposta inviata. Invia risposta è l’azione che rende definitiva quella risposta.',
        'Origine valutazione: automatica a regole, autovalutazione, proposta AI o confermata dall’utente. Origine e autore restano separati da revisione e conferma.',
        'Una proposta AI confermata da te resta una valutazione di origine AI revisionata e confermata: non diventa automaticamente una prova oggettiva.',
        'Incertezza: indica bassa, media, alta o non valutabile. È meglio dichiararla che fingere precisione.'
      ]
    },
    {
      id: 'mappa-tutor',
      titolo: '5. Knowledge Mapper e Socratic Tutor',
      parole: 'mappa grafo collegamenti relazioni tutor socratico sessione indizi',
      punti: [
        'Knowledge Mapper mostra fonti, concetti, domande ed espressioni come nodi.',
        'Crea collegamenti con un tipo chiaro, per esempio “sostiene”, “contraddice”, “esempio di” o “collegato a”.',
        'Marca un collegamento come verificato solo se hai controllato la relazione nelle fonti.',
        'Socratic Tutor guida una sessione in passaggi progressivi: osserva, definisci, collega, metti alla prova e applica.',
        'Rispondi con parole tue prima di chiedere l’indizio. La trascrizione della sessione resta salvata.',
        'La sessione intelligente da 15 minuti usa recuperi dovuti, capacità deboli e raccomandazioni spiegabili.'
      ]
    },
    {
      id: 'memoria',
      titolo: '6. Memory Engine e recuperi',
      parole: 'memoria recupero ripasso scadenza intervallo stabilità difficoltà ritardo',
      punti: [
        'Memory Engine mostra le domande dovute e la previsione del carico nei giorni successivi.',
        'Recupera ora: rispondi prima senza consultare la fonte, poi registra esito e valutazione.',
        'Rimanda 1 giorno: usa il rinvio quando non puoi fare un recupero serio; non usarlo per nascondere sistematicamente le difficoltà.',
        'Stabilità, difficoltà e recuperabilità rendono trasparente la pianificazione. Il modello è ispirato ai principi FSRS, ma non è l’implementazione ufficiale FSRS.',
        'Una risposta debole accorcia l’intervallo; una risposta solida e senza indizi lo allunga gradualmente.',
        'La padronanza non è un unico punteggio: viene mostrata per capacità, prove, origine, conferma e incertezza.'
      ]
    },
    {
      id: 'espressione',
      titolo: '7. Expression Lab',
      parole: 'espressione spiegazione riassunto commento testo versioni revisione criteri',
      punti: [
        'Usa Expression Lab per trasformare ciò che hai compreso in una spiegazione, un riassunto, un commento breve o un testo strutturato.',
        'Collega fonti e concetti, così puoi controllare da dove proviene ogni affermazione.',
        'Scrivi criteri semplici: chiarezza, ordine, precisione, naturalezza e fedeltà alle fonti.',
        'Ogni salvataggio crea una versione. Confronta le versioni per vedere se il testo è davvero migliorato.',
        'Bozza e confermato sono stati diversi: conferma solo la versione che hai revisionato.'
      ]
    },
    {
      id: 'adattivita',
      titolo: '8. Learning Analytics, Adaptive Learning e qualità',
      parole: 'analytics statistiche adattivo raccomandazioni qualità duplicati errori sessione 15 minuti',
      punti: [
        'Learning Analytics usa soltanto i dati reali salvati nell’ambiente attivo.',
        'Controlla quali capacità hanno poche prove, prove vecchie o valutazioni molto incerte.',
        'Adaptive Learning propone il prossimo passo e spiega perché: recupero dovuto, capacità debole, fonte da verificare o concetto senza domanda.',
        'La sessione intelligente da 15 minuti combina attività diverse invece di ripetere sempre lo stesso esercizio.',
        'Il controllo qualità segnala duplicati probabili, riferimenti mancanti, fonti non verificate, criteri mancanti, relazioni da verificare e contenuti vecchi.',
        'Nessuna segnalazione elimina o fonde automaticamente i tuoi contenuti: la correzione resta una tua decisione.'
      ]
    },
    {
      id: 'backup',
      titolo: '9. Backup, ripristino ed export',
      parole: 'backup ripristino export import json markdown csv obsidian notion generazione candidata rollback',
      punti: [
        'Knowledge Export contiene il backup completo dell’ambiente attivo. Generale e Biblico vanno esportati separatamente.',
        'Esporta un backup completo dopo sessioni importanti e prima di importazioni o ripristini.',
        'Il backup JSON contiene manifest, conteggi, schema, checksum, relazioni, provenienza, cronologia e allegati.',
        'Ripristino: seleziona il file, leggi il rapporto di validazione e simulazione, poi conferma l’attivazione della candidata solo se i dati corrispondono.',
        'I dati attivi restano protetti finché la candidata non è verificata e attivata.',
        'Torna alla generazione precedente permette il rollback; se hai creato modifiche dopo il ripristino, esportale prima per non perderle.',
        'Markdown e CSV servono per consultazione, Obsidian e Notion; non sostituiscono il backup completo JSON.',
        'Pacchetto Obsidian: scarica il Markdown e importalo nel tuo vault. Pacchetti Notion: importa i CSV nelle tabelle che hai preparato.',
        'Il Backup preferenze nella home Generale salva solo tema, ambiente e ultimo modulo: non contiene i dati di apprendimento.'
      ]
    },
    {
      id: 'ai',
      titolo: '10. Ponte AI manuale e quarantena',
      parole: 'ai intelligenza artificiale contesto risposta quarantena revisione concetto bozza',
      punti: [
        'Prepara e copia contesto crea un pacchetto con ambiente dichiarato e contenuti selezionati. MUSE LAB non invia nulla automaticamente.',
        'Incolla tu il contesto nel servizio AI che scegli, poi copia la risposta e importala in MUSE LAB.',
        'La risposta importata entra in quarantena: non è conoscenza definitiva e non diventa automaticamente una fonte.',
        'Revisiona, rifiuta oppure converti in concetto bozza. Prima di confermare, controlla le affermazioni nelle fonti originali.',
        'Nell’ambiente Biblico, una risposta AI non sostituisce JW.ORG o WOL e non può trasformare una fonte esterna in prova verificata.',
        'Nessuna chiave API è salvata nel codice pubblico.'
      ]
    },
    {
      id: 'offline',
      titolo: '11. Offline, aggiornamenti e protezione del lavoro',
      parole: 'offline modalità aereo aggiornamento rimanda riavvio bozza storage persistenza spazio',
      punti: [
        'Dopo la prima installazione, le funzioni locali restano disponibili offline. I collegamenti esterni richiedono connessione.',
        'Le bozze vengono autosalvate sul dispositivo. Controlla l’indicazione Bozza salvata prima di chiudere se hai appena scritto.',
        'Quando compare Aggiornamento disponibile, puoi scegliere Rimanda e continuare a lavorare.',
        'Aggiorna ora chiede una conferma separata prima del riavvio. Se una bozza o un’operazione non è ancora protetta, il riavvio viene bloccato.',
        'Storage Health mostra persistenza, spazio stimato, età dell’ultimo backup e generazioni.',
        'Richiedi o ricontrolla persistenza chiede al browser di proteggere meglio i dati locali; l’esito dipende da iPadOS/Safari.',
        'Il backup esportato resta la protezione più importante: conservalo anche fuori dall’iPad.'
      ]
    },
    {
      id: 'routine',
      titolo: '12. Routine consigliata',
      parole: 'routine quotidiana settimanale studio sessione abitudine',
      punti: [
        'Ogni giorno: apri Memory Engine, completa i recuperi dovuti e fai una sessione intelligente da 15 minuti.',
        'Quando studi una fonte nuova: salva fonte e riferimento, crea uno o due concetti, una domanda e una prova.',
        'Una volta a settimana: controlla Analytics, qualità dati e collegamenti non verificati.',
        'Dopo una sessione importante: esporta il backup completo dell’ambiente usato.',
        'Ogni tanto: scrivi una spiegazione in Expression Lab senza guardare le note, poi confrontala con fonti e criteri.',
        'Se hai poco tempo, fai un solo recupero serio: è meglio di molte schede create senza prove.'
      ]
    },
    {
      id: 'problemi',
      titolo: '13. Se qualcosa non funziona',
      parole: 'problemi errore pagina bianca aggiornamento backup spazio file importazione',
      punti: [
        'Non vedi la nuova versione: chiudi completamente MUSE LAB, riaprila dalla Home con connessione e attendi qualche secondo.',
        'Compare Aggiornamento disponibile: puoi rimandarlo; quando sei pronto, conferma il riavvio.',
        'Una bozza non risulta salvata: resta nella pagina, controlla Storage Health e libera spazio se necessario.',
        'Un backup viene rifiutato: leggi il rapporto; ambiente, checksum, relazioni o allegati potrebbero non corrispondere. Non forzare il ripristino.',
        'Una fonte biblica va in quarantena: controlla che il collegamento appartenga a JW.ORG o WOL e che il riferimento sia preciso.',
        'Un file non si importa: verifica formato ed estensione richiesti nella sezione Knowledge Export · Dati.',
        'Se la pagina resta bianca dopo un aggiornamento, chiudi completamente l’app e riaprila una volta con connessione attiva.'
      ]
    }
  ];

  const sezioniVisibili = $derived(
    sezioni.filter((sezione) => {
      const needle = ricerca.trim().toLocaleLowerCase('it');
      if (!needle) return true;
      return `${sezione.titolo} ${sezione.parole} ${sezione.punti.join(' ')}`
        .toLocaleLowerCase('it')
        .includes(needle);
    })
  );
</script>

<section class="guide" aria-label="Guida all’uso di MUSE LAB">
  <div class="guide-header">
    <div>
      <p class="eyebrow">GUIDA ALL’USO</p>
      <h2>Come usare MUSE LAB</h2>
      <p>
        Stai usando l’ambiente <strong>{nomeAmbiente(ambiente)}</strong>. La guida è disponibile
        anche offline e non modifica i tuoi dati.
      </p>
    </div>
    <button class="secondary" onclick={onClose}>Chiudi guida</button>
  </div>

  <label class="guide-search">
    Cerca nelle istruzioni
    <input
      type="search"
      bind:value={ricerca}
      placeholder="Esempio: backup, recupero, fonte, aggiornamento…"
    />
  </label>

  <nav class="guide-index" aria-label="Indice della guida">
    {#each sezioniVisibili as sezione}
      <button
        type="button"
        onclick={() =>
          document
            .getElementById(`guida-${sezione.id}`)
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
      >
        {sezione.titolo}
      </button>
    {/each}
  </nav>

  {#if sezioniVisibili.length === 0}
    <p class="empty">Nessuna istruzione corrisponde alla ricerca.</p>
  {:else}
    {#each sezioniVisibili as sezione, indice}
      <details id={`guida-${sezione.id}`} open={indice === 0 && !ricerca}>
        <summary>{sezione.titolo}</summary>
        <ul>
          {#each sezione.punti as punto}
            <li>{punto}</li>
          {/each}
        </ul>
      </details>
    {/each}
  {/if}
</section>

<style>
  .guide {
    max-width: 1100px;
    margin: 28px auto 0;
    padding: clamp(20px, 4vw, 34px);
    border-radius: 28px;
    background: white;
    color: #111;
    box-shadow: 0 12px 35px #7aa7c722;
    line-height: 1.6;
  }

  :global(main.dark) .guide {
    background: #1a2633;
    color: #f5f7fa;
  }

  .guide-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 20px;
  }

  .guide-header h2 {
    margin: 4px 0 8px;
    font-size: clamp(30px, 5vw, 46px);
    letter-spacing: -0.03em;
  }

  .eyebrow {
    margin: 0;
    color: #d70015;
    font-weight: 700;
    letter-spacing: 0.12em;
  }

  .guide-search {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 24px;
    font-weight: 700;
  }

  .guide-search input {
    min-height: 48px;
    padding: 13px 15px;
    border: 1px solid #d0d7e3;
    border-radius: 14px;
    font: inherit;
    background: white;
    color: #111;
  }

  .guide-index {
    display: flex;
    flex-wrap: wrap;
    gap: 9px;
    margin: 20px 0 8px;
  }

  .guide-index button {
    padding: 9px 12px;
    border-radius: 999px;
    background: #eef5fb;
    color: #174a7c;
    text-decoration: none;
    font-weight: 600;
  }

  :global(main.dark) .guide-index button {
    background: #26384a;
    color: #eaf4ff;
  }

  details {
    border-top: 1px solid #dbe5ef;
    padding: 18px 0;
    scroll-margin-top: 24px;
  }

  :global(main.dark) details {
    border-color: #31465c;
  }

  summary {
    cursor: pointer;
    font-size: 1.12rem;
    font-weight: 750;
    padding: 4px 0;
  }

  ul {
    margin: 14px 0 0;
    padding-left: 1.35rem;
  }

  li + li {
    margin-top: 9px;
  }

  .empty {
    padding: 24px 0 4px;
  }

  @media (max-width: 700px) {
    .guide-header {
      flex-direction: column;
      align-items: stretch;
    }
  }
</style>
