import React, { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { AppConfig, ServiceUnavailableError, fetchConfig } from "../services/config";
import { applyTenantFavicon, applyTenantStylesheet, applyTenantTitle } from "../services/tenants";
import { setRequestTenant } from "../services/http";
import { DEFAULT_TENANT, selectedTenant } from "../services/tenantSelection";
import StartupStatus from "../components/StartupStatus";
import Outage from "../components/Outage";

const ConfigContext = createContext<AppConfig | undefined>(undefined);

/**
 * Loads the configuration from the server and only renders its children once it is available. While the suite backend
 * or the MarmotGraph core is unreachable, the outage page is shown instead - nothing depending on them (e.g. the login)
 * is rendered.
 */
export function ConfigProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [config, setConfig] = useState<AppConfig>();
  const [error, setError] = useState<string>();
  const [outage, setOutage] = useState<ServiceUnavailableError>();
  const [checking, setChecking] = useState(true);

  const load = useCallback(() => {
    // The outage page stays while the connection is checked again
    setError(undefined);
    setChecking(true);
    // The tenant the user switched to (if any) - for the requests and the style
    const selected = selectedTenant();
    // The suite serves the stylesheet even while the core is unreachable (the last known one) - the outage page is
    // styled with it as well
    const stylesheet = applyTenantStylesheet(selected ?? DEFAULT_TENANT);
    applyTenantFavicon(selected ?? DEFAULT_TENANT);
    // Until the user is logged in (e.g. on the login page) - the title of the tenant applies afterwards
    void applyTenantTitle(DEFAULT_TENANT);
    fetchConfig()
      .then(async (backend) => {
        setRequestTenant(selected);
        const loaded: AppConfig = { ...backend, tenant: selected ?? DEFAULT_TENANT };
        // The theme of the tenant is applied before the UI is shown
        await stylesheet;
        setOutage(undefined);
        setConfig(loaded);
      })
      .catch(async (e: Error) => {
        if (e instanceof ServiceUnavailableError) {
          await stylesheet;
          setOutage(e);
        } else {
          setOutage(undefined);
          setError(e.message);
        }
      })
      .finally(() => setChecking(false));
  }, []);

  useEffect(load, [load]);

  if (outage) {
    return <Outage outage={outage} checking={checking} onRetry={load} />;
  }
  if (error) {
    return <StartupStatus error={error} onRetry={load} />;
  }
  if (!config) {
    return <StartupStatus message="Loading configuration..." />;
  }
  return <ConfigContext.Provider value={config}>{children}</ConfigContext.Provider>;
}

export function useConfig() {
  const context = useContext(ConfigContext);
  if (!context) {
    throw new Error("useConfig must be used within a ConfigProvider");
  }
  return context;
}

/** The configuration if it is loaded - for components also shown without it (e.g. the footer on the outage page) */
export function useOptionalConfig(): AppConfig | undefined {
  return useContext(ConfigContext);
}
