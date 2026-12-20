import type { Theme } from './themes';

/** What the welcome screen says: a small line, the heading, and a line beneath */
export interface WelcomeText {
  top: string;
  heading: string;
  bottom: string;
}

const WELCOME_KEY = 'church-projection-welcome';
const CHURCH = 'All Saints Anglican Church · Indianapolis';

/** The operator's own wording, kept in this browser. A field they never touched is absent. */
export function loadWelcomeEdits(): Partial<WelcomeText> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(WELCOME_KEY) ?? '{}');
    if (!saved || typeof saved !== 'object') return {};
    const edits: Partial<WelcomeText> = {};
    for (const field of ['top', 'heading', 'bottom'] as const) {
      const value = (saved as Record<string, unknown>)[field];
      if (typeof value === 'string') edits[field] = value;
    }
    return edits;
  } catch {
    return {};
  }
}

export function saveWelcomeEdits(edits: Partial<WelcomeText>): void {
  try {
    localStorage.setItem(WELCOME_KEY, JSON.stringify(edits));
  } catch {
    // Storage full or blocked: the wording still holds for this session
  }
}

/**
 * The operator's wording where they set it, otherwise the theme's, otherwise a
 * plain welcome. The small lines may be emptied; the heading always says something.
 */
export function welcomeText(edits: Partial<WelcomeText>, theme: Theme): WelcomeText {
  return {
    top: edits.top ?? CHURCH,
    heading: edits.heading?.trim() || theme.welcome?.heading || 'Welcome',
    bottom: edits.bottom ?? theme.welcome?.line ?? '',
  };
}
