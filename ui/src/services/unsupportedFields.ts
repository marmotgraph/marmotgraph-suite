import { InstanceField } from "./instances";

/**
 * The unsupported fields (alphabetically) - without the ones having no value: they can't be edited by a form anyway. A field
 * is kept while it has an (unsaved) value among the given ones though, so clearing it doesn't hide it before it is saved.
 */
export function unsupportedFieldsWithValue(
  fields: InstanceField[],
  values: Record<string, unknown> = {},
): InstanceField[] {
  return fields
    .filter((field) => field.kind === "UNSUPPORTED")
    .filter((field) => hasValue(field.value) || hasValue(values[field.identifier]))
    .sort((a, b) => a.label.localeCompare(b.label));
}

function hasValue(value: unknown): boolean {
  return value !== null && value !== undefined && !(Array.isArray(value) && value.length === 0);
}
