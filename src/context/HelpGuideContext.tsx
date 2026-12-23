import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import type { GuideSectionKey } from '../config/helpGuides';

interface HelpGuideContextValue {
  readonly hintsEnabled: boolean;
  readonly toggleHints: () => void;
  readonly setHintsEnabled: (enabled: boolean) => void;
  readonly drawerOpen: boolean;
  readonly activeSection: GuideSectionKey;
  readonly drawerSection: GuideSectionKey;
  readonly openGuide: (section?: GuideSectionKey) => void;
  readonly closeGuide: () => void;
  readonly setDrawerSection: (section: GuideSectionKey) => void;
}

const HelpGuideContext = createContext<HelpGuideContextValue | null>(null);

interface HelpGuideProviderProps {
  readonly activeTab: GuideSectionKey;
  readonly children: ReactNode;
}

/**
 * In-memory contextual guide state. Intentionally avoids localStorage so
 * client storage keeps strictly to the existing theme/color-mode allowlist.
 */
export function HelpGuideProvider({ activeTab, children }: HelpGuideProviderProps) {
  const [hintsEnabled, setHintsEnabled] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerSection, setDrawerSection] = useState<GuideSectionKey>(activeTab);

  const toggleHints = useCallback(() => {
    setHintsEnabled((prev) => !prev);
  }, []);

  const openGuide = useCallback(
    (section?: GuideSectionKey) => {
      setDrawerSection(section ?? activeTab);
      setDrawerOpen(true);
    },
    [activeTab],
  );

  const closeGuide = useCallback(() => {
    setDrawerOpen(false);
  }, []);

  return (
    <HelpGuideContext.Provider
      value={{
        hintsEnabled,
        toggleHints,
        setHintsEnabled,
        drawerOpen,
        activeSection: activeTab,
        drawerSection,
        openGuide,
        closeGuide,
        setDrawerSection,
      }}
    >
      {children}
    </HelpGuideContext.Provider>
  );
}

export function useHelpGuide(): HelpGuideContextValue {
  const ctx = useContext(HelpGuideContext);
  if (ctx === null) {
    throw new Error('useHelpGuide must be used within a HelpGuideProvider');
  }
  return ctx;
}
