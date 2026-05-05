// ==UserScript==
// @name         YouTube Transcript → Clipboard
// @namespace    youtube-transcript-clipboard
// @match        https://www.youtube.com/*
// @grant        GM_setClipboard
// @run-at       document-end
// @version      1.0.0
// ==/UserScript==

/* global GM_setClipboard */

(() => {
  'use strict';

  const SEL = {
    expandDescription: 'ytd-text-inline-expander #expand',
    transcriptButton: 'ytd-video-description-transcript-section-renderer button',
    title: 'ytd-watch-metadata h1 yt-formatted-string',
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

  function waitFor(selector, timeoutMs) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(selector);
      if (existing) {
        resolve(existing);
        return;
      }

      let timer;
      const observer = new MutationObserver(() => {
        const el = document.querySelector(selector);
        if (el) {
          observer.disconnect();
          clearTimeout(timer);
          resolve(el);
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });

      timer = setTimeout(() => {
        observer.disconnect();
        reject(new Error(`waitFor timeout: ${selector}`));
      }, timeoutMs);
    });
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

  function findSegments() {
    for (const sel of SEL.segments) {
      const nodes = document.querySelectorAll(sel);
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
        await Promise.any(SEL.segments.map(s => waitFor(s, TIMEOUT_SEGMENTS_MS)));
      }
      catch {
        showToast('Impossibile leggere la trascrizione', true);
        return;
      }

      segments = findSegments();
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
