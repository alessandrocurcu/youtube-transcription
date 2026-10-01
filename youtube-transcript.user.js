// ==UserScript==
// @name         YouTube Transcript → Clipboard
// @namespace    youtube-transcript-clipboard
// @match        https://www.youtube.com/*
// @grant        GM_setClipboard
// @run-at       document-end
// @version      1.1.0
// ==/UserScript==

/* global GM_setClipboard */

(() => {
  'use strict';

  const SEL = {
    expandDescription: 'ytd-text-inline-expander #expand',
    transcriptButton: 'ytd-video-description-transcript-section-renderer button',
    title: 'ytd-watch-metadata h1 yt-formatted-string',
    // FIX: YouTube monta DUE `#segments-container` nello stesso pannello
    // (`engagement-panel-searchable-transcript`): uno visibile e uno nascosto,
    // entrambi con la lista completa dei segmenti. Un `querySelectorAll` a livello
    // di `document` li pesca tutti e due e il testo risulta duplicato.
    segmentsContainer: '#segments-container',
    // Two YouTube transcript panel implementations in the wild (rolling A/B).
    // Try new naming first, fallback to legacy Polymer.
    segments: [
      'transcript-segment-view-model span[role="text"]',
      'ytd-transcript-segment-renderer .segment-text',
    ],
  };

  const TIMEOUT_SEGMENTS_MS = 3000;
  const TIMEOUT_TRANSCRIPT_BTN_MS = 2000;
  const BUTTON_ID = 'yt-transcript-copy-button';
  const TOAST_ID = 'yt-transcript-toast';

  // Attende che `getter()` restituisca un valore truthy, rivalutandolo a ogni
  // mutazione del DOM. Generalizza il vecchio `waitFor(selector)`: serve perché
  // dopo il click sul bottone dobbiamo aspettare i segmenti *del contenitore
  // visibile*, non un qualsiasi nodo che matcha il selettore nel documento.
  function waitUntil(getter, timeoutMs, label) {
    return new Promise((resolve, reject) => {
      const existing = getter();
      if (existing) {
        resolve(existing);
        return;
      }

      let timer;
      const observer = new MutationObserver(() => {
        const result = getter();
        if (result) {
          observer.disconnect();
          clearTimeout(timer);
          resolve(result);
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });

      timer = setTimeout(() => {
        observer.disconnect();
        reject(new Error(`waitUntil timeout: ${label}`));
      }, timeoutMs);
    });
  }

  function waitFor(selector, timeoutMs) {
    return waitUntil(() => document.querySelector(selector), timeoutMs, selector);
  }

  function showToast(message, isError = false) {
    document.querySelector(`#${TOAST_ID}`)?.remove();

    const toast = document.createElement('div');
    toast.id = TOAST_ID;
    toast.textContent = message;
    Object.assign(toast.style, {
      position: 'fixed',
      bottom: '24px',
      right: '24px',
      padding: '12px 16px',
      background: isError ? '#c62828' : '#2e7d32',
      color: '#fff',
      fontFamily: 'Roboto, system-ui, sans-serif',
      fontSize: '14px',
      borderRadius: '4px',
      zIndex: '99999',
      boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
    });
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2500);
  }

  function cleanText(raw) {
    return raw
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // FIX: restituisce il nodo radice in cui cercare i segmenti.
  // - Nessun `#segments-container` nel DOM: layout diverso da quello noto,
  //   si ricade su `document` (comportamento originale).
  // - Contenitori presenti: si sceglie quello VISIBILE, non "il primo", perché
  //   l'ordine nel DOM può cambiare con gli A/B test di YouTube.
  //   `offsetParent === null` indica un elemento nascosto (display: none o
  //   antenato nascosto). Caveat: è null anche per `position: fixed`, ma
  //   `#segments-container` è un div statico dentro la lista, quindi qui va bene.
  // - Contenitori presenti ma nessuno visibile (pannello appena aperto, senza
  //   layout): si ritorna null e NON si ricade su `document`, altrimenti
  //   tornerebbe il doppio testo. Il chiamante tratta null come "non pronto".
  function findSegmentsRoot() {
    const containers = [...document.querySelectorAll(SEL.segmentsContainer)];
    if (containers.length === 0)
      return document;
    return containers.find(c => c.offsetParent !== null) ?? null;
  }

  function findSegments() {
    const root = findSegmentsRoot();
    if (!root)
      return [];

    for (const sel of SEL.segments) {
      const nodes = root.querySelectorAll(sel);
      if (nodes.length > 0)
        return nodes;
    }
    return [];
  }

  async function copyTranscript() {
    let segments = findSegments();

    if (segments.length === 0) {
      let transcriptBtn = document.querySelector(SEL.transcriptButton);

      if (!transcriptBtn) {
        const expandBtn = document.querySelector(SEL.expandDescription);
        if (!expandBtn) {
          showToast('Trascrizione non disponibile per questo video', true);
          return;
        }
        expandBtn.click();
        try {
          transcriptBtn = await waitFor(SEL.transcriptButton, TIMEOUT_TRANSCRIPT_BTN_MS);
        }
        catch {
          showToast('Trascrizione non disponibile per questo video', true);
          return;
        }
      }

      transcriptBtn.click();

      try {
        // FIX: prima si aspettava un segmento qualsiasi nel documento
        // (`Promise.any(waitFor(...))`), che poteva risolvere quando il contenitore
        // visibile era ancora vuoto. Ora si attende che `findSegments()`, cioè
        // la ricerca limitata al contenitore visibile, trovi almeno un segmento.
        segments = await waitUntil(
          () => {
            const found = findSegments();
            return found.length > 0 ? found : null;
          },
          TIMEOUT_SEGMENTS_MS,
          'segments',
        );
      }
      catch {
        showToast('Impossibile leggere la trascrizione', true);
        return;
      }
    }

    const raw = [...segments].map(s => s.textContent).join(' ');
    const text = cleanText(raw);

    if (!text) {
      showToast('Trascrizione vuota dopo il cleaning', true);
      return;
    }

    const titleEl = document.querySelector(SEL.title);
    const title = titleEl?.textContent.trim();
    const finalText = title ? `# ${title}\n\n${text}` : text;

    GM_setClipboard(finalText);
    showToast(`Trascrizione copiata (${finalText.length} caratteri)`);
  }

  function injectButton() {
    if (document.querySelector(`#${BUTTON_ID}`))
      return;

    const button = document.createElement('button');
    button.id = BUTTON_ID;
    button.type = 'button';
    button.textContent = 'Copia trascrizione';
    Object.assign(button.style, {
      position: 'fixed',
      top: '80px',
      right: '20px',
      padding: '10px 16px',
      background: '#1976d2',
      color: '#fff',
      border: 'none',
      borderRadius: '20px',
      fontFamily: 'Roboto, system-ui, sans-serif',
      fontSize: '13px',
      fontWeight: '500',
      cursor: 'pointer',
      zIndex: '9999',
      boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
    });
    button.addEventListener('click', copyTranscript);
    document.body.appendChild(button);
  }

  function onNavigate() {
    const isWatchPage = location.pathname === '/watch';
    if (isWatchPage) {
      injectButton();
    }
    else {
      document.querySelector(`#${BUTTON_ID}`)?.remove();
    }
  }

  onNavigate();
  window.addEventListener('yt-navigate-finish', onNavigate);
})();
