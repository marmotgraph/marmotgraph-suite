import { getJson } from "./http";

/** The tenant of the core which doesn't restrict anything - the one the suite works within without a selection */
export const DEFAULT_TENANT = "default";

/** A tenant the user can switch to. */
export interface TenantOption {
  name: string;
  /** The title of the tenant - absent if it can't be read */
  title?: string;
}

/** The tenant the user switched to - kept in the browser so it applies to every request and survives a reload */
const SELECTION_STORAGE_KEY = "marmotgraph.selectedTenant";

/** The tenant the user switched to - undefined if the user works within the default tenant. */
export function selectedTenant(): string | undefined {
  try {
    return localStorage.getItem(SELECTION_STORAGE_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Remembers the tenant the user switched to - undefined to work within the default tenant again. */
export function rememberSelectedTenant(tenant: string | undefined) {
  try {
    if (tenant) {
      localStorage.setItem(SELECTION_STORAGE_KEY, tenant);
    } else {
      localStorage.removeItem(SELECTION_STORAGE_KEY);
    }
  } catch {
    // Without storage, the user stays within the default tenant
  }
}

/** The tenants the user can switch between ("default" first) - as listed to the user by the core. */
export function fetchAvailableTenants(accessToken: string): Promise<TenantOption[]> {
  return getJson("/api/tenants", "the tenants", accessToken);
}

/**
 * Switches to the tenant: everything shown so far belongs to the previous one, so the suite is loaded again - on its
 * home page since the current page (e.g. an instance) might not be part of the tenant.
 */
export function switchTenant(tenant: string) {
  const selection = tenant === DEFAULT_TENANT ? undefined : tenant;
  rememberSelectedTenant(selection);
  if (selectedTenant() !== selection) {
    // Loading the suite again would end up in the previous tenant (and possibly switch again, over and over)
    throw new Error("The portal can't be switched: the browser doesn't allow to store the selection");
  }
  window.location.assign("/");
}
