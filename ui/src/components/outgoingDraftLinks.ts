import { UnsavedInstanceDraft } from "../contexts/UnsavedInstancesContext";
import { InstanceFieldValues, LinkedInstance } from "../modules/editor/editorMockData";
import { InstanceDetail, InstanceField } from "../services/instances";

/** A link field of the open instance with its current (possibly unsaved) value. */
export type OutgoingLinkField = Pick<InstanceField, "label" | "kind"> & { value: unknown };

type GetDraft = (instanceId: string) => UnsavedInstanceDraft | undefined;

function isLinkField(field: Pick<InstanceField, "kind">) {
  return field.kind === "LINK" || field.kind === "LINKS";
}

/** The id an unresolved link may point to: the identifier itself, or its last segment (if it is an IRI). */
function candidateIds(identifier: string): string[] {
  const lastSegment = identifier.split(/[/#]/).pop();
  return lastSegment && lastSegment !== identifier ? [identifier, lastSegment] : [identifier];
}

function linkedInstancesOf(value: unknown): LinkedInstance[] {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  return values.filter(
    (v): v is LinkedInstance =>
      typeof v === "object" && v !== null && typeof (v as LinkedInstance).instanceId === "string",
  );
}

/** The instance the client knows for an unresolved link - the first one found for its identifier */
function findKnown<T>(identifier: string, lookup: (id: string) => T | undefined): T | undefined {
  for (const id of candidateIds(identifier)) {
    const known = lookup(id);
    if (known) {
      return known;
    }
  }
  return undefined;
}

/**
 * The link to an instance only known on the client (by its unsaved draft and / or as linked in the form) - undefined
 * if it is neither. It is flagged as new while the instance is not saved.
 */
function clientLink(
  instanceId: string,
  fieldLabel: string | undefined,
  draft: UnsavedInstanceDraft | undefined,
  known: LinkedInstance | undefined,
): LinkedInstance | undefined {
  if (!draft && !known) {
    return undefined;
  }
  const isNew = Boolean(draft?.isNew);
  return {
    instanceId,
    // The draft follows the label as it is edited
    instanceName: draft?.instanceName || known?.instanceName || instanceId,
    type: draft?.type || known?.type || "",
    typeColor: draft?.typeColor || known?.typeColor,
    space: draft?.space || known?.space || "",
    ...(fieldLabel !== undefined ? { fieldLabel } : {}),
    hasDirectLinks: known?.hasDirectLinks,
    // It is linked by the open instance
    hasReverseLinks: true,
    linkStatus: "resolved",
    ...(isNew ? { isDraft: true, isNew: true } : {}),
  };
}

/**
 * A link to an instance with unsaved changes - shown as changed (e.g. by its edited label or the space it is moved to)
 * and flagged as draft, or as new if the instance is not saved yet. Links the user can't read are returned as they are.
 */
export function withDraftChanges<T extends Pick<LinkedInstance, "instanceName" | "space" | "linkStatus" | "isDraft" | "isNew">>(
  link: T,
  draft: UnsavedInstanceDraft | undefined,
): T {
  if (!draft || (link.linkStatus && link.linkStatus !== "resolved")) {
    return link;
  }
  const space = draft.isNew ? draft.space : draft.moveToSpace;
  return {
    ...link,
    instanceName: draft.instanceName || link.instanceName,
    ...(space ? { space } : {}),
    isDraft: true,
    isNew: Boolean(draft.isNew),
  };
}

/**
 * Resolves a link the backend doesn't know the target of if it points to an unsaved instance - so it is shown by its
 * name (flagged as new) instead of as an unknown connection. A link to a saved instance shows its unsaved changes.
 */
export function resolveLinkFromDraft(link: LinkedInstance, getDraft: GetDraft): LinkedInstance {
  if (link.linkStatus !== "unresolved") {
    return withDraftChanges(link, getDraft(link.instanceId));
  }
  const id = candidateIds(link.instanceId).find((candidate) => getDraft(candidate));
  return (id && clientLink(id, link.fieldLabel, getDraft(id), undefined)) || link;
}

/**
 * The outgoing links as known on the client: the backend only knows the stored links, so the unsaved changes of the
 * link fields are missing - the links added in the form (or to an instance not saved yet, which the backend can't
 * resolve either) and those removed from it. The links follow the form instead - flagged as new while the linked
 * instance is not saved. Links unknown on the client (unresolved ones) are kept as they are.
 */
export function outgoingLinksWithDrafts(
  directLinks: LinkedInstance[],
  linkFields: OutgoingLinkField[],
  getDraft: GetDraft,
): LinkedInstance[] {
  /** The instances linked in the form - by their id (an unresolved one tells nothing about its target) */
  const formInstances = new Map<string, LinkedInstance>();
  /** The ids of the instances linked in the form - by the label of the field (as the links are labeled) */
  const formIdsByField = new Map<string, Set<string>>();
  linkFields.filter(isLinkField).forEach((field) => {
    const ids = formIdsByField.get(field.label.trim()) ?? new Set<string>();
    formIdsByField.set(field.label.trim(), ids);
    linkedInstancesOf(field.value)
      .filter((instance) => instance.linkStatus !== "unresolved")
      .forEach((instance) => {
        formInstances.set(instance.instanceId, instance);
        ids.add(instance.instanceId);
      });
  });

  const links = directLinks
    // Removed in the form (it is not saved yet)
    .filter((link) => {
      const formIds = formIdsByField.get((link.fieldLabel ?? "").trim());
      return !formIds || (link.linkStatus ?? "resolved") !== "resolved" || formIds.has(link.instanceId);
    })
    .map((link) => {
      if (link.linkStatus !== "unresolved") {
        return withDraftChanges(link, getDraft(link.instanceId));
      }
      const id = findKnown(link.instanceId, (candidate) =>
        getDraft(candidate) || formInstances.has(candidate) ? candidate : undefined,
      );
      return (id && clientLink(id, link.fieldLabel, getDraft(id), formInstances.get(id))) || link;
    });

  // The instances linked in the form but not stored with the instance yet
  linkFields.filter(isLinkField).forEach((field) => {
    const fieldLabel = field.label.trim();
    linkedInstancesOf(field.value)
      .filter((instance) => instance.linkStatus !== "unresolved")
      .forEach((instance) => {
        const listed = links.some(
          (link) => link.instanceId === instance.instanceId && (link.fieldLabel ?? "").trim() === fieldLabel,
        );
        if (!listed) {
          const draft = getDraft(instance.instanceId);
          links.push(withDraftChanges(clientLink(instance.instanceId, field.label, draft, instance)!, draft));
        }
      });
  });
  return links;
}

/**
 * The instance as stored - with the links to instances not saved yet taken from the values that were saved: the backend
 * can't resolve them, so they would be shown as unknown connections otherwise. The draft decides whether they are new.
 */
export function withClientLinks(stored: InstanceDetail, savedValues: InstanceFieldValues): InstanceDetail {
  if (!stored.fields) {
    return stored;
  }
  let patched = false;
  const fields = stored.fields.map((field) => {
    if (!isLinkField(field)) {
      return field;
    }
    const saved = new Map(
      linkedInstancesOf(savedValues[field.identifier])
        .filter((instance) => instance.linkStatus !== "unresolved")
        .map((instance) => [instance.instanceId, instance]),
    );
    const resolve = (link: LinkedInstance) => {
      if (link.linkStatus !== "unresolved") {
        return link;
      }
      const known = findKnown(link.instanceId, (id) => saved.get(id));
      if (!known) {
        return link;
      }
      patched = true;
      const { isDraft: _isDraft, isNew: _isNew, ...resolved } = known;
      return { ...resolved, linkStatus: "resolved" as const };
    };
    if (Array.isArray(field.value)) {
      return { ...field, value: linkedInstancesOf(field.value).map(resolve) };
    }
    const [single] = linkedInstancesOf(field.value);
    return single ? { ...field, value: resolve(single) } : field;
  });
  return patched ? { ...stored, fields } : stored;
}
