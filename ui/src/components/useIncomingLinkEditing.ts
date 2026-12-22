import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { UnsavedInstanceDraft, useUnsavedInstances } from "../contexts/UnsavedInstancesContext";
import { isResolvedLink, LinkedInstance } from "../modules/editor/editorMockData";
import { findSpace, useQuerySpaces } from "../modules/query-builder/useQueryBuilderData";
import { fetchAllIncomingLinks, fetchInstance, IncomingLinks } from "../services/instances";
import { fetchIncomingLinkProperties, IncomingLinkProperty, IncomingLinkSourceType } from "../services/types";
import { clientIncomingLinks, incomingLinksWithDraftChanges, mergeIncomingLinks } from "./clientIncomingLinks";
import {
  draftWithLinkTo,
  draftWithoutLinkTo,
  storedInstanceDraftWithLinkTo,
  storedInstanceDraftWithoutLinkTo,
} from "./incomingLinkDrafts";

/** The properties by which a type can be linked - by the identifier of the type, loaded once per document */
const propertiesByType = new Map<string, Promise<IncomingLinkProperty[]>>();

/** The properties by which the instances of other types (or of the type itself) can link to those of the type. */
export function useIncomingLinkProperties(typeIdentifier: string | undefined): IncomingLinkProperty[] {
  const { getAccessToken } = useAuth();
  const [properties, setProperties] = useState<IncomingLinkProperty[]>([]);

  useEffect(() => {
    setProperties([]);
    if (!typeIdentifier) {
      return;
    }
    let cancelled = false;
    let request = propertiesByType.get(typeIdentifier);
    if (!request) {
      request = getAccessToken().then((token) => fetchIncomingLinkProperties(token, typeIdentifier));
      propertiesByType.set(typeIdentifier, request);
      // Asked for again next time if it failed
      request.catch(() => propertiesByType.delete(typeIdentifier));
    }
    request
      .then((loaded) => !cancelled && setProperties(loaded))
      .catch((e: unknown) => console.error("Failed to load the incoming links of the type", e));
    return () => {
      cancelled = true;
    };
  }, [getAccessToken, typeIdentifier]);

  return properties;
}

/** The type of the instance (or its draft) among those linking by the property. */
function sourceTypeOf(
  property: IncomingLinkProperty,
  instance: Pick<LinkedInstance, "type">,
  draft: UnsavedInstanceDraft | undefined,
): IncomingLinkSourceType | undefined {
  return (
    property.sourceTypes.find((type) => draft?.typeIdentifier !== undefined && type.identifier === draft.typeIdentifier) ??
    property.sourceTypes.find((type) => type.name === (draft?.type ?? instance.type))
  );
}

/** The instances linking by the property - in the shape of linked instances. */
function linkingInstances(group: IncomingLinks | undefined): LinkedInstance[] {
  return (group?.types ?? []).flatMap((type) =>
    type.links.map((link) => ({
      instanceId: link.instanceId,
      instanceName: link.instanceName,
      type: type.type,
      typeColor: type.typeColor,
      space: link.space,
      ...(link.linkStatus ? { linkStatus: link.linkStatus } : {}),
      ...(link.isDraft ? { isDraft: true, isNew: Boolean(link.isNew) } : {}),
    })),
  );
}

