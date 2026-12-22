import { InstanceSummary, InstanceValidation, LinkedInstance, ReleaseStatus } from "../modules/editor/editorMockData";
import { getJson, send } from "./http";

/** The kinds of fields as provided by the backend (translated from the widgets defined for the properties of the type). */
export type FieldKind =
  | "TEXT"
  | "TEXTAREA"
  | "TEXTS"
  | "NUMBER"
  | "DATE"
  | "DATETIME"
  | "TIME"
  | "COLOR"
  | "CHECKBOX"
  | "LINK"
  | "LINKS"
  | "NESTED"
  | "SINGLE_NESTED"
  | "UNSUPPORTED";

/**
 * A field of an instance - the value is in the shape required by its kind (e.g. string[] for TEXTS, LinkedInstance[] for LINKS,
 * EmbeddedInstance[] for NESTED, an EmbeddedInstance for SINGLE_NESTED).
 */
export interface InstanceField {
  identifier: string;
  label: string;
  kind: FieldKind;
  value?: unknown;
  required: boolean;
  readOnly: boolean;
  tooltip?: string;
  /** The types (identifiers) the field can link to - or embed (for the nested fields) */
  targetTypes?: string[];
  /** Whether the instances of the type are named by the field (it is shown first) */
  labelProperty?: boolean;
}

/**
 * The property holding the identifiers of an instance - it is no field. Its values are sent like a field (as a list
 * of strings) but they can only be added: the backend keeps the stored ones.
 */
export const IDENTIFIER = "http://schema.org/identifier";

/**
 * An instance embedded in another one (the value of a nested field) - with the fields of its type, which hold its
 * values. It is sent back as is when saved (only the type and the identifiers and values of the fields are considered).
 */
export interface EmbeddedInstance {
  /** The identifier of the type */
  type: string;
  /** The name of the type */
  typeLabel: string;
  typeColor?: string;
  fields: InstanceField[];
}

/** A user who contributed a value to a field - the name falls back to the username. */
export interface AlternativeContributor {
  username: string;
  name: string;
}

/** A value contributed to a field and the users who contributed it. */
export interface FieldAlternative {
  /** The value in the shape required by the kind of the field - the targets of links are not looked up (only their identifier is known) */
  value?: unknown;
  /** The contribution as is - if it can't be provided in the shape of the field */
  text?: string;
  /** Whether it is the current value of the field */
  selected: boolean;
  users: AlternativeContributor[];
}

/** A single instance as shown in its detail view. */
export interface InstanceDetail {
  instanceId: string;
  /** The name of the type */
  type: string;
  /** The identifier of the type - not available for new instances */
  typeIdentifier?: string;
  typeDescription?: string;
  typeColor?: string;
  instanceName: string;
  space: string;
  permissions: string;
  releaseStatus: ReleaseStatus;
  /** Whether the current user has contributed to the instance */
  contributed?: boolean;
  /** Whether the current user has flagged the instance as favorite */
  favorite?: boolean;
  /** The fields in the order they are to be shown - not available for new instances (yet) */
  fields?: InstanceField[];
  /** The identifiers of the instance (the values of the IDENTIFIER) */
  identifiers?: string[];
  /** The instances linked by the fields (labeled with the field they are linked by) */
  directLinks?: LinkedInstance[];
  /** The results of the last validation per validation schema of the type - with their errors */
  validation?: InstanceValidation[];
  /** The values contributed to the fields - by the identifier of the field (the current value first) */
  alternatives?: Record<string, FieldAlternative[]>;
}

/** An instance linking to another one - its type is given by the group it is listed in. */
export type IncomingLink = Pick<
  LinkedInstance,
  | "instanceId"
  | "instanceName"
  | "space"
  | "linkStatus"
  | "hasDirectLinks"
  | "hasReverseLinks"
  | "isDraft"
  | "isNew"
>;

/** The instances of a type linking to an instance - more of them can be loaded with the nextMarker if there is one. */
export interface IncomingLinksOfType {
  /** The identifier of the type */
  typeIdentifier: string;
  /** The name of the type */
  type: string;
  typeColor?: string;
  links: IncomingLink[];
  /** The number of instances of this type linking to the instance (if known) */
  total?: number;
  nextMarker?: string;
}

