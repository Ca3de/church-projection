import { useState, useCallback, useEffect } from 'react';
import {
  ScriptureInput,
  VerseDisplay,
  TabSwitcher,
  HymnInput,
  HymnDisplay,
  ThemeSelector,
  LiturgyDisplay,
  QuickDisplay,
  QuickActions,
  WelcomeDisplay,
  OBSOverlay,
  sendToOBSOverlay,
  OBSStandalone,
  HymnManager,
  ProjectionHistory,
  useProjectionHistory,
} from './components';
import type { HistoryItem } from './components';
import type { Verse } from './types/bible';
import { DEFAULT_BIBLE_VERSION } from './types/bible';
import { clampDisplayScale, DISPLAY_SCALE_STEP } from './components/DisplayAdjust';
import type { Hymn, HymnDisplayItem } from './types/hymn';
import {
  parseScriptureReference,
  fetchVerses,
  fetchNextVerse,
  fetchPreviousVerse,
  fetchSingleVerse,
} from './services/bibleApi';
import {
  getHymnByNumber,
  getTotalDisplayItems,
  getDisplayItemAtIndex,
  formatHymnLabel,
} from './services/hymnService';
import { useFullscreen } from './hooks/useFullscreen';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useCursorAutoHide } from './hooks/useCursorAutoHide';
import { usePresentationWindow } from './hooks/usePresentationWindow';
import { themes, getThemeById, getThemeCSSVariables, type Theme } from './config/themes';
import { ThemeAnimation } from './animations';
import { loadWelcomeEdits, saveWelcomeEdits, welcomeText, type WelcomeText } from './config/welcome';
import type { LiturgyItem } from './data/liturgy';

type ContentMode = 'scripture' | 'hymn' | 'liturgy' | 'quick';

/** "Hymn 821", "Hymn YS1", "IOM 15", "A & M 319" — or "" when the hymn has no number */
function hymnHeading(hymn: Hymn): string {
  const label = formatHymnLabel(hymn);
  if (!label) return '';
  return hymn.book && hymn.book !== 'main' ? label : `Hymn ${label}`;
}

/** "Hymn 821 - Title", or just the title for an unnumbered hymn */
function hymnCaption(hymn: Hymn): string {
  const heading = hymnHeading(hymn);
  return heading ? `${heading} - ${hymn.title}` : hymn.title;
}
type AppView = 'search' | 'display' | 'welcome';

