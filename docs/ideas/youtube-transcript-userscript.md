# YouTube Transcript → Clipboard (Userscript) — SHIPPED

**Stato:** Implementato come `youtube-transcript.user.js` nella root del repo. Validato su entrambe le implementazioni del pannello trascrizione di YouTube (vedi sotto). v1.1.0 (2026-10-01): fix del testo duplicato in clipboard (vedi "Storia delle decisioni").

## Problem Statement
Come ridurre a un click l'estrazione di una trascrizione YouTube pulita pronta da incollare in Claude.

## Recommended Direction
Userscript Tampermonkey che inietta un **floating button** (`position: fixed` su `document.body`) sulle pagine `/watch` di YouTube. Click → apre il pannello "Mostra trascrizione" di YouTube, ne legge i nodi DOM, pulisce il testo, e lo copia in clipboard.

Costo reale: ~2h (in linea con stima). Zero packaging, zero manifest, zero permessi browser.

## Storia delle decisioni

L'approccio originale era: leggere `ytInitialPlayerResponse.captions.captionTracks[].baseUrl` e fare `fetch(baseUrl + '&fmt=json3')`. **Validazione empirica (2026-05-03) ha smontato questa premessa**: il fetch raw del `baseUrl` ritorna `200 OK` con `Content-Length: 0` (silent reject del server) sia in formato `json3` che XML default. Ipotesi più probabile: l'endpoint `timedtext` non è più la via che il client web di YouTube usa per le track ASR — il client moderno popola il pannello "Mostra trascrizione" via `POST /youtubei/v1/get_transcript`.

Replicare quella POST è teoricamente possibile (`INNERTUBE_API_KEY` e `INNERTUBE_CONTEXT` con `visitorData` sono accessibili da `ytcfg.data_`), ma il `params` field — un base64 protobuf che identifica `(videoId, lingua, ASR/manuale)` — **non è pre-calcolato in `ytInitialPlayerResponse`** sui video testati, e costruirlo a mano richiede un encoder protobuf. Sproporzionato per il budget di 2h di uno userscript personale.

**Decisione finale: DOM scraping del pannello "Mostra trascrizione".** Il pannello è popolato da YouTube stessa con la chiamata autenticata corretta, quindi noi non dobbiamo replicarla: lasciamo che la pagina la faccia, e leggiamo il risultato dal DOM.

### Bug del testo duplicato (2026-10-01)

**Sintomo:** la clipboard conteneva la trascrizione due volte, una dietro l'altra.

**Diagnosi (empirica, in console):**
- Con la trascrizione aperta a mano, senza usare lo script, `ytd-transcript-segment-renderer` restituiva 1012 nodi invece di ~506: lo script non c'entra, il doppio è nel DOM.
- Il selettore del nuovo layout (`transcript-segment-view-model span[role="text"]`) restituiva 0 nodi: in quel momento era in uso solo il selettore legacy.
- I 1012 nodi stavano tutti nello stesso pannello (`engagement-panel-searchable-transcript`), ma in **due `#segments-container` distinti** dentro `ytd-transcript-segment-list-renderer`, 506 segmenti ciascuno.
- Dei due contenitori, uno era visibile (`offsetParent !== null`) e uno nascosto.

**Ipotesi scartate lungo la strada:** doppio pannello (descrizione + engagement panel); click dello script su pannello già aperto; userscript installato due volte. Nessuna delle tre reggeva con i dati.

