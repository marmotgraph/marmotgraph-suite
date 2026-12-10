import React, { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "./AuthContext";
import { onModification } from "../services/http";
import { CONFIGURATION_URL_PREFIX, ConfigurationMode, fetchConfigurationMode } from "../services/configuration";

/** How often the mode is reloaded - e.g. to notice changes of other administrators which aren't saved yet. */
const REFRESH_INTERVAL = 60_000;

interface ConfigurationModeState {
  /** Undefined until it is loaded (and if loading failed - nothing is restricted then, the core still guards). */
  mode?: ConfigurationMode;
  /** If the configuration is applied from a git repository only and can't be changed through the UI. */
  readOnly: boolean;
  refresh: () => void;
}

const ConfigurationModeContext = createContext<ConfigurationModeState>({ readOnly: false, refresh: () => undefined });

/**
 * Keeps track of where the core keeps its configuration (see ConfigurationMode) - reloaded periodically, when the
 * window gets the focus and after every change of the configuration made in this application.
 */
export function ConfigurationModeProvider({ children }: Readonly<{ children: ReactNode }>) {
  const { getAccessToken } = useAuth();
  const [mode, setMode] = useState<ConfigurationMode>();

  const refresh = useCallback(() => {
    getAccessToken()
      .then(fetchConfigurationMode)
      .then(setMode)
      .catch((e: unknown) => console.warn("Failed to load the configuration mode", e));
  }, [getAccessToken]);

  useEffect(() => {
    refresh();
    const interval = window.setInterval(refresh, REFRESH_INTERVAL);
    window.addEventListener("focus", refresh);
    const removeListener = onModification((_method, url) => {
      if (url.startsWith(CONFIGURATION_URL_PREFIX)) {
        refresh();
      }
    });
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      removeListener();
    };
  }, [refresh]);

  const value = useMemo(() => ({ mode, readOnly: !!mode?.readOnly, refresh }), [mode, refresh]);
  return <ConfigurationModeContext.Provider value={value}>{children}</ConfigurationModeContext.Provider>;
}

/** Provides a fixed state - for tests of the components using it. */
export const ConfigurationModeContextForTests = ConfigurationModeContext.Provider;

export function useConfigurationMode(): ConfigurationModeState {
  return useContext(ConfigurationModeContext);
}