function App() {
  // Check URL parameters for special modes
  const urlParams = new URLSearchParams(window.location.search);
  const isOverlayMode = urlParams.get('overlay') === 'true';
  const isOBSMode = urlParams.get('obs') === 'true';

  // OBS standalone mode - self-contained with controls
  if (isOBSMode) {
    return <OBSStandalone />;
  }

  // OBS overlay mode - syncs with main app (requires same browser)
  if (isOverlayMode) {
    return <OBSOverlay />;
  }

  // Shared state
  const [contentMode, setContentMode] = useState<ContentMode>('scripture');
  const [view, setView] = useState<AppView>('search');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Theme state
  const [currentTheme, setCurrentTheme] = useState<Theme>(() => {
    const savedThemeId = localStorage.getItem('church-projection-theme');
    return savedThemeId ? getThemeById(savedThemeId) : themes[0];
  });

  // Scripture state
  const [currentVerse, setCurrentVerse] = useState<Verse | null>(null);
  const [isLoadingNext, setIsLoadingNext] = useState(false);
  const [isLoadingPrevious, setIsLoadingPrevious] = useState(false);
  const [bibleVersion, setBibleVersion] = useState<string>(() => {
    return localStorage.getItem('church-projection-bible-version') || DEFAULT_BIBLE_VERSION;
  });

  // Text size for the projected copy, applied as a CSS multiplier
  const [displayScale, setDisplayScale] = useState<number>(() =>
    clampDisplayScale(parseFloat(localStorage.getItem('church-projection-display-scale') || '1'))
  );

  useEffect(() => {
    document.documentElement.style.setProperty('--display-scale', String(displayScale));
    localStorage.setItem('church-projection-display-scale', String(displayScale));
  }, [displayScale]);

  const handleDisplayScaleChange = useCallback((scale: number) => {
    setDisplayScale(clampDisplayScale(scale));
  }, []);

  const adjustDisplayScale = useCallback((delta: number) => {
    setDisplayScale((prev) => clampDisplayScale(parseFloat((prev + delta).toFixed(2))));
  }, []);

  // Switching translation re-fetches whatever is on screen, so the operator can
  // change version mid-projection without losing their place.
  const handleBibleVersionChange = useCallback(
    async (versionId: string) => {
      setBibleVersion(versionId);
      localStorage.setItem('church-projection-bible-version', versionId);

      if (!currentVerse) return;
      try {
        const updated = await fetchSingleVerse(
          currentVerse.book,
          currentVerse.chapter,
          currentVerse.verse,
          versionId
        );
        if (updated) setCurrentVerse(updated);
      } catch (err) {
        console.error('Error switching version:', err);
      }
    },
    [currentVerse]
  );

  // Hymn state
  const [currentHymn, setCurrentHymn] = useState<Hymn | null>(null);
  const [hymnDisplayIndex, setHymnDisplayIndex] = useState(0);

  // Liturgy state
  const [currentLiturgy, setCurrentLiturgy] = useState<LiturgyItem | null>(null);

  // Quick display state
  const [quickContent, setQuickContent] = useState<string>('');
  const [quickContentType, setQuickContentType] = useState<'text' | 'image' | 'video'>('text');

  // OBS overlay state
  const [obsOverlayVisible, setObsOverlayVisible] = useState(false);
  const [obsOverlayMode, setObsOverlayMode] = useState<'fullscreen' | 'overlay'>('overlay');

  // Hymn manager state
  const [showHymnManager, setShowHymnManager] = useState(false);

  // Welcome screen: the operator's wording where they set it, the theme's otherwise
  const [welcomeEdits, setWelcomeEdits] = useState<Partial<WelcomeText>>(loadWelcomeEdits);
  const welcome = welcomeText(welcomeEdits, currentTheme);

  const handleWelcomeEdit = (edits: Partial<WelcomeText>) => {
    setWelcomeEdits(edits);
    saveWelcomeEdits(edits);
  };

  const handleShowWelcome = () => {
    setError(null);
    setView('welcome');
  };

  // Projection history
  const { history, addToHistory, clearHistory } = useProjectionHistory();

  const { isFullscreen, toggleFullscreen, exitFullscreen, hasExternalDisplay } = useFullscreen();
  const { isCursorHidden } = useCursorAutoHide(isFullscreen && view !== 'search', 2000);
  const { isWindowOpen, openPresentationWindow, closePresentationWindow, sendToPresentation } = usePresentationWindow();

  // Apply theme CSS variables
  useEffect(() => {
    const cssVars = getThemeCSSVariables(currentTheme);
    Object.entries(cssVars).forEach(([key, value]) => {
      document.documentElement.style.setProperty(key, value);
    });
    localStorage.setItem('church-projection-theme', currentTheme.id);
  }, [currentTheme]);

  const handleThemeChange = useCallback((theme: Theme) => {
    setCurrentTheme(theme);
  }, []);

  // Scripture handlers
  const handleScriptureSearch = useCallback(async (reference: string) => {
    setIsLoading(true);
    setError(null);

    try {
      const parsed = parseScriptureReference(reference);

      if (!parsed) {
        setError(
          'Invalid format. Please use format like "John 3:16" or "Psalm 23:1-6"'
        );
        setIsLoading(false);
        return;
      }

      const verses = await fetchVerses(parsed, bibleVersion);

      if (verses.length === 0) {
        setError(
          'Scripture not found. Please check the reference and try again.'
        );
        setIsLoading(false);
        return;
      }

      setCurrentVerse(verses[0]);
      setContentMode('scripture');
      setView('display');

      // Add to history
      addToHistory({
        type: 'scripture',
        title: `${verses[0].book} ${verses[0].chapter}:${verses[0].verse}`,
        data: verses[0],
      });
    } catch (err) {
      setError(
        'Failed to fetch scripture. Please check your connection and try again.'
      );
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  }, [addToHistory, bibleVersion]);

  const handleScriptureNext = useCallback(async () => {
    if (!currentVerse || isLoadingNext) return;

    setIsLoadingNext(true);
    try {
      const nextVerse = await fetchNextVerse(currentVerse, bibleVersion);
      if (nextVerse) {
        setCurrentVerse(nextVerse);
      }
    } catch (err) {
      console.error('Error fetching next verse:', err);
    } finally {
      setIsLoadingNext(false);
    }
  }, [currentVerse, isLoadingNext, bibleVersion]);

  const handleScripturePrevious = useCallback(async () => {
    if (!currentVerse || isLoadingPrevious) return;

    setIsLoadingPrevious(true);
    try {
      const prevVerse = await fetchPreviousVerse(currentVerse, bibleVersion);
      if (prevVerse) {
        setCurrentVerse(prevVerse);
      }
    } catch (err) {
      console.error('Error fetching previous verse:', err);
    } finally {
      setIsLoadingPrevious(false);
    }
  }, [currentVerse, isLoadingPrevious, bibleVersion]);

  // Hymn handlers
  const handleHymnSearch = useCallback((hymnNumber: number, label?: string) => {
    setIsLoading(true);
    setError(null);

    const hymn = getHymnByNumber(hymnNumber);

    if (!hymn) {
      setError(`${label ?? `Hymn ${hymnNumber}`} not found. Please try a different hymn.`);
      setIsLoading(false);
      return;
    }

    setCurrentHymn(hymn);
    setHymnDisplayIndex(0);
    setContentMode('hymn');
    setView('display');
    setIsLoading(false);

    // Add to history
    addToHistory({
      type: 'hymn',
      title: hymnCaption(hymn),
      data: hymn,
    });
  }, [addToHistory]);

  const handleHymnNext = useCallback(() => {
    if (!currentHymn) return;
    const totalItems = getTotalDisplayItems(currentHymn);
    if (hymnDisplayIndex < totalItems - 1) {
      setHymnDisplayIndex((prev) => prev + 1);
    }
  }, [currentHymn, hymnDisplayIndex]);

  const handleHymnPrevious = useCallback(() => {
    if (!currentHymn) return;
    if (hymnDisplayIndex > 0) {
      setHymnDisplayIndex((prev) => prev - 1);
    }
  }, [currentHymn, hymnDisplayIndex]);

  // Jump to specific scripture chapter:verse
  const handleScriptureJump = useCallback(async (chapter: number, verseNumber: number) => {
    if (!currentVerse) return;
    setIsLoadingNext(true);
    try {
      const jumpedVerse = await fetchSingleVerse(currentVerse.book, chapter, verseNumber, bibleVersion);
      if (jumpedVerse) {
        setCurrentVerse(jumpedVerse);
      }
    } catch (err) {
      console.error('Error jumping to verse:', err);
    } finally {
      setIsLoadingNext(false);
    }
  }, [currentVerse, bibleVersion]);

  // Jump to specific hymn verse
  const handleHymnJump = useCallback((verseNumber: number) => {
    if (!currentHymn) return;
    // Convert verse number to display index
    const targetIndex = currentHymn.refrain
      ? (verseNumber - 1) * 2  // With refrain: verse N is at index (N-1)*2
      : verseNumber - 1;       // Without refrain: verse N is at index N-1
    const totalItems = getTotalDisplayItems(currentHymn);
    if (targetIndex >= 0 && targetIndex < totalItems) {
      setHymnDisplayIndex(targetIndex);
    }
  }, [currentHymn]);

  // Liturgy handlers
  const handleSelectLiturgy = useCallback((item: LiturgyItem) => {
    setCurrentLiturgy(item);
    setContentMode('liturgy');
    setView('display');
  }, []);

  // Video display handler
  const handleVideoContent = useCallback((url: string) => {
    setQuickContent(url);
    setQuickContentType('video');
    setContentMode('quick');
    setView('display');
  }, []);

  // Image display handler
  const handleImageContent = useCallback((url: string) => {
    setQuickContent(url);
    setQuickContentType('image');
    setContentMode('quick');
    setView('display');
  }, []);

  // Text display handler (for uploaded text files)
  const handleTextContent = useCallback((text: string) => {
    setQuickContent(text);
    setQuickContentType('text');
    setContentMode('quick');
    setView('display');
  }, []);

  // Check if text is a video URL
  const isVideoUrl = useCallback((text: string): boolean => {
    const trimmed = text.trim();
    // YouTube (multiple formats including shorts)
    if (trimmed.match(/(?:youtube\.com\/(?:watch|shorts|embed)|youtu\.be\/)/)) return true;
    // Vimeo
    if (trimmed.match(/vimeo\.com\/\d+/)) return true;
    // Instagram (reels, posts, tv)
    if (trimmed.match(/instagram\.com\/(?:reel|p|tv)\//)) return true;
    // Facebook (videos, watch, reel)
    if (trimmed.match(/facebook\.com/) && (trimmed.includes('/video') || trimmed.includes('/watch') || trimmed.includes('/reel'))) return true;
    // TikTok
    if (trimmed.match(/tiktok\.com\//)) return true;
    // Direct video files
    if (trimmed.match(/\.(mp4|webm|ogg|mov)(\?|$)/i)) return true;
    return false;
  }, []);

  // Quick paste handlers
  const handlePasteContent = useCallback(async () => {
    try {
      const clipboardItems = await navigator.clipboard.read();

      for (const item of clipboardItems) {
        // Check for image
        const imageTypes = item.types.filter((type) => type.startsWith('image/'));
        if (imageTypes.length > 0) {
          const blob = await item.getType(imageTypes[0]);
          const url = URL.createObjectURL(blob);
          setQuickContent(url);
          setQuickContentType('image');
          setContentMode('quick');
          setView('display');
          return;
        }

        // Check for text (might be video URL)
        if (item.types.includes('text/plain')) {
          const blob = await item.getType('text/plain');
          const text = await blob.text();
          if (text.trim()) {
            if (isVideoUrl(text)) {
              setQuickContent(text.trim());
              setQuickContentType('video');
            } else {
              setQuickContent(text);
              setQuickContentType('text');
            }
            setContentMode('quick');
            setView('display');
            return;
          }
        }
      }
    } catch {
      // Fallback to text-only paste
      try {
        const text = await navigator.clipboard.readText();
        if (text.trim()) {
          if (isVideoUrl(text)) {
            setQuickContent(text.trim());
            setQuickContentType('video');
          } else {
            setQuickContent(text);
            setQuickContentType('text');
          }
          setContentMode('quick');
          setView('display');
        }
      } catch (err) {
        console.error('Failed to read clipboard:', err);
      }
    }
  }, [isVideoUrl]);

  // Listen for paste events when on search view
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      if (view !== 'search' || showHymnManager) return;

      // Check if we're in an input field
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;

      e.preventDefault();

      const items = e.clipboardData?.items;
      if (!items) return;

      for (const item of items) {
        // Check for image
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            const url = URL.createObjectURL(blob);
            setQuickContent(url);
            setQuickContentType('image');
            setContentMode('quick');
            setView('display');
            return;
          }
        }

        // Check for text (might be video URL)
        if (item.type === 'text/plain') {
          item.getAsString((text) => {
            if (text.trim()) {
              if (isVideoUrl(text)) {
                setQuickContent(text.trim());
                setQuickContentType('video');
              } else {
                setQuickContent(text);
                setQuickContentType('text');
              }
              setContentMode('quick');
              setView('display');
            }
          });
          return;
        }
      }
    };

    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [view, isVideoUrl, showHymnManager]);

  // Shared handlers
  const handleNewSearch = useCallback(() => {
    setView('search');
    setError(null);
    if (isFullscreen) {
      exitFullscreen();
    }
  }, [isFullscreen, exitFullscreen]);

  const handleEscape = useCallback(() => {
    if (isFullscreen) {
      exitFullscreen();
    } else if (view !== 'search') {
      setView('search');
    }
  }, [isFullscreen, exitFullscreen, view]);

  const handleSearchFocus = useCallback(() => {
    if (view !== 'search') {
      handleNewSearch();
    }
  }, [view, handleNewSearch]);

  const handleTabChange = useCallback((tab: 'scripture' | 'hymn') => {
    setContentMode(tab);
    setError(null);
  }, []);

  // Get current hymn display item
  const currentHymnDisplayItem: HymnDisplayItem | null = currentHymn
    ? getDisplayItemAtIndex(currentHymn, hymnDisplayIndex)
    : null;

  const hymnTotalItems = currentHymn ? getTotalDisplayItems(currentHymn) : 0;
  const canGoNextHymn = hymnDisplayIndex < hymnTotalItems - 1;
  const canGoPreviousHymn = hymnDisplayIndex > 0;

  // Sync content to presentation window
  useEffect(() => {
    if (!isWindowOpen) return;

    const themeData = {
      background: currentTheme.colors.background,
      backgroundEnd: currentTheme.colors.backgroundEnd,
      accent: currentTheme.colors.accent,
      animation: currentTheme.animation?.type ?? null,
      animationIntensity: currentTheme.animation?.intensity,
    };

    if (view === 'display') {
      if (contentMode === 'scripture' && currentVerse) {
        sendToPresentation({
          type: 'scripture',
          data: currentVerse,
          theme: themeData,
        });
      } else if (contentMode === 'hymn' && currentHymnDisplayItem && currentHymn) {
        sendToPresentation({
          type: 'hymn',
          data: {
            label: hymnHeading(currentHymn),
            title: currentHymn.title,
            lines: currentHymnDisplayItem.text.split('\n'),
            secondaryTitle: currentHymnDisplayItem.secondaryText ? currentHymnDisplayItem.secondaryTitle : undefined,
            secondaryLines: currentHymnDisplayItem.secondaryText?.split('\n'),
            verseLabel: currentHymnDisplayItem.type === 'refrain' ? 'Refrain' : `Verse ${currentHymnDisplayItem.verseNumber}`,
            index: hymnDisplayIndex,
            total: hymnTotalItems,
          },
          theme: themeData,
        });
      } else if (contentMode === 'liturgy' && currentLiturgy) {
        sendToPresentation({
          type: 'liturgy',
          data: {
            title: currentLiturgy.title,
            content: currentLiturgy.paragraphs?.[0] || currentLiturgy.verses?.[0]?.lines.join(' ') || '',
            pageLabel: 'Page',
            index: 0,
            total: 1,
          },
          theme: themeData,
        });
      } else if (contentMode === 'quick' && quickContent) {
        sendToPresentation({
          type: 'quick',
          data: {
            content: quickContent,
            contentType: quickContentType,
          },
          theme: themeData,
        });
      }
    } else {
      // Nothing up: the projector holds the welcome screen
      sendToPresentation({
        type: null,
        data: null,
        theme: themeData,
        welcome: { top: welcome.top, heading: welcome.heading, bottom: welcome.bottom },
      });
    }
  }, [
    isWindowOpen, view, contentMode, currentVerse, currentHymn, currentHymnDisplayItem,
    hymnDisplayIndex, hymnTotalItems, currentLiturgy, quickContent, quickContentType,
    currentTheme, sendToPresentation, welcome.top, welcome.heading, welcome.bottom,
    // re-sync so the projection window picks up a text-size change
    displayScale
  ]);

  // Sync content to OBS overlay (via BroadcastChannel)
  useEffect(() => {
    if (view === 'display' && obsOverlayVisible) {
      if (contentMode === 'scripture' && currentVerse) {
        sendToOBSOverlay({
          type: 'scripture',
          title: `${currentVerse.book} ${currentVerse.chapter}:${currentVerse.verse}`,
          text: currentVerse.text,
          theme: currentTheme,
          visible: true,
          mode: obsOverlayMode,
        });
      } else if (contentMode === 'hymn' && currentHymnDisplayItem && currentHymn) {
        sendToOBSOverlay({
          type: 'hymn',
          title: hymnCaption(currentHymn),
          text: currentHymnDisplayItem.text,
          secondaryText: currentHymnDisplayItem.secondaryText,
          subtitle: currentHymnDisplayItem.type === 'refrain' ? 'Refrain' : `Verse ${currentHymnDisplayItem.verseNumber}`,
          theme: currentTheme,
          visible: true,
          mode: obsOverlayMode,
        });
      } else if (contentMode === 'liturgy' && currentLiturgy) {
        sendToOBSOverlay({
          type: 'liturgy',
          title: currentLiturgy.title,
          text: currentLiturgy.paragraphs?.[0] || currentLiturgy.verses?.[0]?.lines.join('\n') || '',
          theme: currentTheme,
          visible: true,
          mode: obsOverlayMode,
        });
      } else if (contentMode === 'quick' && quickContent && quickContentType === 'text') {
        sendToOBSOverlay({
          type: 'quick',
          text: quickContent,
          theme: currentTheme,
          visible: true,
          mode: obsOverlayMode,
        });
      }
    } else {
      // Hide overlay when not displaying or overlay is toggled off
      sendToOBSOverlay({ type: 'none', text: '', visible: false, mode: obsOverlayMode });
    }
  }, [view, contentMode, currentVerse, currentHymn, currentHymnDisplayItem, currentLiturgy, quickContent, quickContentType, currentTheme, obsOverlayVisible, obsOverlayMode]);

  // Handle re-selecting from history
  const handleHistorySelect = useCallback((item: HistoryItem) => {
    if (item.type === 'scripture') {
      const verse = item.data as Verse;
      setCurrentVerse(verse);
      setContentMode('scripture');
      setView('display');
    } else if (item.type === 'hymn') {
      const hymn = item.data as Hymn;
      setCurrentHymn(hymn);
      setHymnDisplayIndex(0);
      setContentMode('hymn');
      setView('display');
    } else if (item.type === 'liturgy') {
      const liturgy = item.data as LiturgyItem;
      setCurrentLiturgy(liturgy);
      setContentMode('liturgy');
      setView('display');
    } else if (item.type === 'quick') {
      const quick = item.data as { content: string; contentType: 'text' | 'image' | 'video' };
      setQuickContent(quick.content);
      setQuickContentType(quick.contentType);
      setContentMode('quick');
      setView('display');
    }
  }, []);

  // Determine which handlers to use based on content mode
  const handleNext =
    contentMode === 'scripture' ? handleScriptureNext : handleHymnNext;
  const handlePrevious =
    contentMode === 'scripture' ? handleScripturePrevious : handleHymnPrevious;

  // Keyboard shortcuts
  useKeyboardShortcuts({
    onNext: view === 'display' ? handleNext : undefined,
    onPrevious: view === 'display' ? handlePrevious : undefined,
    onFullscreen: view !== 'search' ? toggleFullscreen : undefined,
    onEscape: handleEscape,
    onSearch: handleSearchFocus,
    onIncreaseFont: view === 'display' ? () => adjustDisplayScale(DISPLAY_SCALE_STEP) : undefined,
    onDecreaseFont: view === 'display' ? () => adjustDisplayScale(-DISPLAY_SCALE_STEP) : undefined,
  });

  return (
    <div className="min-h-screen">
      {/* Theme-specific animations */}
      {currentTheme.animation && (
        <ThemeAnimation
          animationType={currentTheme.animation.type}
          intensity={currentTheme.animation.intensity}
          color={currentTheme.animation.color}
          themeColors={{
            primary: currentTheme.colors.primary,
            secondary: currentTheme.colors.secondary,
            accent: currentTheme.colors.accent,
          }}
        />
      )}

      {view === 'search' ? (
        <div className="plate-mark min-h-screen flex flex-col items-center justify-center px-5 pt-24 pb-28 sm:pt-16 sm:pb-24 relative">
          {/* Top toolbar */}
          <div
            className="fixed top-0 left-0 right-0 z-50 flex items-center justify-end gap-1 px-4 py-3"
            style={{ animation: 'fadeIn 0.9s var(--ease-out) both' }}
          >
            {/* OBS overlay toggle */}
            <button
              onClick={() => setObsOverlayVisible(!obsOverlayVisible)}
              className="btn-ghost"
              style={
                obsOverlayVisible
                  ? {
                      color: 'rgb(248, 113, 113)',
                      background: 'rgba(239, 68, 68, 0.1)',
                      borderColor: 'rgba(239, 68, 68, 0.25)',
                    }
                  : undefined
              }
              title={obsOverlayVisible ? 'Hide OBS overlay' : 'Show OBS overlay'}
            >
              <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
            </button>

            {obsOverlayVisible && (
              <button
                onClick={() => setObsOverlayMode(obsOverlayMode === 'overlay' ? 'fullscreen' : 'overlay')}
                className="btn-ghost eyebrow px-2.5"
                style={{ animation: 'scaleIn 0.3s var(--ease-out) both' }}
                title={`Switch to ${obsOverlayMode === 'overlay' ? 'fullscreen' : 'overlay'} mode`}
              >
                {obsOverlayMode === 'overlay' ? 'Bar' : 'Full'}
              </button>
            )}

            <div className="w-px h-4 mx-1.5" style={{ background: 'var(--hairline)' }} />

            {/* Project to second screen */}
            <button
              onClick={isWindowOpen ? closePresentationWindow : openPresentationWindow}
              className="btn-ghost px-3"
              style={
                isWindowOpen
                  ? {
                      color: 'rgb(134, 239, 172)',
                      background: 'rgba(74, 222, 128, 0.08)',
                      borderColor: 'rgba(74, 222, 128, 0.22)',
                    }
                  : undefined
              }
              title={isWindowOpen ? 'Close presentation window' : 'Open presentation window for projector/TV'}
            >
              <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              <span className="hidden sm:inline text-xs font-medium">{isWindowOpen ? 'Projecting' : 'Project'}</span>
            </button>

            <ThemeSelector
              currentTheme={currentTheme}
              onThemeChange={handleThemeChange}
            />
          </div>

          {/* Masthead */}
          <header className="text-center mb-9 sm:mb-11" style={{ animation: 'fadeIn 1.1s var(--ease-out) both' }}>
            {/* Cross-lozenge mark */}
            <div className="flex justify-center mb-5" aria-hidden="true">
              <svg width="26" height="34" viewBox="0 0 26 34" fill="none" style={{ opacity: 0.55 }}>
                <path
                  d="M13 1.5 L13 32.5 M3.5 11 L22.5 11"
                  stroke="var(--theme-accent)"
                  strokeWidth="1"
                  strokeLinecap="round"
                />
                <path d="M13 5.2 l2.2 2.2 -2.2 2.2 -2.2 -2.2 Z" fill="var(--theme-accent)" opacity="0.9" />
              </svg>
            </div>

            <h1
              className="font-display text-[2.1rem] sm:text-[2.75rem] leading-none"
              style={{
                fontWeight: 500,
                letterSpacing: '0.2em',
                textIndent: '0.2em',
                color: 'var(--ink-100)',
              }}
            >
              SANCTUM
            </h1>

            <div className="ornament-rule my-4" aria-hidden="true">
              <i />
            </div>

            <p className="eyebrow">Scripture &amp; Hymnal Projection</p>
          </header>

          {/* One centred column — rules organise it, boxes do not enclose it */}
          <div className="w-full max-w-[34rem]">
            <TabSwitcher
              activeTab={contentMode === 'scripture' || contentMode === 'hymn' ? contentMode : 'scripture'}
              onTabChange={handleTabChange}
            />

            {/* Search */}
            <div
              className="mt-8"
              style={{ animation: 'slideUp 0.8s var(--ease-out) 0.06s both' }}
            >
              {(contentMode === 'scripture' || contentMode === 'liturgy' || contentMode === 'quick') ? (
                <ScriptureInput
                  onSubmit={handleScriptureSearch}
                  isLoading={isLoading}
                  autoFocus
                  bibleVersion={bibleVersion}
                  onBibleVersionChange={handleBibleVersionChange}
                />
              ) : (
                <>
                  <HymnInput
                    onSubmit={handleHymnSearch}
                    isLoading={isLoading}
                    autoFocus
                  />
                  <div className="text-center mt-4">
                    <button
                      onClick={() => setShowHymnManager(true)}
                      className="text-xs font-sans tracking-wide transition-colors duration-300"
                      style={{ color: 'var(--ink-40)' }}
                      onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--ink-80)')}
                      onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--ink-40)')}
                    >
                      Add or edit a hymn
                    </button>
                  </div>
                </>
              )}

              {/* Error message */}
              {error && (
                <div
                  className="mt-5 px-4 py-3 text-center text-sm font-sans animate-scale-in"
                  style={{
                    borderLeft: '2px solid rgba(239, 68, 68, 0.5)',
                    background: 'rgba(239, 68, 68, 0.05)',
                    color: 'rgba(252, 165, 165, 0.92)',
                  }}
                >
                  {error}
                </div>
              )}
            </div>

            {/* Quick Actions */}
            <div className="mt-10" style={{ animation: 'slideUp 0.8s var(--ease-out) 0.14s both' }}>
              <QuickActions
                onSelectLiturgy={handleSelectLiturgy}
                onPasteContent={handlePasteContent}
                onVideoContent={handleVideoContent}
                onImageContent={handleImageContent}
                onTextContent={handleTextContent}
                onShowWelcome={handleShowWelcome}
              />
            </div>
          </div>

          {/* Tips */}
          <div
            className="mt-12 text-center font-sans"
            style={{ animation: 'fadeIn 1.4s var(--ease-out) 0.3s both' }}
          >
            {hasExternalDisplay && (
              <p className="mb-3.5 text-xs flex items-center justify-center gap-2" style={{ color: 'rgba(134, 239, 172, 0.55)' }}>
                <span
                  className="inline-block w-1.5 h-1.5 rounded-full animate-pulse"
                  style={{ background: 'rgba(74, 222, 128, 0.7)' }}
                />
                External display detected
              </p>
            )}
            <p className="text-xs flex items-center justify-center gap-2 flex-wrap" style={{ color: 'var(--ink-40)' }}>
              <span className="kbd">F</span>
              <span>fullscreen</span>
              <span style={{ color: 'var(--ink-20)' }}>·</span>
              <span className="kbd">/</span>
              <span>search</span>
              <span style={{ color: 'var(--ink-20)' }}>·</span>
              <span className="kbd">Space</span>
              <span>advance</span>
            </p>
          </div>

          {/* Projection History */}
          <ProjectionHistory
            history={history}
            onSelect={handleHistorySelect}
            onClear={clearHistory}
          />
        </div>
      ) : view === 'welcome' ? (
        <WelcomeDisplay
          text={welcome}
          edits={welcomeEdits}
          isFullscreen={isFullscreen}
          isCursorHidden={isCursorHidden}
          onToggleFullscreen={toggleFullscreen}
          onClose={handleNewSearch}
          onEdit={handleWelcomeEdit}
        />
      ) : contentMode === 'scripture' && currentVerse ? (
        <VerseDisplay
          key={`${currentVerse.book}-${currentVerse.chapter}-${currentVerse.verse}`}
          verse={currentVerse}
          isFullscreen={isFullscreen}
          isCursorHidden={isCursorHidden}
          onNext={handleScriptureNext}
          onPrevious={handleScripturePrevious}
          onToggleFullscreen={toggleFullscreen}
          onNewSearch={handleNewSearch}
          onJumpTo={handleScriptureJump}
          isLoadingNext={isLoadingNext}
          isLoadingPrevious={isLoadingPrevious}
          bibleVersion={bibleVersion}
          onBibleVersionChange={handleBibleVersionChange}
          displayScale={displayScale}
          onDisplayScaleChange={handleDisplayScaleChange}
        />
      ) : contentMode === 'hymn' && currentHymnDisplayItem ? (
        <HymnDisplay
          key={`${currentHymn?.number}-${hymnDisplayIndex}`}
          displayItem={currentHymnDisplayItem}
          currentIndex={hymnDisplayIndex}
          totalItems={hymnTotalItems}
          isFullscreen={isFullscreen}
          isCursorHidden={isCursorHidden}
          onNext={handleHymnNext}
          onPrevious={handleHymnPrevious}
          onToggleFullscreen={toggleFullscreen}
          onNewSearch={handleNewSearch}
          onJumpToVerse={handleHymnJump}
          canGoNext={canGoNextHymn}
          canGoPrevious={canGoPreviousHymn}
          displayScale={displayScale}
          onDisplayScaleChange={handleDisplayScaleChange}
        />
      ) : contentMode === 'liturgy' && currentLiturgy ? (
        <LiturgyDisplay
          key={currentLiturgy.id}
          item={currentLiturgy}
          isFullscreen={isFullscreen}
          isCursorHidden={isCursorHidden}
          onToggleFullscreen={toggleFullscreen}
          onClose={handleNewSearch}
        />
      ) : contentMode === 'quick' && quickContent ? (
        <QuickDisplay
          content={quickContent}
          contentType={quickContentType}
          isFullscreen={isFullscreen}
          isCursorHidden={isCursorHidden}
          onToggleFullscreen={toggleFullscreen}
          onClose={handleNewSearch}
        />
      ) : null}

      {/* Hymn Manager Modal */}
      {showHymnManager && (
        <HymnManager
          onClose={() => setShowHymnManager(false)}
          onDisplayHymn={(hymnNumber) => {
            setShowHymnManager(false);
            handleHymnSearch(hymnNumber);
          }}
        />
      )}
    </div>
  );
}

export default App;
