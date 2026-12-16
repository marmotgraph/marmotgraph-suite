import { getJson, send } from "./http";

/**
 * Where the core keeps its configuration (user groups, space specifications, permissions, tenants and tools):
 * - DATABASE: managed through the API only
 * - PULL: applied from a git repository - the core refuses changes through the API
 * - BIDIRECTIONAL: applied from a git repository - changes through the API can be saved in it
 */
export type ConfigurationModeName = "DATABASE" | "PULL" | "BIDIRECTIONAL" | "UNKNOWN";

export interface ConfigurationMode {
  mode: ConfigurationModeName | null;
  /** If the core refuses changes of the configuration through the API. */
  readOnly: boolean;
  /** The branch of the configuration repository - null in the DATABASE mode. */
  branch: string | null;
  /** Since when there are changes which aren't saved in the repository yet (ISO instant) - null if there are none. */
  unsavedChangesSince: string | null;
}

export interface ConfigurationPushResult {
  /** The new commit - null if there was nothing to save. */
  commit: string | null;
  changes: { path: string; change: string }[];
}

/** A file of the repository a sync would change - a change made through the API which isn't synced yet. */
export interface ConfigurationPendingChange {
  /** The path of the file within the repository, e.g. "userGroups.json". */
  path: string;
  change: "ADDED" | "MODIFIED" | "DELETED";
  /** The changed lines as the hunks of a unified diff - left out for a binary file (e.g. an image). */
  diff?: string | null;
}

export interface ConfigurationSyncResult {
  /** The commit the configuration is synchronized with afterwards. */
  commit: string | null;
  /** If a new commit has been applied. */
  applied: boolean;
  /** Why the repository couldn't be checked or its commit couldn't be applied - null if it succeeded. */
  error: string | null;
}

/** The global functionality required to apply the repository right away. */
export const SYNC_CONFIGURATION = "SYNC_CONFIGURATION";

/** The global functionality required to sync the configuration to the repository. */
export const PUSH_CONFIGURATION = "PUSH_CONFIGURATION";

/** The url prefix of the configuration managed by the repository (the admin and spaces modules). */
export const CONFIGURATION_URL_PREFIX = "/api/admin/";

export function fetchConfigurationMode(accessToken: string): Promise<ConfigurationMode> {
  return getJson("/api/configuration/mode", "the configuration mode", accessToken);
}

/**
 * Syncs the configuration to the repository (BIDIRECTIONAL mode) - committed with the user as the author and a default
 * message if none is given. Rejected (409) if git can't merge the changes with the branch.
 */
export function pushConfiguration(accessToken: string, message?: string): Promise<ConfigurationPushResult> {
  return send("POST", "/api/configuration/push", "sync the configuration to the repository", accessToken, message ? { message } : {});
}

/** The changes which aren't synced to the repository yet (BIDIRECTIONAL mode) - requires PUSH_CONFIGURATION. */
export function fetchConfigurationChanges(accessToken: string): Promise<ConfigurationPendingChange[]> {
  return getJson("/api/configuration/changes", "the changes of the configuration", accessToken);
}

/**
 * Checks the repository right away and applies a new commit instead of waiting for the periodic check (PULL and
 * BIDIRECTIONAL mode) - a failure to apply it is reported in the result.
 */
export function syncConfiguration(accessToken: string): Promise<ConfigurationSyncResult> {
  return send("POST", "/api/configuration/sync", "sync the configuration with the repository", accessToken);
}

/**
 * Applies the repository again and discards the changes which aren't synced to it yet (BIDIRECTIONAL mode) - requires
 * SYNC_CONFIGURATION.
 */
export function revertConfiguration(accessToken: string): Promise<ConfigurationSyncResult> {
  return send("POST", "/api/configuration/sync?force=true", "revert the configuration to the repository", accessToken);
}

/**
 * Whether the configuration was changed through the API (by anyone, on the server) and these changes aren't synced to
 * the git repository yet - the core calls them "unsaved changes".
 */
export function hasUnsyncedChanges(mode: ConfigurationMode | undefined): boolean {
  return mode?.mode === "BIDIRECTIONAL" && !!mode.unsavedChangesSince;
}
