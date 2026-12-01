import { getJson, send } from "./http";

/** The user groups whose users are granted a role - globally if no space is defined. */
export interface RoleDefinition {
  space?: string | null;
  role: string;
  /** The ids of the user groups (sorted by their name) - empty if the role isn't assigned */
  userGroups: string[];
}

/** Fetches the assigned roles - sorted by space (global first) and role. */
export function fetchRoleDefinitions(accessToken: string): Promise<RoleDefinition[]> {
  return getJson("/api/admin/permissions", "the permissions", accessToken);
}

/** Fetches the roles user groups can be assigned to (in the order of the core). */
export function fetchRoles(accessToken: string): Promise<string[]> {
  return getJson("/api/admin/permissions/roles", "the roles", accessToken);
}

/**
 * Assigns the role of the space (globally if there is no space) to the user groups - or removes them from it if remove
 * is set. The role is returned with all of its remaining user groups.
 */
export function updateRoleDefinition(
  accessToken: string,
  role: string,
  space: string | null | undefined,
  userGroups: string[],
  remove: boolean,
): Promise<RoleDefinition> {
  const params = new URLSearchParams({ remove: String(remove) });
  if (space) {
    params.set("space", space);
  }
  return send(
    "PATCH",
    `/api/admin/permissions/${encodeURIComponent(role)}?${params}`,
    remove ? "remove the user group" : "assign the role",
    accessToken,
    { userGroups },
  );
}
