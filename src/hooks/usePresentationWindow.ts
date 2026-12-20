import { useState, useCallback, useEffect, useRef } from 'react';
import type { AnimationIntensity, AnimationType } from '../animations/types';
import { CANVAS_SCENES, type Scene } from '../animations/scenes';
import type { WelcomeText } from '../config/welcome';

export interface PresentationState {
  type: 'scripture' | 'hymn' | 'liturgy' | 'quick' | null;
  data: unknown;
  theme: unknown;
  /** Shown while `type` is null, in place of the waiting message */
  welcome?: WelcomeText;
}

// Everything rendered into the projection window goes through innerHTML, and
// some of it (pasted clipboard text, URLs) is not ours — escape all of it.
function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string
  );
}

export function usePresentationWindow() {
  const [presentationWindow, setPresentationWindow] = useState<Window | null>(null);
  const [isWindowOpen, setIsWindowOpen] = useState(false);
  const stateRef = useRef<PresentationState>({ type: null, data: null, theme: null });
  const sceneRef = useRef<{ win: Window; key: string; scene: Scene } | null>(null);

  // Start, swap or stop the theme's scene behind the projected text
  const syncScene = useCallback((win: Window, animation: AnimationType | undefined, intensity: AnimationIntensity = 'normal') => {
    const start = animation ? CANVAS_SCENES[animation] : undefined;
    const reduceMotion = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const key = start && !reduceMotion ? `${animation}:${intensity}` : '';
    const current = sceneRef.current;
    if (current?.win === win && current.key === key) return;

    if (current && !current.win.closed) {
      current.scene.stop();
      current.win.document.getElementById('theme-scene')?.remove();
    }
    sceneRef.current = null;
    if (!start || !key) return;

    const canvas = win.document.createElement('canvas');
    canvas.id = 'theme-scene';
    canvas.setAttribute('aria-hidden', 'true');
    // Below the text but above the page background
    canvas.style.cssText = 'position: fixed; inset: 0; z-index: -1; pointer-events: none;';
    win.document.body.prepend(canvas);
    sceneRef.current = { win, key, scene: start(canvas, { intensity }) };
  }, []);

  // Check if window is still open
  useEffect(() => {
    const checkWindow = setInterval(() => {
      if (presentationWindow && presentationWindow.closed) {
        setPresentationWindow(null);
        setIsWindowOpen(false);
      }
    }, 500);

    return () => clearInterval(checkWindow);
  }, [presentationWindow]);

  // Open the presentation window
  const openPresentationWindow = useCallback(() => {
    // If already open, focus it
    if (presentationWindow && !presentationWindow.closed) {
      presentationWindow.focus();
      return presentationWindow;
    }

    // Calculate window size (start at 1280x720 for a good presentation size)
    const width = 1280;
    const height = 720;
    const left = window.screenX + 100;
    const top = window.screenY + 100;

    const newWindow = window.open(
      '',
      'ChurchProjectionPresentation',
      `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,location=no,status=no,resizable=yes`
    );

    if (newWindow) {
      // Set up the presentation window document
      newWindow.document.write(`
        <!DOCTYPE html>
        <html lang="en">
        <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Church Projection - Presentation</title>
          <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500&family=Cormorant+Garamond:ital,wght@0,500;1,400&display=swap">
          <style>
            * {
              margin: 0;
              padding: 0;
              box-sizing: border-box;
            }
            html, body {
              width: 100%;
              height: 100%;
              overflow: hidden;
              font-family: Georgia, Cambria, 'Times New Roman', Times, serif;
            }
            body {
              background: linear-gradient(135deg, var(--bg-start, #0c0a09) 0%, var(--bg-end, #1c1917) 100%);
              color: white;
              display: flex;
              align-items: center;
              justify-content: center;
            }
            #presentation-root {
              width: 100%;
              height: 100%;
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              padding: 2vh 2vw;
              text-align: center;
            }
            #presentation-root.hymn-display {
              padding: 2vh 2vw;
              justify-content: space-between;
            }
            .waiting-message {
              color: rgba(255, 255, 255, 0.5);
              font-size: 1.5rem;
            }
            .waiting-hint {
              color: rgba(255, 255, 255, 0.3);
              font-size: 1rem;
              margin-top: 1rem;
            }
            .reference {
              color: var(--accent, #fbbf24);
              font-size: 1.5rem;
              margin-bottom: 1.5rem;
              opacity: 0.9;
            }
            .content {
              font-size: 3rem;
              line-height: 1.5;
              max-width: 90%;
              text-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);
            }
            .content.scripture {
              font-size: calc(clamp(2.5rem, 5.5vh, 7rem) * var(--display-scale, 1));
            }
            .content.hymn {
              font-size: calc(clamp(3rem, 6vh, 8rem) * var(--display-scale, 1));
              line-height: 1.4;
              max-width: 96%;
              width: 96%;
              display: flex;
              flex-direction: column;
              justify-content: center;
              align-items: center;
              flex: 1;
            }
            .content.hymn .line {
              display: block;
            }
            .content.hymn.parallel {
              position: relative;
              display: grid;
              grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
              column-gap: 5vw;
              row-gap: 0.1em;
              align-content: center;
              align-items: center;
              font-size: calc(clamp(1.6rem, 3.6vh, 5rem) * var(--display-scale, 1));
              line-height: 1.3;
            }
            .content.hymn.parallel::before {
              content: '';
              position: absolute;
              top: 0;
              bottom: 0;
              left: 50%;
              width: 1px;
              background: var(--accent, #fbbf24);
              opacity: 0.25;
            }
            .parallel-title {
              align-self: end;
              margin-bottom: 2vh;
              color: var(--accent, #fbbf24);
              font-size: calc(clamp(0.9rem, 1.9vh, 1.8rem) * var(--display-scale, 1));
              letter-spacing: 0.14em;
              text-transform: uppercase;
              opacity: 0.85;
            }
            .content.liturgy {
              font-size: calc(clamp(2.5rem, 5vh, 6rem) * var(--display-scale, 1));
              max-width: 96%;
              width: 96%;
            }
            .hymn-title {
              color: var(--accent, #fbbf24);
              font-size: calc(clamp(1.8rem, 3vh, 3rem) * var(--display-scale, 1));
              margin: 0;
              padding-top: 1vh;
              opacity: 0.9;
              flex-shrink: 0;
            }
            .verse-indicator {
              color: var(--accent, #fbbf24);
              font-size: calc(clamp(1.2rem, 2vh, 2rem) * var(--display-scale, 1));
              margin: 0;
              padding-bottom: 1vh;
              opacity: 0.7;
              flex-shrink: 0;
            }
            .welcome-mark {
              height: clamp(2rem, 6vh, 5rem);
              margin-bottom: 3vh;
              opacity: 0.6;
            }
            .welcome-top {
              font-family: 'Cinzel', Georgia, serif;
              font-size: clamp(0.8rem, 1.45vw, 2.2rem);
              font-weight: 500;
              letter-spacing: 0.34em;
              text-indent: 0.34em;
              text-transform: uppercase;
              color: var(--accent, #fbbf24);
              margin-bottom: 3vh;
            }
            .welcome-heading {
              font-family: 'Cormorant Garamond', Georgia, serif;
              font-size: clamp(2.6rem, 7.6vw, 12rem);
              font-weight: 500;
              line-height: 1.04;
              max-width: 90vw;
              text-wrap: balance;
              text-shadow: 0 2px 30px rgba(0, 0, 0, 0.45);
            }
            .welcome-rule {
              display: flex;
              align-items: center;
              justify-content: center;
              gap: 1vw;
              margin-top: 3.6vh;
            }
            .welcome-rule::before,
            .welcome-rule::after {
              content: '';
              width: 7vw;
              height: 1px;
              background: linear-gradient(90deg, transparent, var(--accent, #fbbf24));
              opacity: 0.5;
            }
            .welcome-rule::after {
              transform: scaleX(-1);
            }
            .welcome-rule i {
              width: max(4px, 0.42vw);
              height: max(4px, 0.42vw);
              background: var(--accent, #fbbf24);
              opacity: 0.65;
              transform: rotate(45deg);
            }
            .welcome-bottom {
              font-family: 'Cormorant Garamond', Georgia, serif;
              font-style: italic;
              font-size: clamp(1.2rem, 2.6vw, 4rem);
              color: rgba(255, 255, 255, 0.78);
              margin-top: 2.8vh;
            }
            .fullscreen-hint {
              position: fixed;
              bottom: 1rem;
              left: 50%;
              transform: translateX(-50%);
              color: rgba(255, 255, 255, 0.4);
              font-size: 0.875rem;
              padding: 0.5rem 1rem;
              background: rgba(0, 0, 0, 0.3);
              border-radius: 0.5rem;
              transition: opacity 0.3s;
            }
            body:fullscreen .fullscreen-hint,
            body:-webkit-full-screen .fullscreen-hint {
              display: none;
            }
            .quick-image {
              max-width: 90%;
              max-height: 80vh;
              object-fit: contain;
              border-radius: 0.5rem;
            }
            .quick-video {
              max-width: 90%;
              max-height: 80vh;
            }
            .quick-video iframe {
              width: 100%;
              height: 100%;
              min-height: 50vh;
              border: none;
              border-radius: 0.5rem;
            }
          </style>
        </head>
        <body>
          <div id="presentation-root">
            <p class="waiting-message">Waiting for content...</p>
            <p class="waiting-hint">Display content from the control window</p>
          </div>
          <div class="fullscreen-hint">Press F11 or double-click for fullscreen</div>
          <script>
            // Handle double-click for fullscreen
            document.body.addEventListener('dblclick', function() {
              if (!document.fullscreenElement) {
                document.documentElement.requestFullscreen();
              } else {
                document.exitFullscreen();
              }
            });

            // Handle F11 key
            document.addEventListener('keydown', function(e) {
              if (e.key === 'F11') {
                e.preventDefault();
                if (!document.fullscreenElement) {
                  document.documentElement.requestFullscreen();
                } else {
                  document.exitFullscreen();
                }
              }
            });
          </script>
        </body>
        </html>
      `);
      newWindow.document.close();

      setPresentationWindow(newWindow);
      setIsWindowOpen(true);

      // If we have state, update the window
      if (stateRef.current.type) {
        setTimeout(() => updatePresentationContent(newWindow, stateRef.current), 100);
      }
    }

    return newWindow;
  }, [presentationWindow]);

  // Update content in the presentation window
  const updatePresentationContent = useCallback((win: Window | null, state: PresentationState) => {
    const targetWindow = win || presentationWindow;
    if (!targetWindow || targetWindow.closed) return;

    stateRef.current = state;

    const root = targetWindow.document.getElementById('presentation-root');
    if (!root) return;

    // Apply theme
    const theme = state.theme as
      | { background?: string; backgroundEnd?: string; accent?: string; animation?: AnimationType; animationIntensity?: AnimationIntensity }
      | undefined;
    if (theme) {
      targetWindow.document.body.style.setProperty('--bg-start', theme.background || '#0c0a09');
      targetWindow.document.body.style.setProperty('--bg-end', theme.backgroundEnd || '#1c1917');
      targetWindow.document.body.style.setProperty('--accent', theme.accent || '#fbbf24');
      syncScene(targetWindow, theme.animation, theme.animationIntensity);
    }

    // Mirror the operator's text-size setting onto the projection window
    const scale = getComputedStyle(document.documentElement).getPropertyValue('--display-scale').trim();
    targetWindow.document.body.style.setProperty('--display-scale', scale || '1');

    // Render content based on type
    // Reset root class
    root.className = '';

    switch (state.type) {
      case 'scripture': {
        const verse = state.data as { book: string; chapter: number; verse: number; text: string };
        root.innerHTML = `
          <p class="reference">${esc(verse.book)} ${esc(verse.chapter)}:${esc(verse.verse)}</p>
          <p class="content scripture">${esc(verse.text)}</p>
        `;
        break;
      }
      case 'hymn': {
        root.className = 'hymn-display';
        const hymn = state.data as {
          label?: string;
          title: string;
          lines: string[];
          secondaryTitle?: string;
          secondaryLines?: string[];
          verseLabel: string;
          index: number;
          total: number;
        };
        const indicator = `<p class="verse-indicator">${esc(hymn.verseLabel)} (${hymn.index + 1}/${hymn.total})</p>`;
        const secondary = hymn.secondaryLines ?? [];

        if (secondary.length > 0) {
          // English | Yoruba side by side, paired line-for-line when the shapes match
          const paired = secondary.length === hymn.lines.length;
          const body = paired
            ? hymn.lines.map((line, i) => `<span>${esc(line)}</span><span lang="yo">${esc(secondary[i])}</span>`).join('')
            : `<span>${hymn.lines.map(esc).join('<br>')}</span><span lang="yo">${secondary.map(esc).join('<br>')}</span>`;
          root.innerHTML = `
            <p class="hymn-title">${esc(hymn.label ?? '')}</p>
            <div class="content hymn parallel">
              <span class="parallel-title">${esc(hymn.title)}</span>
              <span class="parallel-title" lang="yo">${esc(hymn.secondaryTitle ?? '')}</span>
              ${body}
            </div>
            ${indicator}
          `;
        } else {
          const heading = hymn.label ? `${esc(hymn.label)} &middot; ${esc(hymn.title)}` : esc(hymn.title);
          root.innerHTML = `
            <p class="hymn-title">${heading}</p>
            <div class="content hymn">
              ${hymn.lines.map((line) => `<span class="line">${esc(line)}</span>`).join('')}
            </div>
            ${indicator}
          `;
        }
        break;
      }
      case 'liturgy': {
        const liturgy = state.data as { title: string; content: string; pageLabel: string; index: number; total: number };
        root.innerHTML = `
          <p class="hymn-title">${esc(liturgy.title)}</p>
          <div class="content liturgy">
            <p>${esc(liturgy.content)}</p>
          </div>
          <p class="verse-indicator">${esc(liturgy.pageLabel)} (${liturgy.index + 1}/${liturgy.total})</p>
        `;
        break;
      }
      case 'quick': {
        const quick = state.data as { content: string; contentType: 'text' | 'image' | 'video'; pageIndex?: number; totalPages?: number };
        if (quick.contentType === 'image') {
          root.innerHTML = `<img src="${esc(quick.content)}" class="quick-image" alt="Display content" />`;
        } else if (quick.contentType === 'video') {
          root.innerHTML = `<div class="quick-video"><iframe src="${esc(quick.content)}" allowfullscreen></iframe></div>`;
        } else {
          const pageInfo = quick.totalPages && quick.totalPages > 1
            ? `<p class="verse-indicator">Page ${(quick.pageIndex || 0) + 1} of ${quick.totalPages}</p>`
            : '';
          root.innerHTML = `
            <div class="content liturgy">
              <p>${esc(quick.content)}</p>
            </div>
            ${pageInfo}
          `;
        }
        break;
      }
      default: {
        const welcome = state.welcome;
        root.innerHTML = welcome
          ? `
          <svg class="welcome-mark" viewBox="0 0 26 34" fill="none" aria-hidden="true">
            <path d="M13 1.5 L13 32.5 M3.5 11 L22.5 11" stroke="var(--accent, #fbbf24)" stroke-width="1" stroke-linecap="round" />
            <path d="M13 5.2 l2.2 2.2 -2.2 2.2 -2.2 -2.2 Z" fill="var(--accent, #fbbf24)" opacity="0.9" />
          </svg>
          ${welcome.top ? `<p class="welcome-top">${esc(welcome.top)}</p>` : ''}
          <h1 class="welcome-heading">${esc(welcome.heading)}</h1>
          <div class="welcome-rule" aria-hidden="true"><i></i></div>
          ${welcome.bottom ? `<p class="welcome-bottom">${esc(welcome.bottom)}</p>` : ''}
        `
          : `
          <p class="waiting-message">Waiting for content...</p>
          <p class="waiting-hint">Display content from the control window</p>
        `;
      }
    }
  }, [presentationWindow, syncScene]);

  // Send state update
  const sendToPresentation = useCallback((state: PresentationState) => {
    stateRef.current = state;
    if (presentationWindow && !presentationWindow.closed) {
      updatePresentationContent(presentationWindow, state);
    }
  }, [presentationWindow, updatePresentationContent]);

  // Close the presentation window
  const closePresentationWindow = useCallback(() => {
    if (presentationWindow && !presentationWindow.closed) {
      presentationWindow.close();
    }
    setPresentationWindow(null);
    setIsWindowOpen(false);
  }, [presentationWindow]);

  return {
    isWindowOpen,
    openPresentationWindow,
    closePresentationWindow,
    sendToPresentation,
  };
}
