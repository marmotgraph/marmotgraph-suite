import type { UnsavedInstanceDraft } from "../contexts/UnsavedInstancesContext";
import { InstanceFieldValues, LinkedInstance } from "../modules/editor/editorMockData";
import { IncomingLinks } from "../services/instances";
import { withDraftChanges } from "./outgoingDraftLinks";

/** An instance linking to another one - as known on the client. */
export type ClientLinkSource = {
  instanceId: string;
  instanceName: string;
  /** The name of the type */
  type: string;
  typeIdentifier?: string;
  typeColor?: string;
  space: string;
  /** Whether the link is not saved yet (it is only in the draft of the instance) */
  isDraft?: boolean;
  isNew?: boolean;
};

/** A link to an instance which the backend can't tell about - since one of the two instances is not saved. */
export type ClientIncomingLink = {
  source: ClientLinkSource;
  /** The identifier of the field the source links by */
  property: string;
  /** The label of that field */
  label: string;
};

/** A link from an instance to the target instance (by its id). */
export type ClientOutgoingLink = ClientIncomingLink & { targetId: string };

function linkedIds(value: unknown): string[] {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  return values
    .filter(
      (v): v is LinkedInstance =>
        typeof v === "object" && v !== null && typeof (v as LinkedInstance).instanceId === "string",
    )
    .map((v) => v.instanceId);
}

/** The last segment of an IRI - the label of a field if it is not known. */
function lastSegment(identifier: string) {
  return identifier.split(/[/#]/).filter(Boolean).pop() ?? identifier;
}

/**
 * The links of an instance by its field values. If the labels of the link fields are given, only those fields are
 * considered - otherwise any value linking to an instance is.
 */
export function clientOutgoingLinks(
  source: ClientLinkSource,
  fieldValues: InstanceFieldValues,
  linkFieldLabels?: Record<string, string>,
): ClientOutgoingLink[] {
  return Object.entries(fieldValues).flatMap(([property, value]) => {
    if (linkFieldLabels && !(property in linkFieldLabels)) {
      return [];
    }
    const label = linkFieldLabels?.[property] ?? lastSegment(property);
    return linkedIds(value).map((targetId) => ({ source, property, label, targetId }));
  });
}

/** The instance a draft is of - linking with its unsaved values. */
export function draftLinkSource(draft: UnsavedInstanceDraft): ClientLinkSource {
  return {
    instanceId: draft.instanceId,
    instanceName: draft.instanceName,
    type: draft.type,
    typeIdentifier: draft.typeIdentifier,
    typeColor: draft.typeColor,
    space: draft.space ?? draft.moveToSpace ?? "",
    isDraft: true,
    isNew: Boolean(draft.isNew),
  };
}

/**
 * The links to an instance known on the client only: those in the drafts (not saved yet) and those of saved instances
 * to the instance while it is not saved (recorded when they were saved). A draft of a recorded source replaces its
 * recorded links - it holds the current values.
 */
export function clientIncomingLinks(
  instanceId: string,
  drafts: UnsavedInstanceDraft[],
  recorded: ClientIncomingLink[] = [],
): ClientIncomingLink[] {
  const draftIds = new Set(drafts.map((draft) => draft.instanceId));
  const fromDrafts = drafts
    .filter((draft) => draft.instanceId !== instanceId && draft.rawJson === undefined)
    .flatMap((draft) => clientOutgoingLinks(draftLinkSource(draft), draft.fieldValues, draft.linkFieldLabels))
    .filter((link) => link.targetId === instanceId)
    .map(({ targetId: _targetId, ...link }) => link);
  return [...recorded.filter((link) => !draftIds.has(link.source.instanceId)), ...fromDrafts];
}

/**
 * The incoming links (as loaded from the backend) together with those known on the client only - they are added to the
 * group of their property and the type of their source (a link already listed is not repeated).
 */
export function mergeIncomingLinks(loaded: IncomingLinks[], client: ClientIncomingLink[]): IncomingLinks[] {
  if (client.length === 0) {
    return loaded;
  }
  const groups = loaded.map((group) => ({
    ...group,
    types: group.types.map((type) => ({ ...type, links: [...type.links] })),
  }));
  client.forEach(({ source, property, label }) => {
    let group = groups.find((candidate) => candidate.property === property);
    if (!group) {
      group = { property, label, types: [] };
      groups.push(group);
    }
    const typeIdentifier = source.typeIdentifier ?? source.type;
    let type = group.types.find(
      (candidate) => candidate.typeIdentifier === typeIdentifier || candidate.type === source.type,
    );
    if (!type) {
      type = { typeIdentifier, type: source.type, typeColor: source.typeColor, links: [] };
      group.types.push(type);
    }
    if (type.links.some((link) => link.instanceId === source.instanceId)) {
      return;
    }
    type.links.push({
      instanceId: source.instanceId,
      instanceName: source.instanceName,
      space: source.space,
      linkStatus: "resolved",
      // It links to the open instance
      hasDirectLinks: true,
      ...(source.isDraft ? { isDraft: true, isNew: Boolean(source.isNew) } : {}),
    });
    if (type.total !== undefined) {
      type.total += 1;
    }
  });
  return groups;
}

/** The links of a draft once it is saved - to be recorded for the instances linked by it that are not saved yet. */
export function savedDraftLinks(draft: UnsavedInstanceDraft): ClientOutgoingLink[] {
  // A raw draft is stored as edited - its field values are the ones it was edited from
  if (draft.rawJson !== undefined) {
    return [];
  }
  const { isDraft: _isDraft, isNew: _isNew, ...source } = draftLinkSource(draft);
  return clientOutgoingLinks(source, draft.fieldValues, draft.linkFieldLabels);
}

/** Whether the draft of the source has removed its link to the instance by the property (it is not saved yet). */
function removedByDraft(draft: UnsavedInstanceDraft | undefined, property: string, instanceId: string) {
  return (
    draft !== undefined &&
    !draft.isNew &&
    draft.rawJson === undefined &&
    // Embedded instances link by properties the draft doesn't hold at its top level
    property in draft.fieldValues &&
    !linkedIds(draft.fieldValues[property]).includes(instanceId)
  );
}

/**
 * The incoming links with the unsaved changes of the instances they come from - shown as edited (e.g. by their label)
 * and flagged as draft, or left out if the draft no longer links to the instance.
 */
export function incomingLinksWithDraftChanges(
  instanceId: string,
  groups: IncomingLinks[],
  getDraft: (instanceId: string) => UnsavedInstanceDraft | undefined,
): IncomingLinks[] {
  let changed = false;
  const result = groups
    .map((group) => ({
      ...group,
      types: group.types
        .map((type) => {
          const links = type.links.filter((link) => !removedByDraft(getDraft(link.instanceId), group.property, instanceId));
          const removed = type.links.length - links.length;
          changed ||= removed > 0;
          return {
            ...type,
            links: links.map((link) => {
              const withChanges = withDraftChanges(link, getDraft(link.instanceId));
              changed ||= withChanges !== link;
              return withChanges;
            }),
            ...(type.total !== undefined ? { total: Math.max(0, type.total - removed) } : {}),
          };
        })
        .filter((type) => type.links.length > 0 || Boolean(type.nextMarker)),
    }))
    .filter((group) => group.types.length > 0);
  return changed ? result : groups;
}