function errorMessage(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

/** The instances to link to the target by the property - and those to unlink from it. */
type IncomingLinkChanges = { property: IncomingLinkProperty; added: LinkedInstance[]; removed: LinkedInstance[] };

/**
 * Manages the links to the open instance (the target) from other instances - by the properties the type of the target
 * can be linked by. A link is added to (or removed from) the linking instance as an unsaved change of it. Only the links
 * of instances the user can edit (in a space they may write to, or with unsaved changes) by an editable link field can
 * be changed - the others are locked.
 */
export function useIncomingLinkEditing(target: LinkedInstance | undefined, typeIdentifier: string | undefined) {
  const { getAccessToken } = useAuth();
  const { drafts, getDraft, upsertDraft, removeDraft, linkedFrom } = useUnsavedInstances();
  const { data: spaces } = useQuerySpaces();
  const properties = useIncomingLinkProperties(typeIdentifier);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  /**
   * The changes to apply - taken up once rendered again, since the instances created in the dialog are only known as
   * drafts then
   */
  const [request, setRequest] = useState<IncomingLinkChanges>();

  const isLocked = useCallback(
    (property: IncomingLinkProperty, instance: LinkedInstance) => {
      if (!isResolvedLink(instance)) {
        return true;
      }
      const draft = getDraft(instance.instanceId);
      if (!sourceTypeOf(property, instance, draft) || draft?.rawJson !== undefined) {
        return true;
      }
      // Drafts are only kept for instances the user can edit (a draft of a stored one doesn't tell its space)
      return !draft && !findSpace(spaces, instance.space)?.canWrite;
    },
    [getDraft, spaces],
  );

  /** The instances linking to the target by the property - all of them, with the unsaved changes. */
  const loadLinking = useCallback(
    async (property: IncomingLinkProperty): Promise<LinkedInstance[]> => {
      if (!target) {
        return [];
      }
      // An instance not saved yet is only linked by unsaved changes
      const loaded = target.isNew
        ? undefined
        : await fetchAllIncomingLinks(await getAccessToken(), target.instanceId, property.property);
      const merged = mergeIncomingLinks(
        incomingLinksWithDraftChanges(target.instanceId, loaded ? [loaded] : [], getDraft),
        clientIncomingLinks(target.instanceId, drafts, linkedFrom[target.instanceId]),
      );
      return linkingInstances(merged.find((group) => group.property === property.property));
    },
    [drafts, getAccessToken, getDraft, linkedFrom, target],
  );

  const apply = useCallback((changes: IncomingLinkChanges) => {
    if (changes.added.length > 0 || changes.removed.length > 0) {
      setError(undefined);
      setRequest(changes);
    }
  }, []);

  useEffect(() => {
    if (!request || !target) {
      return;
    }
    setRequest(undefined);
    const { property, added, removed } = request;
    const errors: string[] = [];
    const stored: { instance: LinkedInstance; add: boolean }[] = [];
    const change = (instance: LinkedInstance, add: boolean) => {
      const draft = getDraft(instance.instanceId);
      if (!draft) {
        stored.push({ instance, add });
        return;
      }
      const sourceType = sourceTypeOf(property, instance, draft);
      if (draft.rawJson !== undefined) {
        errors.push(`${draft.instanceName} has unsaved changes in the raw mode - save or discard them first.`);
      } else if (!sourceType) {
        errors.push(`${draft.instanceName} can't link by ${property.label}.`);
      } else if (add) {
        upsertDraft(draftWithLinkTo(draft, property.property, sourceType.fieldLabel, target, sourceType.multiple));
      } else {
        const changed = draftWithoutLinkTo(draft, property.property, sourceType.fieldLabel, target.instanceId);
        if (changed === null) {
          // Back to the stored values
          removeDraft(draft.instanceId);
        } else if (changed !== draft) {
          upsertDraft(changed);
        }
      }
    };
    added.forEach((instance) => change(instance, true));
    removed.forEach((instance) => change(instance, false));
    setError(errors.length > 0 ? errors.join(" ") : undefined);
    if (stored.length === 0) {
      return;
    }
    // The stored instances get a draft of their stored values - each on its own, so one failing doesn't stop the others
    setPending(true);
    getAccessToken()
      .then((token) =>
        Promise.allSettled(
          stored.map(({ instance, add }) =>
            fetchInstance(token, instance.instanceId).then((loaded) => {
              const draft = add
                ? storedInstanceDraftWithLinkTo(loaded, property.property, target)
                : storedInstanceDraftWithoutLinkTo(loaded, property.property, target.instanceId);
              if (!draft) {
                throw new Error(`${loaded.instanceName} can't link by ${property.label}.`);
              }
              // Nothing changes if it links (or doesn't link) to the target already
              if (draft.changedFieldLabels?.length) {
                upsertDraft(draft);
              }
            }),
          ),
        ),
      )
      .then((outcomes) =>
        outcomes.forEach((outcome) => {
          if (outcome.status === "rejected") {
            errors.push(errorMessage(outcome.reason));
          }
        }),
      )
      .catch((e: unknown) => errors.push(errorMessage(e)))
      .finally(() => {
        setError(errors.length > 0 ? errors.join(" ") : undefined);
        setPending(false);
      });
  }, [getAccessToken, getDraft, removeDraft, request, target, upsertDraft]);

  return { properties, isLocked, loadLinking, apply, pending, error, setError };
}
