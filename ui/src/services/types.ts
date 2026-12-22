import { getJson } from "./http";
import { InstanceField } from "./instances";

export interface TypeDefinition {
  identifier: string;
  name?: string;
  description?: string;
  color?: string;
  labelProperty?: string;
}

/**
 * Fetches the types known to the core - only those with at least one instance (readable by the user) if
 * `withInstances` is set (e.g. to filter by).
 */
export function fetchTypes(
  accessToken: string,
  withInstances = false,
): Promise<TypeDefinition[]> {
  return getJson(withInstances ? "/api/types?withInstances=true" : "/api/types", "the types", accessToken);
}

/** Fetches the fields of a type (in the order they are to be shown) - all empty, as for a new instance of it. */
export function fetchTypeFields(
  accessToken: string,
  typeIdentifier: string,
): Promise<InstanceField[]> {
  return getJson(
    `/api/types/fields?type=${encodeURIComponent(typeIdentifier)}`,
    "the fields of the type",
    accessToken,
  );
}

/** A type whose instances can link to the instances of another type by a property. */
export interface IncomingLinkSourceType {
  identifier: string;
  name: string;
  color?: string;
  /** The label of the field of the type linking by the property */
  fieldLabel: string;
  /** Whether its instances can link to several instances by the property (or to a single one only) */
  multiple: boolean;
}

/** A property by which the instances of the source types can link to the instances of a type. */
export interface IncomingLinkProperty {
  property: string;
  /** The name of the property from the perspective of the linked instance (e.g. "Is language of") */
  label: string;
  sourceTypes: IncomingLinkSourceType[];
}

/** Fetches the properties by which the instances of other types (or of the type itself) can link to those of the type. */
export function fetchIncomingLinkProperties(
  accessToken: string,
  typeIdentifier: string,
): Promise<IncomingLinkProperty[]> {
  return getJson(
    `/api/types/incomingLinks?type=${encodeURIComponent(typeIdentifier)}`,
    "the incoming links of the type",
    accessToken,
  );
}

/** The name to show for the type - falls back to the last segment of its identifier (as the instances do). */
export function typeLabel(type: TypeDefinition): string {
  return (
    type.name ||
    type.identifier.substring(
      Math.max(
        type.identifier.lastIndexOf("/"),
        type.identifier.lastIndexOf("#"),
      ) + 1,
    )
  );
}
