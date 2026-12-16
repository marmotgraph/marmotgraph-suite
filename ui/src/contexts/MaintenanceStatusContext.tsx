import React, { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthContext";
import { useGlobalFunctionalities } from "../hooks/useGlobalFunctionalities";
import { fetchMaintenanceStatus, MaintenanceActivity, MaintenanceStatus, runnableActivities, runningActivities } from "../services/maintenance";

/** How often the status is reloaded - often while an activity runs, rarely otherwise (e.g. one started elsewhere). */
export const MAINTENANCE_POLL_INTERVAL = { running: 3000, idle: 30000 };

interface MaintenanceStatusState {
  /**
   * Undefined until loaded (or if it never could be). Every user gets the status of the reindexing (it blocks the
   * changes of instances) - the ones of the other activities only if they may run them.
   */
  status?: MaintenanceStatus;
  /** The activities the user may run - and follow in detail. */
  runnable: MaintenanceActivity[];
  /** Why the status couldn't be loaded - the last known status is kept meanwhile. */
  error?: string;
  /** Reloads the status right away - e.g. after starting an activity. */
  refresh: () => void;
}

const MaintenanceStatusContext = createContext<MaintenanceStatusState>({ runnable: [], refresh: () => undefined });

/**
 * Keeps track of the background activities on the graph (validation, inference, reindexing) - so the users who may run
 * them see from everywhere in the suite that one of them is running, and everyone that the graph is reindexed.
 */
export function MaintenanceStatusProvider({ children }: Readonly<{ children: ReactNode }>) {
  const { getAccessToken } = useAuth();
  const functionalities = useGlobalFunctionalities();
  const runnableKey = runnableActivities(functionalities).join(",");
  const runnable = useMemo(() => (runnableKey ? (runnableKey.split(",") as MaintenanceActivity[]) : []), [runnableKey]);
  const [status, setStatus] = useState<MaintenanceStatus>();
  const [error, setError] = useState<string>();
  const pollRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = () => {
      clearTimeout(timer);
      getAccessToken()
        .then(fetchMaintenanceStatus)
        .then((s) => {
          if (current) {
            setStatus(s);
            setError(undefined);
            timer = setTimeout(poll, runningActivities(s).length > 0 ? MAINTENANCE_POLL_INTERVAL.running : MAINTENANCE_POLL_INTERVAL.idle);
          }
        })
        .catch((e: Error) => {
          console.warn("Failed to load the status of the maintenance", e);
          if (current) {
            setError(e.message);
            timer = setTimeout(poll, MAINTENANCE_POLL_INTERVAL.idle);
          }
        });
    };
    pollRef.current = poll;
    poll();
    window.addEventListener("focus", poll);
    return () => {
      current = false;
      clearTimeout(timer);
      window.removeEventListener("focus", poll);
      pollRef.current = () => undefined;
    };
  }, [getAccessToken]);

  const refresh = useCallback(() => pollRef.current(), []);
  const value = useMemo(() => ({ status, error, runnable, refresh }), [status, error, runnable, refresh]);
  return <MaintenanceStatusContext.Provider value={value}>{children}</MaintenanceStatusContext.Provider>;
}

/** Provides a fixed state - for tests of the components using it. */
export const MaintenanceStatusContextForTests = MaintenanceStatusContext.Provider;

export function useMaintenanceStatus(): MaintenanceStatusState {
  return useContext(MaintenanceStatusContext);
}
