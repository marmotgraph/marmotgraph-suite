import { send } from "./http";

/** How the error was caught - by the error boundary while rendering, or as uncaught error / rejected promise. */
export type ClientErrorSource = "render" | "error" | "unhandledrejection";

/** An error which occurred in the UI - logged by the backend next to its own log (see ClientErrors.java). */
export interface ClientError {
  source: ClientErrorSource;
  message: string;
  /** The stack trace as reported by the browser (minified) */
  stack?: string;
  /** The components rendered when the error occurred - for "render" only */
  componentStack?: string;
  /** The page the user was on */
  url: string;
  /** The commit of the deployed suite */
  commit?: string;
}

/** What's needed to report errors - available once the user is logged in. */
export interface ClientErrorReporting {
  getAccessToken: () => Promise<string>;
  /** The commit of the deployed suite */
  commit?: string;
}

let reporting: ClientErrorReporting | undefined;

/**
 * Enables reporting the errors (see reportClientError). Errors which occur before (e.g. while the configuration is
 * loaded) can't be reported, since the backend accepts reports of users only.
 */
export function enableClientErrorReporting(enabled: ClientErrorReporting) {
  reporting = enabled;
}

/** The commit of the deployed suite - undefined as long as it isn't known (see enableClientErrorReporting). */
export function clientErrorCommit(): string | undefined {
  return reporting?.commit;
}

/** The errors reported already - the same error (e.g. re-thrown on every render) is reported only once. */
const reported = new Map<string, Promise<string | undefined>>();

/** Turns whatever was thrown into a message and stack trace. */
export function describeThrown(thrown: unknown): { message: string; stack?: string } {
  if (thrown instanceof Error) {
    return { message: `${thrown.name}: ${thrown.message}`, stack: thrown.stack };
  }
  try {
    return { message: typeof thrown === "string" ? thrown : JSON.stringify(thrown) ?? String(thrown) };
  } catch {
    return { message: String(thrown) };
  }
}

/**
 * Sends the error to the backend, which logs it.
 *
 * @returns the id the error is logged with - undefined if it couldn't be reported (e.g. the backend can't be reached
 * or reporting isn't enabled yet)
 */
export function reportClientError(error: ClientError): Promise<string | undefined> {
  const current = reporting;
  if (!current) {
    return Promise.resolve(undefined);
  }
  const key = `${error.message}\n${error.stack ?? ""}`;
  let report = reported.get(key);
  if (!report) {
    report = current
      .getAccessToken()
      .then((accessToken) =>
        send<{ id: string }>("POST", "/api/client-errors", "report the error", accessToken, { ...error, commit: current.commit }),
      )
      .then(
        (receipt) => receipt?.id,
        () => {
          // Tried again with the next occurrence - the report may have failed for a temporary reason
          reported.delete(key);
          return undefined;
        },
      );
    reported.set(key, report);
  }
  return report;
}

/** The error as plain text - for the user to copy into a message to support. */
export function formatClientError(error: ClientError, id: string | undefined, occurredAt: Date): string {
  return [
    id && `Reference: ${id}`,
    `Page: ${error.url}`,
    error.commit && `Version: ${error.commit}`,
    `Time: ${occurredAt.toISOString()}`,
    "",
    error.message,
    error.stack,
    error.componentStack && `Components:${error.componentStack}`,
  ]
    .filter((line): line is string => typeof line === "string")
    .join("\n");
}