**Fix:** leggere i segmenti solo dal `#segments-container` visibile (vedi decisione #12). Il click dello script resta invariato.

## Decisioni di design (finali, post-implementazione)

| # | Tema | Decisione finale |
|---|---|---|
| 1 | Strategia di estrazione | DOM scraping del pannello "Mostra trascrizione" |
| 2 | Attivazione del pannello | Click programmatico sul bottone "Mostra trascrizione". Auto-espansione della descrizione (`ytd-text-inline-expander #expand`) se il bottone non è ancora nel DOM |
| 3 | Bottone "Mostra trascrizione" | `ytd-video-description-transcript-section-renderer button` (custom element semantico, locale-indipendente, stabile) |
| 4 | Attesa del pannello popolato | `waitUntil(getter, timeout)`: `MutationObserver` con timeout 3s che rivaluta `findSegments()` a ogni mutazione, cioè attende un segmento **nel contenitore visibile**, non in un punto qualsiasi del documento. Sostituisce il vecchio `Promise.any` su `waitFor(selettore)`, che poteva risolvere sul contenitore nascosto o su uno visibile ancora vuoto. `waitFor(selettore)` resta come wrapper sottile per i bottoni |
| 5 | Estrazione segmenti — **multi-selector** | Due implementazioni del pannello convivono in YouTube nel 2026 (rolling A/B). Lo userscript prova entrambe in cascata, **dentro il contenitore visibile** (vedi #12): <br>• **Nuovo:** `transcript-segment-view-model span[role="text"]` <br>• **Legacy:** `ytd-transcript-segment-renderer .segment-text` |
| 6 | Paragrafazione | **Blocco unico**, niente split |
| 7 | Filtri sul testo | Strip `/\[[^\]]*\]/g` (rimuove `[Music]`, `[Applause]`, ecc.). `>>` mantenuti per gli speaker label |
| 8 | Iniezione bottone | **Floating** `position: fixed` su `document.body`, `top: 80px, right: 20px`. Disaccoppiato dal DOM YouTube |
| 9 | SPA navigation | `@match https://www.youtube.com/*` + listener `yt-navigate-finish`. Bottone visibile solo su `/watch`, rimosso altrove |
| 10 | Source of truth | `youtube-transcript.user.js` plain JS nella root del repo. ESLint passing. No build pipeline |
| 11 | Permessi | `@grant GM_setClipboard` solo. `unsafeWindow` rimosso dopo la decisione DOM-scraping (non più necessario) |
| 12 | Scelta del contenitore dei segmenti | `findSegmentsRoot()` restituisce il primo `#segments-container` **visibile** (`offsetParent !== null`). Se nel DOM non esiste nessun `#segments-container` (layout sconosciuto) ricade su `document`, come prima del fix. Se esistono contenitori ma nessuno è visibile (pannello appena aperto, senza layout) ritorna `null` e `findSegments()` restituisce `[]`: **niente fallback su `document`**, perché tornerebbe il doppio testo. `waitUntil` riprova finché il pannello non ha layout o scade il timeout |

## File implementato
`/Users/alessandrocurcu/Desktop/aprile-26/throw.1/youtube-transcript.user.js`

## MVP Scope
**In:**
- Floating button su `document.body`, visibile solo su `/watch*` via toggle in `yt-navigate-finish`
- Auto-espansione descrizione se bottone "Mostra trascrizione" non ancora nel DOM
- Click programmatico per aprire il pannello
- Lettura dei segmenti via DOM dal contenitore visibile, con fallback multi-selettore
- Cleaning: blocco unico, strip `[*]`, mantieni `>>`, collapse spazi
- Copy via `GM_setClipboard`
- Toast di conferma con count caratteri + toast d'errore granulari

**Out:**
- Selezione lingua trascrizione
- Prompt template
- Storage / cronologia
- Hotkey da tastiera
- Settings UI
- Paragrafazione / split a tempo

## Not Doing (and Why)
- **Chrome extension vera** — overhead 3x (manifest, build, ricaricamento) per zero valore aggiunto rispetto allo userscript per uso personale
- **TypeScript + build pipeline** — per ~200 righe DOM-heavy in single-file plain JS, TS è overhead puro
- **Iniezione del *nostro* bottone integrata nel container Like/Share** — il container YouTube è il più volatile del sito; floating su `body` è zero-manutenzione
- **Replicare `POST /youtubei/v1/get_transcript`** — il `params` protobuf non è pre-calcolato in `ytInitialPlayerResponse`, costruirlo a mano richiede un encoder dedicato
- **Fetch raw di `captionTracks[].baseUrl`** — empiricamente non funziona più (200 + body vuoto). L'endpoint `timedtext` legacy non accetta più richieste autonome per le track ASR
- **Prompt template incluso nella copia** — scelta esplicita
- **Selezione lingua** — premature; sei tu l'utente
- **Gestione bulk / playlist** — non risolve un problema reale del workflow attuale
- **Paragrafazione a tempo** — Claude non perde nulla con blocco unico
- **`document.querySelector('#segments-container')` sul primo contenitore** — oggi il primo è anche quello visibile, ma l'ordine nel DOM non è garantito e può cambiare con gli A/B test. Si filtra per visibilità, non per posizione
- **Fallback su `document` quando nessun contenitore è visibile** — riporterebbe il doppio testo. Meglio `[]` e lasciare che `waitUntil` riprovi o che il toast d'errore segnali il problema
- **Dedupe a posteriori (confronto delle due metà del testo)** — funziona, ma maschera i cambi di struttura di YouTube invece di segnalarli, e si rompe se la lista compare tre volte o con un segmento di differenza. Ripiego se il filtro per visibilità smette di bastare: deduplicare per timestamp (`.segment-timestamp`), tenendo il primo nodo per ciascuno

## Manutenzione attesa
- I due selettori segmenti (nuovo + legacy) cambieranno nel tempo. Quando un terzo "naming" comparirà, aggiungilo all'array `SEL.segments`. Costo previsto: 5-10 min ogni 6-12 mesi.
- `SEL.segmentsContainer` (`#segments-container`) è la seconda costante da tenere d'occhio. Se cambia e nessun contenitore matcha più, lo script ricade su `document` e il testo torna doppio: è il sintomo da riconoscere (diagnosi in console nel README).
- Il bottone `ytd-video-description-transcript-section-renderer` è un custom element semantico, dovrebbe essere più stabile dei selettori di classe.
- Se YouTube rimuove completamente il pannello "Mostra trascrizione" lato UI, l'approccio muore. A quel punto: rivalutare `youtubei/v1/get_transcript` con encoder protobuf, oppure ritirata su `yt-dlp` da shell.