/** The instances linking to an instance by a property - grouped by their type. */
export interface IncomingLinks {
  property: string;
  /** Describes the property from the perspective of the linked instance (e.g. "Is language of") */
  label: string;
  types: IncomingLinksOfType[];
}

/** The number of incoming links loaded at once (per property and type). Same step as the outgoing list. */
export const INCOMING_LINKS_PAGE_SIZE = 5;

/** The attribute the instances are sorted by by the core - by name if not specified */
export type InstanceSortBy = "TYPE" | "NAME" | "LAST_MODIFICATION";
export type InstanceSortDirection = "ASC" | "DESC";

export interface InstanceQuery {
  /** Restricts the instances to those whose label matches the term */
  search?: string;
  /** Restricts the instances to those of any of the given types (identifiers) */
  types?: string[];
  /** Restricts the instances to those in any of the given spaces */
  spaces?: string[];
  /** Restricts the instances to the favorites of the user */
  favorites?: boolean;
  /** Restricts the instances to those the user has contributed to */
  contributed?: boolean;
  /** Restricts the instances to those with any of the given release statuses */
  releaseStatuses?: ReleaseStatus[];
  /** The attribute the instances are sorted by - by name if not specified */
  sortBy?: InstanceSortBy;
  /** The direction of the sorting - ascending if not specified */
  sortDirection?: InstanceSortDirection;
  /** The nextMarker of the previous page - the first page is loaded if not specified */
  marker?: string;
}

/** A page of the instances matching a query - with the total number of matching instances (if known). */
export interface InstanceList {
  instances: InstanceSummary[];
  total?: number;
  /** Loads the following page (see {@link InstanceQuery.marker}) - not provided if there are no more instances */
  nextMarker?: string;
}

/** Fetches the instances shown in the editor - the restrictions of the query are applied by the backend. */
export function fetchInstances(
  accessToken: string,
  { search, types = [], spaces = [], favorites = false, contributed = false, releaseStatuses = [], sortBy, sortDirection, marker }: InstanceQuery = {},
): Promise<InstanceList> {
  const params = new URLSearchParams();
  if (search?.trim()) {
    params.set("search", search.trim());
  }
  types.forEach((type) => params.append("type", type));
  spaces.forEach((space) => params.append("space", space));
  if (favorites) {
    params.set("favorites", "true");
  }
  if (contributed) {
    params.set("contributed", "true");
  }
  releaseStatuses.forEach((releaseStatus) => params.append("releaseStatus", releaseStatus));
  if (sortBy) {
    params.set("sortBy", sortBy);
  }
  if (sortDirection) {
    params.set("sortDirection", sortDirection);
  }
  if (marker) {
    params.set("marker", marker);
  }
  const query = params.toString() ? `?${params}` : "";
  return getJson(`/api/instances${query}`, "the instances", accessToken);
}

/** Deletes an instance. A released instance is also removed from search. */
export function deleteInstance(
  accessToken: string,
  instanceId: string,
): Promise<void> {
  return send(
    "DELETE",
    `/api/instances/${encodeURIComponent(instanceId)}`,
    "delete the instance",
    accessToken,
  );
}

/** The outcome of a batch for a single instance - the error is only provided if it failed. */
export interface BatchItemOutcome {
  instanceId: string;
  succeeded: boolean;
  /** The status code the core rejected the instance with (if known) */
  code?: number;
  error?: string;
}

/** The outcome of a batch - the instances succeed or fail on their own. */
export interface BatchOutcome {
  succeeded: number;
  failed: number;
  /** The outcome per instance, in the order the instances were sent */
  items: BatchItemOutcome[];
}

/**
 * Carries out an operation on several instances at once (processed set-based by the core). The request is rejected as
 * a whole if the user isn't allowed to carry out the operation on a single one of the instances.
 */
function sendBatch(
  operation: "delete" | "release" | "unrelease",
  accessToken: string,
  instanceIds: string[],
): Promise<BatchOutcome> {
  return send(
    "POST",
    `/api/instances/batch/${operation}`,
    `${operation} the instances`,
    accessToken,
    instanceIds,
  );
}

/** Deletes the instances. Released instances are unreleased first, so they are also removed from search. */
export function batchDelete(
  accessToken: string,
  instanceIds: string[],
): Promise<BatchOutcome> {
  return sendBatch("delete", accessToken, instanceIds);
}

