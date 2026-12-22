import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  ReactNode,
} from "react";
import { InstanceFieldValues } from "../modules/editor/editorMockData";
import type { ClientIncomingLink, ClientOutgoingLink } from "../components/clientIncomingLinks";

/** Drafts survive a reload of the document, so leaving an instance does not drop the others. */
export const UNSAVED_INSTANCES_STORAGE_KEY = "marmotgraph.unsaved-instances";
/** The links of saved instances to unsaved ones - the backend can't tell about them until the target is saved. */
export const UNSAVED_LINKED_FROM_STORAGE_KEY = "marmotgraph.unsaved-instances.linked-from";

export type UnsavedInstanceDraft = {
  instanceId: string;
  instanceName: string;
  type: string;
  /** The color of the type - so links to the instance can be shown in it before it is saved */
  typeColor?: string;
  fieldValues: InstanceFieldValues;
  updatedAt: number;
  isNew?: boolean;
  /** The identifier of the type of a new instance - type holds its label */
  typeIdentifier?: string;
  /** The space a new instance is created in - the private space of the user if there is none */
  space?: string;
  /** The space an existing instance is moved to when the draft is saved */
  moveToSpace?: string;
  /** The stored field values the draft was edited from, so a save sends only the changes */
  baseline?: InstanceFieldValues;
  changedFieldLabels?: string[];
  /** The edited JSON document if the instance was changed in the raw mode (the field values are unchanged then) */
  rawJson?: string;
  /** The stored instance has incoming links. Other drafts that link here count as well. */
  hasReverseLinks?: boolean;
  /** The labels of the link fields by their identifier - so the instances linked by the draft can tell how */
  linkFieldLabels?: Record<string, string>;
};

type UnsavedInstancesContextType = {
  drafts: UnsavedInstanceDraft[];
  getDraft: (instanceId: string) => UnsavedInstanceDraft | undefined;
  upsertDraft: (draft: UnsavedInstanceDraft) => void;
  removeDraft: (instanceId: string) => void;
  /** The links of saved instances to unsaved ones - by the id of the unsaved instance */
  linkedFrom: Record<string, ClientIncomingLink[]>;
  /**
   * Records the links of a saved instance to the unsaved new instances (replacing those recorded for it before) - they
   * are dropped once the linked instance is saved or discarded.
   */
  recordSavedLinks: (sourceId: string, links: ClientOutgoingLink[]) => void;
};

const UnsavedInstancesContext = createContext<
  UnsavedInstancesContextType | undefined
>(undefined);

function isStoredDraft(value: unknown): value is UnsavedInstanceDraft {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const draft = value as UnsavedInstanceDraft;
  return (
    typeof draft.instanceId === "string" &&
    typeof draft.instanceName === "string" &&
    typeof draft.type === "string" &&
    typeof draft.fieldValues === "object" &&
    draft.fieldValues !== null &&
    typeof draft.updatedAt === "number"
  );
}

function readStoredDrafts(): Record<string, UnsavedInstanceDraft> {
  try {
    const raw = sessionStorage.getItem(UNSAVED_INSTANCES_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    const drafts: Record<string, UnsavedInstanceDraft> = {};
    for (const [instanceId, value] of Object.entries(parsed)) {
      if (isStoredDraft(value) && value.instanceId === instanceId) {
        drafts[instanceId] = value;
      }
    }
    return drafts;
  } catch {
    return {};
  }
}

function readStoredLinkedFrom(): Record<string, ClientIncomingLink[]> {
  try {
    const raw = sessionStorage.getItem(UNSAVED_LINKED_FROM_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : undefined;
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, ClientIncomingLink[]>)
      : {};
  } catch {
    return {};
  }
}

function writeStoredDrafts(drafts: Record<string, UnsavedInstanceDraft>) {
  try {
    sessionStorage.setItem(UNSAVED_INSTANCES_STORAGE_KEY, JSON.stringify(drafts));
  } catch {
    // The rail still holds the drafts for this document if storage is full.
  }
}

export function UnsavedInstancesProvider({ children }: { children: ReactNode }) {
  const [draftsById, setDraftsById] = useState<
    Record<string, UnsavedInstanceDraft>
  >(readStoredDrafts);

  // Read when links are recorded - a save of several instances runs across renders
  const draftsRef = useRef(draftsById);
  draftsRef.current = draftsById;
  const [linkedFrom, setLinkedFrom] =
    useState<Record<string, ClientIncomingLink[]>>(readStoredLinkedFrom);

  useEffect(() => {
    writeStoredDrafts(draftsById);
  }, [draftsById]);

  useEffect(() => {
    try {
      sessionStorage.setItem(UNSAVED_LINKED_FROM_STORAGE_KEY, JSON.stringify(linkedFrom));
    } catch {
      // Kept for this document only if storage is full.
    }
  }, [linkedFrom]);

  const getDraft = useCallback(
    (instanceId: string) => draftsById[instanceId],
    [draftsById],
  );

  const upsertDraft = useCallback((draft: UnsavedInstanceDraft) => {
    setDraftsById((previous) => ({
      ...previous,
      [draft.instanceId]: draft,
    }));
  }, []);

  const removeDraft = useCallback((instanceId: string) => {
    setDraftsById((previous) => {
      if (!previous[instanceId]) {
        return previous;
      }

      const next = { ...previous };
      delete next[instanceId];
      return next;
    });
    // Once saved, the backend tells about the links to the instance - if discarded, there are none
    setLinkedFrom((previous) => {
      if (!previous[instanceId]) {
        return previous;
      }
      const next = { ...previous };
      delete next[instanceId];
      return next;
    });
  }, []);

  const recordSavedLinks = useCallback(
    (sourceId: string, links: ClientOutgoingLink[]) => {
      setLinkedFrom((previous) => {
        const next: Record<string, ClientIncomingLink[]> = {};
        Object.entries(previous).forEach(([targetId, incoming]) => {
          const kept = incoming.filter((link) => link.source.instanceId !== sourceId);
          if (kept.length > 0) {
            next[targetId] = kept;
          }
        });
        links
          // Only the links to unsaved new instances - the backend knows about the others
          .filter((link) => draftsRef.current[link.targetId]?.isNew && link.targetId !== sourceId)
          .forEach(({ targetId, ...link }) => {
            next[targetId] = [...(next[targetId] ?? []), link];
          });
        return next;
      });
    },
    [],
  );

  const drafts = useMemo(
    () =>
      Object.values(draftsById).sort(
        (left, right) => right.updatedAt - left.updatedAt,
      ),
    [draftsById],
  );

  return (
    <UnsavedInstancesContext.Provider
      value={{ drafts, getDraft, upsertDraft, removeDraft, linkedFrom, recordSavedLinks }}
    >
      {children}
    </UnsavedInstancesContext.Provider>
  );
}

export function useUnsavedInstances() {
  const context = useContext(UnsavedInstancesContext);

  if (!context) {
    throw new Error(
      "useUnsavedInstances must be used within an UnsavedInstancesProvider",
    );
  }

  return context;
}
