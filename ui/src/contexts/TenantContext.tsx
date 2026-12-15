import React, { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { useAuth } from "./AuthContext";
import { useConfig } from "./ConfigContext";
import {
  fetchAvailableTenants,
  rememberSelectedTenant,
  selectedTenant,
  switchTenant,
  TenantOption,
} from "../services/tenantSelection";
import { setRequestTenant } from "../services/http";
import { tabTitle } from "../services/tenants";
import StartupStatus from "../components/StartupStatus";
import NoPortal from "../components/NoPortal";

const TenantContext = createContext<TenantOption[] | undefined>(undefined);

/**
 * Loads the tenants listed to the user and only renders its children within one of them. A user without any tenant
 * isn't set up to see anything - the "no portal" page is shown instead of the suite. If the current tenant isn't listed
 * to the user (e.g. the one switched to was withdrawn, or the user doesn't see "default"), the first listed one is
 * switched to. Without any selection yet, the first listed one is selected as well - so the tenant is always sent.
 */
export function TenantProvider({ children }: Readonly<{ children: ReactNode }>) {
  const { getAccessToken } = useAuth();
  const { tenant } = useConfig();
  const [tenants, setTenants] = useState<TenantOption[]>();
  const [error, setError] = useState<string>();

  const load = useCallback(() => {
    let active = true;
    setError(undefined);
    setTenants(undefined);
    getAccessToken()
      .then(fetchAvailableTenants)
      .then((listed) => {
        if (!active) {
          return;
        }
        if (listed.length > 0 && !listed.some((t) => t.name === tenant)) {
          // The suite is loaded again - the page stays on "Loading portals..." meanwhile
          switchTenant(listed[0].name);
          return;
        }
        if (listed.length > 0 && selectedTenant() === undefined) {
          if (listed[0].name !== tenant) {
            switchTenant(listed[0].name);
            return;
          }
          // Already within it - it only needs to be remembered and sent from now on
          rememberSelectedTenant(tenant);
          setRequestTenant(tenant);
        }
        setTenants(listed);
      })
      .catch((e: unknown) => active && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      active = false;
    };
  }, [getAccessToken, tenant]);

  useEffect(load, [load]);

  // The browser tab is named after the title of the current tenant (its name if it has none)
  const tenantTitle = tenants?.find((t) => t.name === tenant)?.title || tenant;
  useEffect(() => {
    document.title = tabTitle(tenantTitle);
  }, [tenantTitle]);

  if (error) {
    return <StartupStatus error={error} onRetry={load} />;
  }
  if (!tenants) {
    return <StartupStatus message="Loading portals..." />;
  }
  if (tenants.length === 0) {
    return <NoPortal onRetry={load} />;
  }
  return <TenantContext.Provider value={tenants}>{children}</TenantContext.Provider>;
}

/** The tenants listed to the user ("default" first, if listed) - the current one is always among them. */
export function useAvailableTenants() {
  const context = useContext(TenantContext);
  if (!context) {
    throw new Error("useAvailableTenants must be used within a TenantProvider");
  }
  return context;
}