/** Releases the current state of the instances. */
export function batchRelease(
  accessToken: string,
  instanceIds: string[],
): Promise<BatchOutcome> {
  return sendBatch("release", accessToken, instanceIds);
}

/** Removes the released versions of the instances. */
export function batchUnrelease(
  accessToken: string,
  instanceIds: string[],
): Promise<BatchOutcome> {
  return sendBatch("unrelease", accessToken, instanceIds);
}

/** Fetches a single instance (by its uuid) for the detail view. */
export function fetchInstance(
  accessToken: string,
  instanceId: string,
): Promise<InstanceDetail> {
  return getJson(
    `/api/instances/${encodeURIComponent(instanceId)}`,
    "the instance",
    accessToken,
  );
}

/**
 * Updates the given fields of an instance (by their identifier, in the shape of their kind) - the other fields are kept
 * as they are. The instance as stored by the core is returned.
 */
export function updateInstance(
  accessToken: string,
  instanceId: string,
  changes: Record<string, unknown>,
): Promise<InstanceDetail> {
  return send(
    "PATCH",
    `/api/instances/${encodeURIComponent(instanceId)}`,
    "save the instance",
    accessToken,
    changes,
  );
}

/**
 * Moves an instance to another space. The core rejects it when the instance is released, or when the user may not
 * edit the instance or create instances in the target space.
 */
export function moveInstance(
  accessToken: string,
  instanceId: string,
  space: string,
): Promise<InstanceDetail> {
  return send(
    "PUT",
    `/api/instances/${encodeURIComponent(instanceId)}/space`,
    "move the instance",
    accessToken,
    { space },
  );
}

/**
 * Removes a stored identifier of an instance - the core rejects it (409) if a relation targets the identifier. The
 * instance as stored by the core is returned.
 */
export function removeIdentifier(
  accessToken: string,
  instanceId: string,
  identifier: string,
): Promise<InstanceDetail> {
  return send(
    "DELETE",
    `/api/instances/${encodeURIComponent(instanceId)}/identifiers?identifier=${encodeURIComponent(identifier)}`,
    "remove the identifier",
    accessToken,
  );
}

/**
 * Creates an instance of the type with the given (client generated) id - the values of its fields by their identifier,
 * in the shape required by the kind of the field. It is created in the private space of the user if no space is given.
 */
export function createInstance(
  accessToken: string,
  instanceId: string,
  type: string,
  fields: Record<string, unknown>,
  space?: string,
): Promise<InstanceDetail> {
  return send(
    "POST",
    `/api/instances/${encodeURIComponent(instanceId)}`,
    "create the instance",
    accessToken,
    { type, space, fields },
  );
}

/** An instance as provided by the core - the full JSON-LD document. */
export type RawInstance = Record<string, unknown>;

/** Fetches the full JSON-LD document of an instance (by its uuid) for the raw view. */
export function fetchRawInstance(
  accessToken: string,
  instanceId: string,
): Promise<RawInstance> {
  return getJson(
    `/api/instances/${encodeURIComponent(instanceId)}/raw`,
    "the instance",
    accessToken,
  );
}

/** Replaces an instance by the given JSON-LD document - the instance as stored by the core is returned. */
export function replaceRawInstance(
  accessToken: string,
  instanceId: string,
  payload: RawInstance,
): Promise<RawInstance> {
  return send(
    "PUT",
    `/api/instances/${encodeURIComponent(instanceId)}/raw`,
    "save the instance",
    accessToken,
    payload,
  );
}

/**
 * Fetches the instances linking to the given one - grouped by property and type. If the marker of a group is given, only
 * the following page of this group is returned.
 */
export function fetchIncomingLinks(
  accessToken: string,
  instanceId: string,
  marker?: string,
  { property, size = INCOMING_LINKS_PAGE_SIZE }: { property?: string; size?: number } = {},
): Promise<IncomingLinks[]> {
  const params = new URLSearchParams({
    size: String(size),
  });
  if (marker) {
    params.set("marker", marker);
  }
  if (property) {
    params.set("property", property);
  }
  return getJson(
    `/api/instances/${encodeURIComponent(instanceId)}/incomingLinks?${params}`,
    "the incoming links",
    accessToken,
  );
}

/** The most pages loaded per group of incoming links when loading all of them */
const ALL_INCOMING_LINKS_MAX_PAGES = 50;
const ALL_INCOMING_LINKS_PAGE_SIZE = 100;

