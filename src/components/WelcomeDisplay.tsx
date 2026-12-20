import { useState } from 'react';
import type { WelcomeText } from '../config/welcome';

interface WelcomeDisplayProps {
  /** What is on screen */
  text: WelcomeText;
  /** The operator's own wording; a field they never touched is absent */
  edits: Partial<WelcomeText>;
  isFullscreen: boolean;
  isCursorHidden?: boolean;
  onToggleFullscreen: () => void;
  onClose: () => void;
  onEdit: (edits: Partial<WelcomeText>) => void;
}

const FIELDS: { id: keyof WelcomeText; label: string }[] = [
  { id: 'top', label: 'Small line above' },
  { id: 'heading', label: 'Heading' },
  { id: 'bottom', label: 'Line beneath' },
];

/** The screen to leave up before the service and between items */
export function WelcomeDisplay({
  text,
  edits,
  isFullscreen,
  isCursorHidden = false,
  onToggleFullscreen,
  onClose,
  onEdit,
}: WelcomeDisplayProps) {
  const [editing, setEditing] = useState(false);
  const edited = Object.keys(edits).length > 0;

  return (
    <div
      className={`flex flex-col items-center justify-center min-h-screen px-6 sm:px-10 text-center ${
        isFullscreen ? 'pb-0' : 'pb-28'
      } ${isCursorHidden ? 'cursor-none' : ''}`}
    >
      <div style={{ animation: 'fadeIn 1.4s var(--ease-out) both' }}>
        {/* Cross-lozenge mark, as on the masthead */}
        <div className="flex justify-center mb-[3vh]" aria-hidden="true">
          <svg viewBox="0 0 26 34" fill="none" style={{ height: 'clamp(2rem, 6vh, 4.5rem)', opacity: 0.6 }}>
            <path d="M13 1.5 L13 32.5 M3.5 11 L22.5 11" stroke="var(--theme-accent)" strokeWidth="1" strokeLinecap="round" />
            <path d="M13 5.2 l2.2 2.2 -2.2 2.2 -2.2 -2.2 Z" fill="var(--theme-accent)" opacity="0.9" />
          </svg>
        </div>

        {text.top && <p className="welcome-top mb-[2.8vh]">{text.top}</p>}
        <h1 className="welcome-heading">{text.heading}</h1>
        <div className="ornament-rule mt-[3.4vh]" aria-hidden="true">
          <i />
        </div>
        {text.bottom && <p className="welcome-bottom mt-[2.6vh]">{text.bottom}</p>}
      </div>

      {/* Controls */}
      <div
        className={`fixed bottom-0 left-0 right-0 p-6 transition-all duration-300 ${
          isFullscreen ? 'opacity-0 hover:opacity-100 bg-gradient-to-t from-black/50 to-transparent' : ''
        }`}
      >
        {editing && !isFullscreen && (
          <div
            className="panel max-w-2xl mx-auto mb-4 p-5 text-left animate-scale-in"
            style={{ background: 'rgba(17, 15, 13, 0.92)' }}
          >
            <div className="grid sm:grid-cols-3 gap-3">
              {FIELDS.map(({ id, label }) => (
                <div key={id}>
                  <label htmlFor={`welcome-${id}`} className="eyebrow block mb-2">
                    {label}
                  </label>
                  <input
                    id={`welcome-${id}`}
                    value={edits[id] ?? text[id]}
                    onChange={(e) => onEdit({ ...edits, [id]: e.target.value })}
                    placeholder={id === 'heading' ? 'Welcome' : 'Leave empty to hide'}
                    className="input-field"
                    style={{ padding: '0.6rem 0.85rem', fontSize: '0.9rem' }}
                  />
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between gap-3 mt-4">
              <p className="text-xs" style={{ color: 'var(--ink-40)' }}>
                Kept on this computer. The Project window shows this screen whenever nothing else is up.
              </p>
              {edited && (
                <button
                  type="button"
                  onClick={() => onEdit({})}
                  className="text-xs underline underline-offset-4 decoration-1 shrink-0"
                  style={{ color: 'var(--theme-accent)' }}
                >
                  Use the theme’s wording
                </button>
              )}
            </div>
          </div>
        )}

        <div className="flex items-center justify-center gap-4 max-w-4xl mx-auto">
          <button
            onClick={() => setEditing(!editing)}
            className="btn-secondary flex items-center gap-2"
            aria-expanded={editing}
            title="Change what the welcome screen says"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.75}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M16.86 4.49l2.65 2.65M4 20l1-4L16.5 4.5a1.87 1.87 0 012.65 2.65L7.65 18.65 4 20z" />
            </svg>
            <span className="hidden sm:inline">Wording</span>
          </button>

          <button onClick={onClose} className="btn-secondary flex items-center gap-2" title="Close (Escape)">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
            <span className="hidden sm:inline">Close</span>
          </button>

          <button onClick={onToggleFullscreen} className="btn-primary flex items-center gap-2" title="Toggle fullscreen (F)">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d={
                  isFullscreen
                    ? 'M9 9V4.5M9 9H4.5M9 9L3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5l5.25 5.25'
                    : 'M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15'
                }
              />
            </svg>
            <span className="hidden sm:inline">{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
