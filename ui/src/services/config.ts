import { selectedTenant } from "./tenantSelection";

export interface AppConfig {
  authUrl: string;
  authTokenUrl: string;
  authClientId: string;
  /** The end session endpoint of the OIDC provider - absent if it doesn't support logging out */
  authLogoutUrl?: string;
  /** The base URL of the linked MarmotGraph core */
  coreUrl: string;
  /**
   * The tenant the user works within - its customizations (e.g. the logo) are applied to the UI. It is "default"
   * unless the user switched to another one (see services/tenantSelection).
   */
  tenant: string;
  commit?: string;
}

/** The configuration as provided by the backend - the tenant is chosen by the user. */
export type BackendConfig = Omit<AppConfig, "tenant">;

/** Fallback if the response doesn't say when to try again */
const DEFAULT_RETRY_INTERVAL_S = 10;

/** Which service the suite can't reach - "core" is the MarmotGraph core behind the backend, "suite" the backend itself */
export type UnavailableService = "core" | "suite";

/** A service the suite depends on can't be reached - nothing depending on it (e.g. the login) can be offered meanwhile. */
export class ServiceUnavailableError extends Error {
  constructor(
    readonly service: UnavailableService,
    message: string,
    /** When to try again (in seconds) */
    readonly retryInterval: number,
    /** The tenant the user switched to - to show the outage in its style */
    readonly tenant?: string,
  ) {
    super(message);
    this.name = "ServiceUnavailableError";
  }
}

interface Problem {
  detail?: string;
  retryInterval?: number;
}

function retryAfter(response: Response): number {
  const seconds = Number(response.headers.get("Retry-After"));
  return seconds > 0 ? seconds : DEFAULT_RETRY_INTERVAL_S;
}

function suiteUnavailable(reason: string, retryInterval = DEFAULT_RETRY_INTERVAL_S) {
  return new ServiceUnavailableError("suite", `The suite backend is not reachable: ${reason}`, retryInterval, selectedTenant());
}

/**
 * @throws ServiceUnavailableError if the suite backend can't be reached (the request fails or is answered by a proxy
 * in its place, e.g. with 502) or if it reports the MarmotGraph core as unreachable (503 with a retry interval)
 */
export async function fetchConfig(): Promise<BackendConfig> {
  let response: Response;
  try {
    response = await fetch("/api/config", { headers: { Accept: "application/json" }, cache: "no-store" });
  } catch (e) {
    throw suiteUnavailable(e instanceof Error ? e.message : String(e));
  }
  if (response.status >= 500) {
    // The backend answers with JSON (a problem detail) - anything else comes from a proxy in front of it
    const fromBackend = response.headers.get("Content-Type")?.includes("json") ?? false;
    const problem = fromBackend ? ((await response.json().catch(() => ({}))) as Problem) : undefined;
    if (problem?.retryInterval !== undefined) {
      throw new ServiceUnavailableError(
        "core",
        problem.detail ?? "The MarmotGraph core is not reachable",
        problem.retryInterval,
        selectedTenant(),
      );
    }
    if (!fromBackend) {
      throw suiteUnavailable(`${response.status} ${response.statusText}`.trim(), retryAfter(response));
    }
    throw new Error(`Failed to load the configuration (${response.status} ${response.statusText})${problem?.detail ? `: ${problem.detail}` : ""}`);
  }
  if (!response.ok) {
    throw new Error(`Failed to load the configuration (${response.status} ${response.statusText})`);
  }
  const config = (await response.json()) as BackendConfig;
  if (!config.authUrl || !config.authTokenUrl || !config.authClientId) {
    throw new Error("The configuration is missing authentication details");
  }
  return config;
}