/** Fetches all instances linking to the given one by the property - grouped by their type. */
export async function fetchAllIncomingLinks(
  accessToken: string,
  instanceId: string,
  property: string,
): Promise<IncomingLinks | undefined> {
  const options = { property, size: ALL_INCOMING_LINKS_PAGE_SIZE };
  let groups = await fetchIncomingLinks(accessToken, instanceId, undefined, options);
  for (let page = 1; page < ALL_INCOMING_LINKS_MAX_PAGES; page++) {
    const next = groups
      .find((group) => group.property === property)
      ?.types.find((type) => type.nextMarker && (type.total === undefined || type.links.length < type.total));
    if (!next?.nextMarker) {
      break;
    }
    const nextPage = await fetchIncomingLinks(accessToken, instanceId, next.nextMarker, options);
    groups = appendIncomingLinks(groups, property, next.typeIdentifier, nextPage);
  }
  return groups.find((group) => group.property === property);
}

/**
 * Adds the following page of a group (as returned for its marker) to the incoming links. The group is exhausted if the
 * page doesn't contain it (the core provides a next marker for full pages even if nothing follows).
 */
export function appendIncomingLinks(
  incomingLinks: IncomingLinks[],
  property: string,
  typeIdentifier: string,
  nextPage: IncomingLinks[],
): IncomingLinks[] {
  const page = nextPage
    .find((p) => p.property === property)
    ?.types.find((t) => t.typeIdentifier === typeIdentifier);
  return incomingLinks.map((group) =>
    group.property !== property
      ? group
      : {
          ...group,
          types: group.types.map((type) => {
            if (type.typeIdentifier !== typeIdentifier) {
              return type;
            }
            const known = new Set(type.links.map((l) => l.instanceId));
            return {
              ...type,
              links: [
                ...type.links,
                ...(page?.links ?? []).filter((l) => !known.has(l.instanceId)),
              ],
              total: page?.total ?? type.total,
              nextMarker: page?.links.length ? page.nextMarker : undefined,
            };
          }),
        },
  );
}

/**
 * An instance of the release tree of another one (the scope of its type evaluated for it) - with the instances reached
 * from it. The release status is the one of the instance itself (not of its children).
 */
export interface ReleaseNode {
  instanceId: string;
  instanceName: string;
  type: string;
  typeColor?: string;
  space?: string;
  releaseStatus: ReleaseStatus;
  /** Whether the user is allowed to release the instance */
  canRelease: boolean;
  /** Whether the user is allowed to unrelease the instance */
  canUnrelease: boolean;
  children: ReleaseNode[];
}

/**
 * Fetches the release tree of an instance - with the release status and the permissions of the user per instance. The
 * tree spans all scopes of the type of the instance - or the one with the given name.
 */
export function fetchReleaseTree(
  accessToken: string,
  instanceId: string,
  scope?: string,
): Promise<ReleaseNode> {
  const query = scope ? `?${new URLSearchParams({ name: scope })}` : "";
  return getJson(
    `/api/instances/${encodeURIComponent(instanceId)}/scope${query}`,
    "the release tree",
    accessToken,
  );
}

/** Flags an instance as favorite of the user - or removes the flag. */
export function setFavorite(
  accessToken: string,
  instanceId: string,
  favorite: boolean,
): Promise<void> {
  return send(
    favorite ? "PUT" : "DELETE",
    `/api/instances/${encodeURIComponent(instanceId)}/favorite`,
    favorite ? "add the favorite" : "remove the favorite",
    accessToken,
  );
}

/** A user who has contributed to an instance - the name falls back to the username. */
export interface Contributor {
  username: string;
  name: string;
}

/**
 * The administrative information of an instance - the timestamps (ISO-8601) are missing if unknown or if the instance
 * has never been released.
 */
export interface InstanceInformation {
  createdAt?: string;
  lastModified?: string;
  firstReleased?: string;
  lastReleased?: string;
  /** Empty (or missing) if the user may not see the contributors */
  contributors?: Contributor[];
}

/** Fetches the administrative information of an instance (timestamps and contributors). */
export function fetchInstanceInformation(
  accessToken: string,
  instanceId: string,
): Promise<InstanceInformation> {
  return getJson(
    `/api/instances/${encodeURIComponent(instanceId)}/info`,
    "the information of the instance",
    accessToken,
  );
}
