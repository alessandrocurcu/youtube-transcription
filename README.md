# YouTube Transcript → Clipboard

Script che fa comparire un bottone sulle pagine YouTube che, se cliccato, estrae la trascrizione del video e la copia in clipboard pronta da incollare in un LLM. Non è un'estensione di Chrome: usa Tampermonkey, un semplice strumento che permette di eseguire script JS.

## Prima di procedere: Userscript e Tampermonkey, in due righe

- Lo script, per essere precisi, è uno **userscript**:  un singolo file JavaScript che gira automaticamente su pagine specifiche del browser.
- **Tampermonkey** è l'estensione del browser che fa da runtime per gli userscripts: li installa e li abilita per dominio.

## Cosa fa lo script

1. Inietta un floating button "Copia trascrizione" in alto a destra su ogni pagina `/watch` di YouTube.
2. Click → apre programmaticamente il pannello "Mostra trascrizione" (espande la descrizione se necessario).
3. Legge i segmenti dal DOM (solo dal contenitore visibile, vedi [Manutenzione](#manutenzione)), li concatena in blocco unico, rimuove i tag `[Music]`/`[Applause]`/ecc., collassa gli spazi.
4. Estrae il titolo del video e lo antepone come header markdown (`# Titolo`), per dare contesto all'LLM senza copia-incolla aggiuntivi.
5. Copia il risultato in clipboard. Toast di conferma con count caratteri.

## Installazione

1. Installa [Tampermonkey](https://www.tampermonkey.net/) sul browser.
2. Apri Tampermonkey → "Crea nuovo script".
3. Cancella il template default e incolla l'intero contenuto di `youtube-transcript.user.js`.
4. Salva (`Cmd+S` / `Ctrl+S`).
5. Apri o ricarica un video YouTube. Il button blu compare in alto a destra.

## Manutenzione

I selettori del pannello trascrizione cambiano ogni 6-12 mesi. YouTube tiene in piedi due implementazioni in parallelo (rolling A/B), già entrambe gestite nello userscript via array di selettori.

### Sintomo: il button non funziona più

1. Apri un video con trascrizione, apri il pannello manualmente.
2. Inspect su un singolo segmento di testo.
3. Identifica il nuovo custom element / class.
4. Aggiungi un selettore alla costante `SEL.segments` in cima al file. Non rimuovere quelli vecchi (potrebbero servire per video su altri rollout).

### Sintomo: testo duplicato nella clipboard

YouTube monta due `#segments-container` nello stesso pannello (`engagement-panel-searchable-transcript`): uno visibile e uno nascosto, ciascuno con la lista completa dei segmenti. Un `querySelectorAll` a livello di `document` li pesca entrambi e il testo esce due volte, uno dietro l'altro.

Lo script legge solo il contenitore visibile (`offsetParent !== null`) tramite `findSegmentsRoot()`. Se il testo torna doppio, il selettore `SEL.segmentsContainer` non matcha più e lo script è ricaduto su `document`. Verifica in console, con la trascrizione aperta:

```js
document.querySelectorAll('#segments-container').forEach((c, i) =>
  console.log(i, c.offsetParent !== null, c.children.length));
```

Se non escono due righe (una `true`, una `false`), o l'id è cambiato, aggiorna `SEL.segmentsContainer`.

## Sviluppo locale

```bash
pnpm install
pnpm lint:fix
```

Lo userscript è plain JS (no TypeScript, no build pipeline). Il repo include il setup ESLint (`@antfu/eslint-config`) usato per garantire stile consistente.

## Riferimenti

- **Codice:** [`youtube-transcript.user.js`](./youtube-transcript.user.js)
- **Decisioni di design e perché funziona così:** [`docs/ideas/youtube-transcript-userscript.md`](./docs/ideas/youtube-transcript-userscript.md)
