import { getJson, send } from "./http";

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
  /** The ids of the user groups whose users get the tenant listed - listed to everybody without it */
  visibility?: string[];
}

export interface Font {
  url?: string;
  fontFamily?: string;
}

/**
 * The theme variables of a tenant (the --mg-* CSS variables the UI is styled with) - grouped by the kind of their
 * value as by the core: "colors" holds CSS colors, "sizes" CSS lengths. Later versions of the core may add variables
 * and groups.
 */
export type ThemeVariables = Record<string, Record<string, string>>;

/** The groups of theme variables whose values are CSS colors */
export const COLOR_GROUP = "colors";

export interface Theme {
  font: Font;
  /** The theme variables the tenant overrides itself - the others are inherited */
  variables: ThemeVariables;
  customCss: string;
}

export interface Tenant extends TenantDefinition {
  name: string;
  idNamespace?: string;
  theme: Theme;
  /** All theme variables with the values which apply - the own ones, the ones of the default tenant and the built-in ones */
  resolvedVariables?: ThemeVariables;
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

export type TenantImage = "logo" | "favicon";

/** The images which are defined for the dark and bright mode individually */
export const MODE_SPECIFIC_IMAGES: TenantImage[] = ["logo"];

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

/** Replaces the theme variables the tenant overrides - the ones which aren't set are inherited. */
export function setThemeVariables(accessToken: string, name: string, variables: ThemeVariables): Promise<void> {
  return send("PUT", `${base(name)}/theme/variables`, "save the theme variables", accessToken, variables);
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
 * The url of an image of the tenant - served by the suite, which caches the ones of the core (so they remain while the
 * core is unreachable). The version allows to bypass the cache of the browser after an upload.
 */
export function imageUrl(name: string, image: TenantImage, darkMode: boolean, version?: number): string {
  const params = new URLSearchParams();
  if (version !== undefined) {
    params.set("v", String(version));
  }
  if (MODE_SPECIFIC_IMAGES.includes(image)) {
    params.set("darkMode", String(darkMode));
  }
  const query = params.toString();
  return `${themeUrl(name)}/${image}${query ? `?${query}` : ""}`;
}

/**
 * The url of the stylesheet of the tenant - generated by the core from its theme and served by the suite, which keeps
 * the last known one while the core is unreachable.
 */
export function stylesheetUrl(name: string): string {
  return `${themeUrl(name)}/css`;
}

function themeUrl(name: string): string {
  return `/api/tenants/${encodeURIComponent(name)}/theme`;
}

const STYLESHEET_ID = "tenant-stylesheet";

/**
 * Applies the stylesheet of the tenant to the page - it defines the variables (--mg-*) the UI is styled with, the UI
 * doesn't have values of its own. It is added at the end of the head so it takes precedence over the styles of the UI.
 * Resolves once it is loaded (or failed to load) so the UI isn't shown unstyled first. Never rejects.
 */
export function applyTenantStylesheet(name: string): Promise<void> {
  let link = document.getElementById(STYLESHEET_ID) as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement("link");
    link.id = STYLESHEET_ID;
    link.rel = "stylesheet";
    document.head.appendChild(link);
  }
  const href = stylesheetUrl(name);
  if (link.getAttribute("href") === href && link.sheet) {
    return Promise.resolve();
  }
  const element = link;
  return new Promise((resolve) => {
    const done = () => {
      element.removeEventListener("load", done);
      element.removeEventListener("error", done);
      resolve();
    };
    element.addEventListener("load", done);
    element.addEventListener("error", done);
    element.setAttribute("href", href);
  });
}

/**
 * Applies the favicon of the tenant to the browser tab - in place of the one of the suite. It is probed first so the one
 * of the suite stays if the tenant has none (or it can't be loaded).
 */
export function applyTenantFavicon(name: string) {
  const href = imageUrl(name, "favicon", false);
  const probe = new Image();
  probe.onload = () => {
    let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    // The type of the favicon of the suite (SVG) doesn't necessarily apply to the one of the tenant
    link.removeAttribute("type");
    link.href = href;
  };
  probe.src = href;
}

/** The title of the browser tab within the tenant */
export function tabTitle(tenantTitle: string): string {
  return `${tenantTitle} KG Suite`;
}

/**
 * Names the browser tab after the title of the tenant until the user is logged in (and the title of the tenant worked
 * within applies, see TenantProvider) - the page has no title of its own so no other one is shown meanwhile. Never
 * rejects: the tab remains without title if the tenant has none or it can't be loaded.
 */
export function applyTenantTitle(name: string): Promise<void> {
  return fetchTenantText(name, "title").then((title) => {
    // The title of the tenant worked within might already apply
    if (title && !document.title) {
      document.title = tabTitle(title);
    }
  });
}

/**
 * The copyright notice of the tenant (the one of the default tenant if it has none) - public, so it is shown before the
 * login and while the core is unreachable as well. Undefined if there is none or it can't be loaded. Never rejects.
 */
export function fetchTenantCopyright(name: string): Promise<string | undefined> {
  return fetchTenantText(name, "copyright");
}

/**
 * The title of the tenant as cached by the suite - so it is available before the login and while the core is
 * unreachable as well. Undefined if there is none or it can't be loaded. Never rejects.
 */
export function fetchTenantTitle(name: string): Promise<string | undefined> {
  return fetchTenantText(name, "title");
}

/** A text of the public definition of the tenant as cached by the suite - undefined if there is none. Never rejects. */
function fetchTenantText(name: string, text: "title" | "copyright"): Promise<string | undefined> {
  return fetch(`${themeUrl(name)}/${text}`)
    .then((response) => (response.ok ? response.text() : undefined))
    .catch(() => undefined);
}
