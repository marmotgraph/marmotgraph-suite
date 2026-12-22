import type { UnsavedInstanceDraft } from "../contexts/UnsavedInstancesContext";
import {
  areInstanceFieldValuesEqual,
  InstanceFieldValues,
  isInstanceFieldValueEqual,
  LinkedInstance,
} from "../modules/editor/editorMockData";
import { IDENTIFIER, InstanceDetail, InstanceField } from "../services/instances";

function linkedInstancesOf(value: unknown): LinkedInstance[] {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  return values.filter(
    (v): v is LinkedInstance =>
      typeof v === "object" && v !== null && typeof (v as LinkedInstance).instanceId === "string",
  );
}

/**
 * The value of a link field once it links to the target as well - a field linking to a single instance links to the
 * target instead. The value is returned as is if it links to the target already.
 */
export function withLinkTo(value: unknown, target: LinkedInstance, multiple: boolean): unknown {
  const linked = linkedInstancesOf(value);
  if (linked.some((instance) => instance.instanceId === target.instanceId)) {
    return value;
  }
  return multiple ? [...linked, target] : target;
}

/** The field values of a stored instance - as the editor holds them (see InstanceDetail). */
function storedFieldValues(instance: InstanceDetail): InstanceFieldValues {
  return {
    ...Object.fromEntries((instance.fields ?? []).map((field) => [field.identifier, field.value ?? null])),
    [IDENTIFIER]: instance.identifiers ?? [],
  };
}

/** The labels of the link fields by their identifier. */
function linkFieldLabelsOf(fields: InstanceField[]): Record<string, string> {
  return Object.fromEntries(
    fields
      .filter((field) => field.kind === "LINK" || field.kind === "LINKS")
      .map((field) => [field.identifier, field.label]),
  );
}

/** The draft with its field (by the property) linking to the target as well - an unsaved change of the draft. */
export function draftWithLinkTo(
  draft: UnsavedInstanceDraft,
  property: string,
  fieldLabel: string,
  target: LinkedInstance,
  multiple: boolean,
): UnsavedInstanceDraft {
  const value = withLinkTo(draft.fieldValues[property], target, multiple);
  if (value === draft.fieldValues[property]) {
    return draft;
  }
  const changedFieldLabels = draft.changedFieldLabels ?? [];
  return {
    ...draft,
    fieldValues: { ...draft.fieldValues, [property]: value },
    updatedAt: Date.now(),
    changedFieldLabels: changedFieldLabels.includes(fieldLabel)
      ? changedFieldLabels
      : [...changedFieldLabels, fieldLabel],
    // Kept for drafts which tell their link fields - so the target can tell how it is linked
    linkFieldLabels:
      draft.linkFieldLabels || draft.isNew
        ? { ...draft.linkFieldLabels, [property]: fieldLabel }
        : undefined,
  };
}

/**
 * The draft of a stored instance (without unsaved changes so far) with the field linking to the target as well -
 * undefined if the field is no link field of the instance.
 */
export function storedInstanceDraftWithLinkTo(
  instance: InstanceDetail,
  property: string,
  target: LinkedInstance,
): UnsavedInstanceDraft | undefined {
  const fields = instance.fields ?? [];
  const field = fields.find((candidate) => candidate.identifier === property);
  if (!field || (field.kind !== "LINK" && field.kind !== "LINKS") || field.readOnly) {
    return undefined;
  }
  const baseline = storedFieldValues(instance);
  return draftWithLinkTo(
    {
      instanceId: instance.instanceId,
      instanceName: instance.instanceName,
      type: instance.type,
      typeColor: instance.typeColor,
      fieldValues: baseline,
      baseline,
      updatedAt: Date.now(),
      changedFieldLabels: [],
      linkFieldLabels: linkFieldLabelsOf(fields),
    },
    property,
    field.label,
    target,
    field.kind === "LINKS",
  );
}

/** Whether the link points to the instance - an unresolved one may point to it by an IRI ending with its id. */
function linksTo(link: LinkedInstance, instanceId: string) {
  return link.instanceId === instanceId || link.instanceId.split(/[/#]/).pop() === instanceId;
}

/** The value of a link field once it doesn't link to the instance anymore - as is if it doesn't link to it. */
export function withoutLinkTo(value: unknown, instanceId: string): unknown {
  const linked = linkedInstancesOf(value);
  if (!linked.some((instance) => linksTo(instance, instanceId))) {
    return value;
  }
  return Array.isArray(value) ? linked.filter((instance) => !linksTo(instance, instanceId)) : null;
}

/**
 * The draft with its field (by the property) no longer linking to the instance - null if the draft of a stored
 * instance has no changes left then (it can be dropped).
 */
export function draftWithoutLinkTo(
  draft: UnsavedInstanceDraft,
  property: string,
  fieldLabel: string,
  instanceId: string,
): UnsavedInstanceDraft | null {
  const value = withoutLinkTo(draft.fieldValues[property], instanceId);
  if (value === draft.fieldValues[property]) {
    return draft;
  }
  const fieldValues = { ...draft.fieldValues, [property]: value };
  if (
    draft.baseline &&
    !draft.isNew &&
    !draft.moveToSpace &&
    draft.rawJson === undefined &&
    areInstanceFieldValuesEqual(fieldValues, draft.baseline)
  ) {
    return null;
  }
  // The field is unchanged again if it is back to its stored value
  const unchanged = draft.baseline !== undefined && isInstanceFieldValueEqual(value, draft.baseline[property] ?? null);
  const otherLabels = (draft.changedFieldLabels ?? []).filter((label) => label !== fieldLabel);
  return {
    ...draft,
    fieldValues,
    updatedAt: Date.now(),
    changedFieldLabels: unchanged ? otherLabels : [...otherLabels, fieldLabel],
  };
}

/**
 * The draft of a stored instance (without unsaved changes so far) with the field no longer linking to the instance -
 * undefined if the field is no editable link field of the instance.
 */
export function storedInstanceDraftWithoutLinkTo(
  instance: InstanceDetail,
  property: string,
  instanceId: string,
): UnsavedInstanceDraft | undefined {
  const fields = instance.fields ?? [];
  const field = fields.find((candidate) => candidate.identifier === property);
  if (!field || (field.kind !== "LINK" && field.kind !== "LINKS") || field.readOnly) {
    return undefined;
  }
  const baseline = storedFieldValues(instance);
  const value = withoutLinkTo(baseline[property], instanceId);
  return {
    instanceId: instance.instanceId,
    instanceName: instance.instanceName,
    type: instance.type,
    typeColor: instance.typeColor,
    fieldValues: { ...baseline, [property]: value },
    baseline,
    updatedAt: Date.now(),
    changedFieldLabels: value === baseline[property] ? [] : [field.label],
    linkFieldLabels: linkFieldLabelsOf(fields),
  };
}
