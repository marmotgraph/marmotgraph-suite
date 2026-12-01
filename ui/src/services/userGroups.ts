import { getJson, send } from "./http";

/** A claim pattern - matched against the user information of the identity provider. */
export type Claims = Record<string, unknown>;

/**
 * A user group: a reusable claim pattern which the roles, the tools and the visibility of the tenants are assigned to.
 * Changing its claims applies right away to everything it is assigned to.
 */
export interface UserGroup {
  id: string;
  name: string;
  description?: string | null;
  claims: Claims;
}

export interface UserGroupSpecification {
  name: string;
  description?: string;
  claims: Claims;
}

/** The claims matching every authenticated user */
export const EVERY_AUTHENTICATED_USER: Claims = { authenticated: true };

/** Whether the claims match every authenticated user (see EVERY_AUTHENTICATED_USER). */
export function isEveryAuthenticatedUser(claims: Claims | undefined | null): boolean {
  return !!claims && Object.keys(claims).length === 1 && claims.authenticated === true;
}

/** The global functionality required to define user groups. */
export const DEFINE_USER_GROUPS = "DEFINE_USER_GROUPS";

const base = "/api/admin/userGroups";

/** All user groups - sorted by name. */
export function fetchUserGroups(accessToken: string): Promise<UserGroup[]> {
  return getJson(base, "the user groups", accessToken);
}

/** Creates the user group - or replaces its definition if an id is given. */
export function saveUserGroup(accessToken: string, specification: UserGroupSpecification, id?: string): Promise<UserGroup> {
  return id
    ? send("PUT", `${base}/${encodeURIComponent(id)}`, "save the user group", accessToken, specification)
    : send("POST", base, "create the user group", accessToken, specification);
}

/** Removes the user group - the core rejects it as long as it is assigned to a role, a tool or a tenant. */
export function deleteUserGroup(accessToken: string, id: string): Promise<void> {
  return send("DELETE", `${base}/${encodeURIComponent(id)}`, "delete the user group", accessToken);
}

/** Parses the JSON of the claims - it has to be a non-empty object. */
export function parseClaims(json: string): { claims?: Claims; error?: string } {
  if (!json.trim()) {
    return { error: "The claims are required" };
  }
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return { error: "The claims have to be a JSON object" };
    }
    if (Object.keys(parsed).length === 0) {
      return { error: "The claims must not be empty" };
    }
    return { claims: parsed as Claims };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** Sorts the ids of user groups by the names of the groups - unknown ones last. */
export function sortByName(ids: string[], groups: UserGroup[] | undefined): string[] {
  const names = new Map((groups ?? []).map((g) => [g.id, g.name]));
  return [...ids].sort((a, b) => (names.get(a) ?? "￿" + a).localeCompare(names.get(b) ?? "￿" + b));
}
