import { getJson, send } from "./http";
import { Claims } from "./permissions";

/** An identity provider of Keycloak offered on the login page of the tenant. */
export interface IdentityProvider {
  /** The alias of the identity provider in Keycloak */
  alias: string;
  /** A self-contained SVG document - the icon of Keycloak is shown without it */
  icon?: string;
}

/** What the login page of the tenant offers - presentation only, Keycloak still accepts every login of the realm. */
export interface Login {
  /** Whether the username / password form is offered - true if not set */
  localLogin?: boolean;
  /** The identity providers offered, in this order - all of the realm if not set */
  identityProviders?: IdentityProvider[];
}

/** The longest icon of an identity provider the core accepts (in characters). */
export const MAX_ICON_LENGTH = 100000;

export interface TenantDefinition {
  title?: string;
  contactEmail?: string;
  copyright?: string;
  /** How the login page offers to log in - the one of the default tenant applies without it */
  login?: Login;
  /** The claim pattern a user has to match to get the tenant listed - listed to everybody without it */
  visibility?: Claims;
}

export interface Font {
  url?: string;
  fontFamily?: string;
}

/** The colors of a tenant - grouped as in the color scheme of the core (e.g. brandColors.primary). */
export type Colors = Record<string, Record<string, string | null>>;

export interface Theme {
  font: Font;
  colors: Colors;
  customCss: string;
}

export interface Tenant extends TenantDefinition {
  name: string;
  idNamespace?: string;
  theme: Theme;
  /** The resulting stylesheet of the tenant as provided by the core (generated from its theme) */
  css?: string;
  /** true for the default tenant - the fallback for whatever another tenant doesn't define, it always covers all spaces */
  defaultTenant: boolean;
}

/** The spaces a tenant is restricted to (possibly none) - null if it covers all spaces. */
export type SpaceRestriction = string[] | null;

export interface SpaceRestrictionDetails {
  spaces: SpaceRestriction;
  /** The spaces the tenant can be restricted to - all but the private ones (which are part of every tenant) */
  assignableSpaces: string[];
}

export type TenantImage = "logo" | "background" | "favicon";

/** The images which are defined for the dark and bright mode individually */
export const MODE_SPECIFIC_IMAGES: TenantImage[] = ["logo", "background"];

/** Tenant names are used as path segment - they are restricted to a safe set of characters (as by the backend). */
export const TENANT_NAME_PATTERN = /^[A-Za-z0-9_-]+$/;

const base = (name: string) => `/api/admin/tenants/${encodeURIComponent(name)}`;

export function fetchTenantNames(accessToken: string): Promise<string[]> {
  return getJson("/api/admin/tenants", "the tenants", accessToken);
}

/** Fetches the definition and theme of the tenant - the core falls back to its defaults for anything not defined. */
export function fetchTenant(accessToken: string, name: string): Promise<Tenant> {
  return getJson(base(name), `the tenant "${name}"`, accessToken);
}

/** The definition of the tenant - to be sent along with every change of it since the core replaces it as a whole. */
export function definitionOf(tenant: Tenant): TenantDefinition {
  const { title, contactEmail, copyright, login, visibility } = tenant;
  return { title, contactEmail, copyright, login, visibility };
}

/**
 * Creates the tenant - or updates its definition if it already exists. The definition is replaced as a whole: a login
 * configuration or visibility which isn't part of it is removed (see definitionOf).
 */
export function defineTenant(accessToken: string, name: string, definition: TenantDefinition): Promise<void> {
  return send("PUT", base(name), "save the tenant", accessToken, definition);
}

/** Deletes the tenant with its theme and its space restriction - the default tenant can't be deleted. */
export function deleteTenant(accessToken: string, name: string): Promise<void> {
  return send("DELETE", base(name), "delete the tenant", accessToken);
}

export function fetchSpaceRestriction(accessToken: string, name: string): Promise<SpaceRestrictionDetails> {
  return getJson<Partial<SpaceRestrictionDetails>>(`${base(name)}/spaceRestriction`, "the space restriction", accessToken).then(
    (r) => ({ spaces: r.spaces ?? null, assignableSpaces: r.assignableSpaces ?? [] }),
  );
}

/** Restricts the tenant to the spaces (replacing the previous restriction) - or lifts the restriction for null. */
export function setSpaceRestriction(accessToken: string, name: string, spaces: SpaceRestriction): Promise<void> {
  return send("PUT", `${base(name)}/spaceRestriction`, "save the space restriction", accessToken, { spaces });
}

export function setFont(accessToken: string, name: string, font: Font): Promise<void> {
  return send("PUT", `${base(name)}/theme/font`, "save the font", accessToken, font);
}

/** Replaces the color scheme - all colors of the scheme are required. */
export function setColors(accessToken: string, name: string, colors: Colors): Promise<void> {
  return send("PUT", `${base(name)}/theme/colors`, "save the colors", accessToken, colors);
}

export function setCustomCss(accessToken: string, name: string, css: string): Promise<void> {
  return send("PUT", `${base(name)}/theme/customCss`, "save the custom CSS", accessToken, css);
}

export function uploadImage(
  accessToken: string,
  name: string,
  image: TenantImage,
  file: File,
  darkMode: boolean,
): Promise<void> {
  const form = new FormData();
  form.append("file", file);
  return send("PUT", `${base(name)}/theme/${image}?darkMode=${darkMode}`, `upload the ${image}`, accessToken, form);
}

/**
 * The url of an image of the tenant as provided (publicly) by the core - the version allows to bypass the cache of
 * the browser after an upload.
 */
export function imageUrl(coreUrl: string, name: string, image: TenantImage, darkMode: boolean, version?: number): string {
  const params = new URLSearchParams();
  if (version !== undefined) {
    params.set("v", String(version));
  }
  if (MODE_SPECIFIC_IMAGES.includes(image)) {
    params.set("darkMode", String(darkMode));
  }
  const query = params.toString();
  return `${themeUrl(coreUrl, name)}/${image}${query ? `?${query}` : ""}`;
}

/** The url of the stylesheet of the tenant as provided (publicly) by the core - generated from its theme. */
export function stylesheetUrl(coreUrl: string, name: string): string {
  return `${themeUrl(coreUrl, name)}/css`;
}

function themeUrl(coreUrl: string, name: string): string {
  return `${coreUrl.replace(/\/+$/, "")}/v4/tenants/${encodeURIComponent(name)}/theme`;
}

const STYLESHEET_ID = "tenant-stylesheet";

/**
 * Applies the stylesheet of the tenant to the page. It is added at the end of the head so it takes precedence over the
 * styles of the UI. The page isn't blocked while it loads - if the core can't provide it, the default styles remain.
 */
export function applyTenantStylesheet(coreUrl: string, name: string) {
  let link = document.getElementById(STYLESHEET_ID) as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement("link");
    link.id = STYLESHEET_ID;
    link.rel = "stylesheet";
    document.head.appendChild(link);
  }
  link.href = stylesheetUrl(coreUrl, name);
}
