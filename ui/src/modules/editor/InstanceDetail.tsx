import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Alert, Button, Collapse, Form, Modal, Spinner } from "react-bootstrap";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faChevronDown,
  faChevronUp,
  faCircle,
  faCircleInfo,
  faCode,
  faCopy,
  faDiagramProject,
  faEye,
  faPencil,
  faRocket,
  faTriangleExclamation,
  faUserPlus,
  IconDefinition,
} from "@fortawesome/free-solid-svg-icons";
import {
  areInstanceFieldValuesEqual,
  emptyInstanceFieldValues,
  getChangedInstanceFieldKeys,
  getChangedInstanceFieldLabels,
  InstanceFieldValues,
  LinkedInstance,
} from "./editorMockData";
import { useAuth } from "../../contexts/AuthContext";
import { useInstances } from "../../contexts/InstancesContext";
import { useUnsavedInstances } from "../../contexts/UnsavedInstancesContext";
import { useSessionStorage } from "../../hooks/useSessionStorage";
import { EDITOR_BREADCRUMB_TRAIL_KEY } from "./editorConstants";
import { visualizerPath } from "../visualizer/visualizerUrl";
import {
  appendIncomingLinks,
  createInstance,
  deleteInstance,
  fetchIncomingLinks,
  fetchInstance,
  IDENTIFIER,
  moveInstance,
  IncomingLinks,
  IncomingLinksOfType,
  InstanceDetail as InstanceDetailData,
  InstanceField,
  removeIdentifier,
  setFavorite,
  updateInstance,
} from "../../services/instances";
import { unsupportedFieldsWithValue } from "../../services/unsupportedFields";
import { fetchTypeFields, fetchTypes, typeLabel } from "../../services/types";
import { Breadcrumbs, BreadcrumbItem as BreadcrumbTrailItem } from "../../components/Breadcrumbs";
import { FieldAlternativesControls, useFieldAlternatives } from "../../components/InstanceAlternatives";
import FavoriteButton from "../../components/FavoriteButton";
import InstanceFieldControl from "../../components/InstanceFieldControl";
import InstanceHeaderSection from "../../components/InstanceHeaderSection";
import InstanceIdentifiers from "../../components/InstanceIdentifiers";
import InstanceLinksPanel, {
} from "../../components/InstanceLinksPanel";
import IncomingLinksPanel from "../../components/IncomingLinksPanel";
import ManageIncomingLinks from "../../components/ManageIncomingLinks";
import InstanceLinkConnectors from "../../components/InstanceLinkConnectors";
import { outgoingLinksWithDrafts, withClientLinks } from "../../components/outgoingDraftLinks";
import {
  clientIncomingLinks,
  clientOutgoingLinks,
  incomingLinksWithDraftChanges,
  mergeIncomingLinks,
  savedDraftLinks,
} from "../../components/clientIncomingLinks";
import UnsavedActionDialog, { orderDraftsForSave } from "../../components/UnsavedActionDialog";
import { isCreatedInstance, persistUnsavedDraft } from "../../components/persistUnsavedDraft";
import UnsavedInstancesPanel from "../../components/UnsavedInstancesPanel";
import RawInstanceEditor from "../../components/RawInstanceEditor";
import InstanceRelease from "../../components/InstanceRelease";
import InstanceInfo from "../../components/InstanceInfo";
import { DisabledHint, noPermission } from "../../components/DisabledHint";
import { InstanceSpaceEditor } from "../../components/SpacePicker";
import InstanceReview from "../../components/InstanceReview";
import { FieldComments, InstanceCommentsOverview } from "../../components/InstanceComments";
import { useInstanceComments } from "../../hooks/useInstanceComments";
import { InstanceStatusTags } from "../../components/InstanceStatusTags";
import {
  FieldValidationError,
  FieldValidationErrors,
  FieldValidationIndicator,
  InstanceValidationSection,
  validationErrorsByField,
} from "../../components/InstanceValidation";
import DirLinkIcon from "../../assets/icons/DirLink.svg";
import RevLinkIcon from "../../assets/icons/RevLink.svg";
import RevDirLinkIcon from "../../assets/icons/RevDirLink.svg";
import NoLinksIcon from "../../assets/icons/NoLinks.svg";
import ProblemMessage, { illustrationForStatus } from "../../components/ProblemMessage";
import { HttpError, isNotFoundStatus } from "../../services/http";
import "./InstanceDetail.css";
import { preferredInstanceMode, rememberPreferredInstanceMode } from "./preferredInstanceMode";
import { typeColors } from "./typeColors";

/** The ways an instance can be shown - switched by the icons in the header */
type InstanceMode = "read" | "edit" | "raw" | "release" | "info" | "review";

/** The first of the modes allowed (in the order of precedence given) - the read mode if none is */
const firstAllowedMode = (modes: Array<[InstanceMode, boolean]>): InstanceMode =>
  modes.find(([, allowed]) => allowed)?.[0] ?? "read";

const INSTANCE_MODES: Array<{ mode: InstanceMode; icon: IconDefinition }> = [
  { mode: "read", icon: faEye },
  { mode: "edit", icon: faPencil },
  { mode: "review", icon: faUserPlus },
  { mode: "release", icon: faRocket },
  { mode: "raw", icon: faCode },
  { mode: "info", icon: faCircleInfo },
];

/**
 * The modes which are kept in the URL (e.g. ?edit=1) - without any of them, the instance is shown in the mode the user
 * chose last. The read mode is only named (?read=1) if it differs from that choice (e.g. after discarding the changes).
 */
const URL_MODES: InstanceMode[] = ["raw", "release", "edit", "info", "review", "read"];

const modeFromUrl = (searchParams: URLSearchParams): InstanceMode | undefined =>
  URL_MODES.find((mode) => searchParams.get(mode) === "1");

const modeSearch = (mode: InstanceMode) => (mode === "read" ? "" : `?${mode}=1`);

/** Names the change of an instance edited in the raw mode (e.g. in the unsaved instances) */
const RAW_JSON_LABEL = "Raw JSON";

/** Names the change of the identifiers (which are no field) */
const IDENTIFIERS_LABEL = "Identifiers";

/**
 * Shown instead of the instance if it can't be shown - "lost" if it doesn't exist (404, 400 for an id which is no UUID,
 * or no id at all), the error otherwise (e.g. no access, the backend failed).
 */
function InstanceUnavailable({ instanceId, error, status }: Readonly<{ instanceId?: string; error?: string; status?: number }>) {
  const notFound = !error || isNotFoundStatus(status);
  const backToList = (
    // Quiet: the dark page action is the one of the sub navigation ("Create new instance")
    <Link className="btn btn-outline-secondary btn-sm" to="/editor">
      Go to the instances
    </Link>
  );
  if (notFound) {
    return (
      <ProblemMessage illustration="lost" kicker="Error 404" title="Instance not found" actions={backToList}>
        {instanceId ? (
          <>
            <p>There is no instance with this ID - it might have been deleted.</p>
            <code className="layout-not-found-id">{instanceId}</code>
          </>
        ) : (
          <p>No instance ID was provided.</p>
        )}
      </ProblemMessage>
    );
  }
  return (
    <ProblemMessage
      illustration={illustrationForStatus(status)}
      kicker={status ? `Error ${status}` : "Error"}
      title="The instance could not be loaded"
      actions={backToList}
    >
      {instanceId && <code className="layout-not-found-id">{instanceId}</code>}
      <p>{error}</p>
    </ProblemMessage>
  );
}

export default function InstanceDetail() {
  const { instanceId } = useParams<{ instanceId: string }>();

  if (!instanceId) {
    return <InstanceUnavailable />;
  }

  return <InstanceDetailView key={instanceId} instanceId={instanceId} />;
}

const BREADCRUMB_TRAIL_LIMIT = 10;

type BreadcrumbItem = BreadcrumbTrailItem;

/** Which of the link panels beside the instance are reduced to a rail (on the side-by-side layout) */
type CollapsedSides = { incoming: boolean; outgoing: boolean };
const COLLAPSED_SIDES_KEY = "instance-detail-collapsed-sides";
const NO_COLLAPSED_SIDES: CollapsedSides = { incoming: false, outgoing: false };

function useBreadcrumbTrail(
  instanceId: string,
  instanceName?: string,
  instanceColor?: string,
) {
  const [breadcrumbTrail, setBreadcrumbTrail] = useSessionStorage<
    Array<BreadcrumbItem>
  >(EDITOR_BREADCRUMB_TRAIL_KEY, []);

  useEffect(() => {
    if (!instanceName || !instanceColor) {
      return;
    }

    setBreadcrumbTrail((prev) => {
      const existingIndex = prev.findIndex((item) => item.id === instanceId);
      const item = {
        id: instanceId,
        label: instanceName,
        color: instanceColor,
      };

      if (existingIndex === -1) {
        return [...prev, item].slice(-BREADCRUMB_TRAIL_LIMIT);
      }

      if (existingIndex === prev.length - 1) {
        return [...prev.slice(0, existingIndex), item];
      }

      return prev.slice(0, existingIndex + 1);
    });
  }, [instanceId, instanceName, instanceColor, setBreadcrumbTrail]);

  return breadcrumbTrail;
}

function InstanceDetailView({ instanceId }: Readonly<{ instanceId: string }>) {
  const navigate = useNavigate();
  const { getAccessToken } = useAuth();
  const { addInstance, deleteInstances, instances, updateInstance: updateListedInstance } = useInstances();
  const {
    drafts: unsavedDrafts,
    getDraft,
    upsertDraft,
    removeDraft,
    linkedFrom,
    recordSavedLinks,
  } = useUnsavedInstances();
  const [searchParams, setSearchParams] = useSearchParams();
  const [baseline, setBaseline] = useState<InstanceFieldValues>(
    emptyInstanceFieldValues,
  );
  // Determined once - the instance stays new until it is saved (also when reopened from its unsaved draft)
  const [isNewInstance, setIsNewInstance] = useState(
    () => searchParams.get("new") === "1" || Boolean(getDraft(instanceId)?.isNew),
  );
  /** The identifier of the type of the new instance - a reopened draft is opened without it in the URL */
  const [newInstanceType] = useState(
    () => searchParams.get("type") || getDraft(instanceId)?.typeIdentifier || "",
  );
  /**
   * The space the new instance is created in (chosen when it was created for a link, or the one of the instance
   * created before it with "Create another")
   */
  const [newInstanceSpace] = useState(
    () => getDraft(instanceId)?.space ?? (searchParams.get("space") || undefined),
  );
  /**
   * Opens another new instance of the same type in the same space once the new instance is saved - stays ticked on the
   * instances opened this way
   */
  const [createAnother, setCreateAnother] = useState(() => searchParams.get("another") === "1");
  /**
   * The space chosen while editing. Cleared as soon as another instance is shown, so a choice does not
   * follow the user to the next one.
   */
  const [spaceState, setSpaceState] = useState<{ id: string; space?: string }>(() => ({ id: instanceId }));
  if (spaceState.id !== instanceId) {
    setSpaceState({ id: instanceId });
  }
  const spaceOverride = spaceState.id === instanceId ? spaceState.space : undefined;
  const setSpaceOverride = useCallback((space: string | undefined) => {
    setSpaceState({ id: instanceId, space });
  }, [instanceId]);
  /**
   * The mode the user chose last - read once when the editor shows an instance (so a choice made in another tab does
   * not switch the mode of the instance shown) and only changed by choosing a mode explicitly.
   */
  const [preferredMode, setPreferredMode] = useState<InstanceMode>(
    () => preferredInstanceMode(INSTANCE_MODES.map(({ mode }) => mode)) ?? "read",
  );
  /**
   * The mode asked for by the URL (the preferred one if it asks for none) - a new instance always shows its form. It is
   * kept when navigating between instances and stays even if the user lacks the permission for it on one of them (see
   * mode): the next instance they are allowed to use it on shows it again.
   */
  const location = useLocation();
  /** Where the instance was when it got created - it stays in the edit mode until the URL tells so */
  const [createdAtLocation, setCreatedAtLocation] = useState<string>();
  const requestedMode: InstanceMode =
    isNewInstance || createdAtLocation === location.key ? "edit" : (modeFromUrl(searchParams) ?? preferredMode);
  const requestMode = useCallback(
    (target: InstanceMode, preferred: InstanceMode = preferredMode) => {
      if (target === requestedMode) {
        return;
      }
      setSearchParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          URL_MODES.forEach((urlMode) => next.delete(urlMode));
          if (target !== "read" || preferred !== "read") {
            next.set(target, "1");
          }
          return next;
        },
        { replace: true },
      );
    },
    [preferredMode, requestedMode, setSearchParams],
  );
  /** Shows the comments on the instance as a whole */
  const [isInstanceCommentsOpen, setIsInstanceCommentsOpen] = useState(true);
  const [currentFieldValues, setCurrentFieldValues] =
    useState<InstanceFieldValues>(emptyInstanceFieldValues);
  /** Whether the values of the loaded instance (or its draft) were taken over - they are empty until then */
  const [isFieldValuesReady, setIsFieldValuesReady] = useState(false);
  /** The property of the type of the new instance which names its instances */
  const [newInstanceLabelProperty, setNewInstanceLabelProperty] = useState<string>();

  const [instance, setInstance] = useState<InstanceDetailData | undefined>(
    () =>
      isNewInstance
        ? {
            instanceId,
            type: newInstanceType,
            instanceName: "New instance",
            space: newInstanceSpace ?? "",
            permissions: "",
            releaseStatus: "in progress",
            directLinks: [],
          }
        : undefined,
  );
  /** Flags the instance as favorite (or removes the flag) - shown right away and reverted if the backend rejects it */
  const handleToggleFavorite = () => {
    const favorite = !instance?.favorite;
    const show = (value: boolean) => {
      setInstance((previous) => previous && { ...previous, favorite: value });
      // The list of instances shows the same star
      updateListedInstance(instanceId, { favorite: value });
    };
    show(favorite);
    getAccessToken()
      .then((token) => setFavorite(token, instanceId, favorite))
      .catch((e: unknown) => {
        console.error("Failed to change the favorite", e);
        show(!favorite);
      });
  };
  const permissions = instance?.permissions.split(",").map((permission) => permission.trim()) ?? [];
  const canEdit = permissions.includes("Edit");
  /** Whether the user may invite others to review the instance */
  const canReview = permissions.includes("Review");
  // The invitations are only shown with the right to invite (also when requested by the URL)
  const isReviewMode = requestedMode === "review" && canReview;
  // A new instance is created by the user - an existing one is only edited with the right to edit it (also when
  // requested by the URL or an unsaved draft)
  const isEditMode = requestedMode === "edit" && (isNewInstance || canEdit);
  const savedSpace = isNewInstance ? (newInstanceSpace ?? "") : (instance?.space ?? "");
  const selectedSpace = spaceOverride ?? savedSpace;
  const spaceChanged = isEditMode && spaceOverride !== undefined && spaceOverride !== savedSpace;
  const canRelease = permissions.includes("Release");
  /** Whether the user may read and write comments (reviewers and above) */
  const canComment = permissions.includes("Comment");
  /** Whether the user may delete the comments of others (the authors can always delete their own ones) */
  const canModerateComments = permissions.includes("Manage");
  const comments = useInstanceComments(instanceId, canComment && !isNewInstance);

  useEffect(() => {
    setIsInstanceCommentsOpen(true);
  }, [instanceId]);
  // The release tree is only shown with the right to release the instance (also when requested by the URL)
  const isReleaseMode = requestedMode === "release" && canRelease;
  const isRawMode = requestedMode === "raw";
  const isInfoMode = requestedMode === "info";
  // Falls back to the read mode if the user lacks the permission for the mode requested
  const mode = firstAllowedMode([
    ["review", isReviewMode],
    ["info", isInfoMode],
    ["release", isReleaseMode],
    ["raw", isRawMode],
    ["edit", isEditMode],
  ]);
  /** The linked instance hovered - either in the form or in the outgoing links */
  const [layoutEl, setLayoutEl] = useState<HTMLDivElement | null>(null);
  // The link panels can be reduced to a slim rail to give the instance more room - kept while going through instances
  const [collapsedSides, setCollapsedSides] = useSessionStorage<CollapsedSides>(
    COLLAPSED_SIDES_KEY,
    NO_COLLAPSED_SIDES,
  );
  const toggleSide = (side: keyof CollapsedSides) =>
    setCollapsedSides((current) => ({ ...current, [side]: !current[side] }));
  // New instances are only loading while the fields of their type are fetched
  const [loading, setLoading] = useState(!isNewInstance || Boolean(newInstanceType));
  const [loadError, setLoadError] = useState<string>();
  /** The HTTP status the instance was refused with - to tell a missing instance (404) apart from other failures */
  const [loadErrorStatus, setLoadErrorStatus] = useState<number>();
  const [loadedIncomingLinks, setIncomingLinks] = useState<IncomingLinks[]>([]);
  const [incomingLinksLoading, setIncomingLinksLoading] =
    useState(!isNewInstance);
  const [incomingLinksError, setIncomingLinksError] = useState<string>();
  /** The groups of incoming links whose following page is being loaded (by property and type) */
  const [incomingLinksLoadingMore, setIncomingLinksLoadingMore] = useState<
    Set<string>
  >(new Set());
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmSave, setConfirmSave] = useState(false);
  const [saveIncludedIds, setSaveIncludedIds] = useState<string[]>([]);
  const [saveError, setSaveError] = useState<string>();

  useEffect(() => {
    if (isNewInstance) {
      return;
    }

    let cancelled = false;
    getAccessToken()
      .then((token) => fetchInstance(token, instanceId))
      .then((loaded) => !cancelled && setInstance(loaded))
      .catch((e: unknown) => {
        console.error("Failed to load the instance", e);
        if (!cancelled) {
          setLoadError(e instanceof Error ? e.message : String(e));
          setLoadErrorStatus(e instanceof HttpError ? e.status : undefined);
        }
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [getAccessToken, instanceId, isNewInstance]);

  // A new instance is filled in with the (empty) fields of its type - and shown with the name and color of the type
  useEffect(() => {
    if (!isNewInstance || !newInstanceType) {
      return;
    }

    let cancelled = false;
    getAccessToken()
      .then((token) =>
        Promise.all([
          fetchTypeFields(token, newInstanceType),
          fetchTypes(token),
        ]),
      )
      .then(([fields, types]) => {
        if (cancelled) {
          return;
        }
        const type = types.find((t) => t.identifier === newInstanceType);
        setNewInstanceLabelProperty(type?.labelProperty);
        setInstance((current) =>
          current && {
            ...current,
            type: typeLabel(type ?? { identifier: newInstanceType }),
            typeColor: type?.color,
            typeDescription: type?.description,
            fields,
          },
        );
      })
      .catch((e: unknown) => {
        console.error("Failed to load the fields of the type", e);
        if (!cancelled) {
          setLoadError(e instanceof Error ? e.message : String(e));
        }
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [getAccessToken, isNewInstance, newInstanceType]);

  useEffect(() => {
    if (isNewInstance) {
      return;
    }

    let cancelled = false;
    getAccessToken()
      .then((token) => fetchIncomingLinks(token, instanceId))
      .then((loaded) => !cancelled && setIncomingLinks(loaded))
      .catch((e: unknown) => {
        console.error("Failed to load the incoming links", e);
        if (!cancelled) {
          setIncomingLinksError(e instanceof Error ? e.message : String(e));
        }
      })
      .finally(() => !cancelled && setIncomingLinksLoading(false));
    return () => {
      cancelled = true;
    };
  }, [getAccessToken, instanceId, isNewInstance]);

  /** Reloads the instance after it was replaced in the raw mode - its fields and links are shown as stored by the core. */
  const reloadInstance = useCallback(() => {
    getAccessToken()
      .then((token) => fetchInstance(token, instanceId))
      .then(setInstance)
      .catch((e: unknown) => console.error("Failed to reload the instance", e));
  }, [getAccessToken, instanceId]);

  const loadMoreIncomingLinks = useCallback(
    (property: string, type: IncomingLinksOfType) => {
      const marker = type.nextMarker;
      if (!marker) {
        return;
      }
      const key = `${property} ${type.typeIdentifier}`;
      setIncomingLinksLoadingMore((prev) => new Set(prev).add(key));
      getAccessToken()
        .then((token) => fetchIncomingLinks(token, instanceId, marker))
        .then((nextPage) =>
          setIncomingLinks((current) =>
            appendIncomingLinks(
              current,
              property,
              type.typeIdentifier,
              nextPage,
            ),
          ),
        )
        .catch((e: unknown) =>
          console.error("Failed to load more incoming links", e),
        )
        .finally(() =>
          setIncomingLinksLoadingMore((prev) => {
            const next = new Set(prev);
            next.delete(key);
            return next;
          }),
        );
    },
    [getAccessToken, instanceId],
  );

  const isLoadingMoreIncomingLinks = useCallback(
    (property: string, typeIdentifier: string) =>
      incomingLinksLoadingMore.has(`${property} ${typeIdentifier}`),
    [incomingLinksLoadingMore],
  );

  // The links the backend can't tell about - from unsaved instances, or to this one while it is not saved
  const incomingLinks = useMemo(
    () =>
      mergeIncomingLinks(
        incomingLinksWithDraftChanges(instanceId, loadedIncomingLinks, getDraft),
        clientIncomingLinks(instanceId, unsavedDrafts, linkedFrom[instanceId]),
      ),
    [getDraft, instanceId, linkedFrom, loadedIncomingLinks, unsavedDrafts],
  );

  const typeColor =
    instance?.typeColor || (instance && typeColors[instance.type]) || "var(--mg-type-fallback)";

  // A new instance is named by the value of the label field of its type as it is filled in.
  // Until then the title is "New instance". A stored instance with no label keeps its id.
  const newInstanceLabel = newInstanceLabelProperty
    ? currentFieldValues[newInstanceLabelProperty]
    : undefined;
  const instanceName =
    isNewInstance && instance
      ? typeof newInstanceLabel === "string" && newInstanceLabel.trim()
        ? newInstanceLabel.trim()
        : "New instance"
      : instance?.instanceName;

  const breadcrumbTrail = useBreadcrumbTrail(
    instanceId,
    instanceName,
    typeColor,
  );

  const fields = useMemo(() => instance?.fields ?? [], [instance]);

  // Unsupported fields are shown separately (alphabetically) at the bottom of the view
  const supportedFields = useMemo(
    () => fields.filter((field) => field.kind !== "UNSUPPORTED"),
    [fields],
  );
  // Those without a value are left out
  const unsupportedFields = useMemo(
    () => unsupportedFieldsWithValue(fields, currentFieldValues),
    [fields, currentFieldValues],
  );

  /** The errors of the last validation by the identifier of the field they concern */
  const fieldErrors = useMemo(
    () => validationErrorsByField(instance?.validation),
    [instance],
  );
  /** The properties with a comment thread at their field - the comments on other properties are listed in the overview */
  const fieldProperties = useMemo(
    () => new Set(supportedFields.map((field) => field.identifier)),
    [supportedFields],
  );
  const fieldLabels = useMemo(
    () => new Map(fields.map((field) => [field.identifier, field.label])),
    [fields],
  );
  /** The labels of the link fields - kept with the draft, so the instances it links to can tell how */
  const linkFieldLabels = useMemo(
    () =>
      Object.fromEntries(
        fields
          .filter((field) => field.kind === "LINK" || field.kind === "LINKS")
          .map((field) => [field.identifier, field.label]),
      ),
    [fields],
  );
  /** The fields and the identifiers - as their changes are named */
  const changeLabels = useMemo(
    () => [...fields, { identifier: IDENTIFIER, label: IDENTIFIERS_LABEL }],
    [fields],
  );

  const savedIdentifiers = useMemo(() => instance?.identifiers ?? [], [instance]);
  // The identifiers are edited (and saved) like a field - the backend only adds them though
  const savedFieldValues = useMemo<InstanceFieldValues>(
    () => ({
      ...Object.fromEntries(
        fields.map((field) => [field.identifier, field.value ?? null]),
      ),
      [IDENTIFIER]: savedIdentifiers,
    }),
    [fields, savedIdentifiers],
  );

  const setFieldValue = useCallback((identifier: string, value: unknown) => {
    setCurrentFieldValues((values) => ({ ...values, [identifier]: value }));
  }, []);

  const resetToSaved = useCallback(() => {
    setCurrentFieldValues(savedFieldValues);
    setSpaceOverride(undefined);
    if (requestedMode === "edit") {
      requestMode("read");
    }
  }, [requestedMode, requestMode, savedFieldValues, setSpaceOverride]);

  useEffect(() => {
    if (!instanceId) {
      return;
    }

    setIsFieldValuesReady(instance !== undefined);
    const draft = getDraft(instanceId);

    if (draft?.rawJson !== undefined) {
      setCurrentFieldValues(savedFieldValues);
      setBaseline(savedFieldValues);
      requestMode("raw");
      return;
    }

    if (draft) {
      // Drafts kept before the identifiers were editable don't change them
      setCurrentFieldValues({ [IDENTIFIER]: savedFieldValues[IDENTIFIER], ...draft.fieldValues });
      setBaseline(savedFieldValues);
      if (draft.moveToSpace) {
        setSpaceOverride(draft.moveToSpace);
      }
      requestMode("edit");
      return;
    }

    setCurrentFieldValues(savedFieldValues);
    setBaseline(savedFieldValues);
    // Only re-initialize when navigating between instances or once the instance is loaded — not when unrelated
    // drafts are added (getDraft identity changes would exit edit mode otherwise).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedFieldValues, instanceId, isNewInstance]);

  const changedFieldKeys = useMemo(() => {
    if (!isEditMode) {
      return new Set<string>();
    }

    return new Set(getChangedInstanceFieldKeys(currentFieldValues, baseline));
  }, [baseline, currentFieldValues, isEditMode]);

  const changedFieldLabels = useMemo(
    () => getChangedInstanceFieldLabels(currentFieldValues, baseline, changeLabels),
    [baseline, currentFieldValues, changeLabels],
  );
  const pendingChangeLabels = useMemo(
    () => [...(spaceChanged ? ["Space"] : []), ...changedFieldLabels],
    [changedFieldLabels, spaceChanged],
  );

  // Links to instances not saved yet are listed as well - flagged as new
  const outgoingLinks = useMemo(
    () =>
      outgoingLinksWithDrafts(
        instance?.directLinks ?? [],
        fields
          .filter((field) => field.kind === "LINK" || field.kind === "LINKS")
          .map((field) => ({ ...field, value: currentFieldValues[field.identifier] })),
        getDraft,
      ),
    [currentFieldValues, fields, getDraft, instance?.directLinks],
  );

  const linkTypeIdentifier = isNewInstance ? newInstanceType : instance?.typeIdentifier;

  /** The open instance as other instances link to it - flagged as new while it is not saved */
  const linkTarget = useMemo<LinkedInstance | undefined>(
    () =>
      instance && {
        instanceId,
        instanceName: instanceName ?? instance.instanceName,
        type: instance.type,
        typeColor: instance.typeColor,
        space: savedSpace,
        ...(isNewInstance ? { isDraft: true, isNew: true } : {}),
      },
    [instance, instanceId, instanceName, isNewInstance, savedSpace],
  );

  const rawDraft = getDraft(instanceId)?.rawJson;
  const validationResults =
    !isNewInstance && instance?.validation && instance.validation.length > 0
      ? instance.validation
      : undefined;
  const hasUnsavedChanges =
    (isEditMode && (changedFieldKeys.size > 0 || spaceChanged)) || rawDraft !== undefined;
  const unsavedChangeLabels =
    rawDraft !== undefined ? [RAW_JSON_LABEL] : pendingChangeLabels;
  const hasReverseLinks = incomingLinksLoading
    ? getDraft(instanceId)?.hasReverseLinks
    : incomingLinks.some((group) =>
        group.types.some((entry) => (entry.total ?? entry.links.length) > 0),
      );

  useEffect(() => {
    if (!instanceId || !instance || !isEditMode) {
      return;
    }

    // The form is still the empty initial values until the loaded instance, or its stored draft, is taken over.
    // Removing here would drop a draft that was restored for this session.
    if (!isFieldValuesReady) {
      return;
    }

    if (!areInstanceFieldValuesEqual(currentFieldValues, baseline) || spaceChanged) {
      // The draft is named by the label as edited - so the links to the instance show it before it is saved
      const labelField = fields.find((field) => field.labelProperty);
      const editedLabel = labelField ? currentFieldValues[labelField.identifier] : undefined;
      upsertDraft({
        instanceId,
        instanceName:
          typeof editedLabel === "string" && editedLabel.trim()
            ? editedLabel.trim()
            : (instanceName ?? instance.instanceName),
        type: instance.type,
        typeColor: instance.typeColor,
        fieldValues: currentFieldValues,
        baseline,
        updatedAt: Date.now(),
        isNew: isNewInstance,
        typeIdentifier: isNewInstance ? newInstanceType : undefined,
        space: isNewInstance ? (spaceChanged ? selectedSpace : newInstanceSpace) : undefined,
        moveToSpace: !isNewInstance && spaceChanged ? selectedSpace : undefined,
        changedFieldLabels: pendingChangeLabels,
        hasReverseLinks,
        linkFieldLabels,
      });
      return;
    }

    // A reverted space change must not stay on the draft. An instance created for a link is kept even if
    // nothing is filled in yet - it is linked already.
    const storedDraft = getDraft(instanceId);
    if (storedDraft?.moveToSpace || (isNewInstance && storedDraft && storedDraft.space !== newInstanceSpace)) {
      if (!newInstanceSpace && !storedDraft.rawJson) {
        removeDraft(instanceId);
        return;
      }
      upsertDraft({
        ...storedDraft,
        space: isNewInstance ? newInstanceSpace : undefined,
        moveToSpace: undefined,
        changedFieldLabels: pendingChangeLabels,
      });
      return;
    }
    if (!newInstanceSpace) {
      removeDraft(instanceId);
    }
  }, [
    baseline,
    pendingChangeLabels,
    currentFieldValues,
    selectedSpace,
    spaceChanged,
    instance,
    instanceId,
    hasReverseLinks,
    instanceName,
    isEditMode,
    fields,
    linkFieldLabels,
    isFieldValuesReady,
    isNewInstance,
    newInstanceSpace,
    newInstanceType,
    removeDraft,
    upsertDraft,
  ]);

  const handleLinkClick = (linkedInstanceId: string) => {
    navigate(`/editor/instances/${linkedInstanceId}${modeSearch(requestedMode)}`);
  };

  const fieldAlternatives = useFieldAlternatives(
    instance?.alternatives,
    currentFieldValues,
    setFieldValue,
  );

  if (loading) {
    return (
      <>
        <div className="text-center py-4">
          <Spinner animation="border" size="sm" role="status" className="me-2" />
          Loading instance...
        </div>
        <UnsavedInstancesPanel
          currentInstanceId={instanceId}
          onDiscardCurrent={resetToSaved}
        />
      </>
    );
  }

  if (!instance) {
    return (
      <>
        <InstanceUnavailable instanceId={instanceId} error={loadError} status={loadErrorStatus} />
        <UnsavedInstancesPanel
          currentInstanceId={instanceId}
          onDiscardCurrent={resetToSaved}
        />
      </>
    );
  }

  const handleCopyId = () => {
    navigator.clipboard.writeText(instanceId || "");
  };

  /** Keeps the JSON edited in the raw mode as a draft - so it is listed with the unsaved instances. */
  const handleRawDraftChange = (rawJson: string | undefined) => {
    if (rawJson === undefined) {
      removeDraft(instanceId);
      return;
    }
    upsertDraft({
      instanceId,
      instanceName: instanceName ?? instance.instanceName,
      type: instance.type,
      typeColor: instance.typeColor,
      fieldValues: savedFieldValues,
      updatedAt: Date.now(),
      changedFieldLabels: [RAW_JSON_LABEL],
      rawJson,
      hasReverseLinks,
      linkFieldLabels,
    });
  };

  const handleRawSaved = () => {
    removeDraft(instanceId);
    reloadInstance();
  };

  /** Leaves the current mode - unsaved changes (of the fields or the JSON) are discarded after confirmation. */
  const leaveMode = () => {
    if (
      hasUnsavedChanges &&
      !window.confirm(
        `Discard the unsaved changes of ${instanceName}?`,
      )
    ) {
      return false;
    }
    removeDraft(instanceId);
    setCurrentFieldValues(savedFieldValues);
    return true;
  };

  const switchMode = (target: InstanceMode) => {
    if (target === requestedMode || !leaveMode()) {
      return;
    }
    if (target === "edit") {
      setBaseline(savedFieldValues);
    }
    // Only an explicit choice changes the mode the next instances are opened in
    setPreferredMode(target);
    rememberPreferredInstanceMode(target);
    requestMode(target, target);
  };

  // A failure to load the comments is always shown - the fields can't tell about their comments without them
  const showInstanceComments = isInstanceCommentsOpen || comments.loadError !== undefined;
  /** The comments listed at the instance: those on the instance itself and on properties which aren't shown as fields */
  const instanceCommentCount = comments.comments.filter(
    (comment) => !comment.property || !fieldProperties.has(comment.property),
  ).length;

  const fieldComments = (field: InstanceField) =>
    canComment && !comments.loadError ? (
      <FieldComments
        key={instanceId}
        comments={comments}
        property={field.identifier}
        canModerate={canModerateComments}
        subject={field.label}
      />
    ) : null;

  const modeTitles: Record<InstanceMode, string> = {
    read: "Read",
    edit: "Edit",
    raw: canEdit ? "Show and edit the raw JSON" : "Show the raw JSON",
    release: "Release",
    info: "Information",
    review: "Review",
  };

  /** The modes that need a permission - and what the user may not do without it */
  const modePermissions: Partial<Record<InstanceMode, { permitted: boolean; action: string }>> = {
    edit: { permitted: canEdit, action: "edit this instance" },
    release: { permitted: canRelease, action: "release this instance" },
    review: { permitted: canReview, action: "invite reviewers for this instance" },
  };

  const handleSave = () => {
    // Only the changed fields are sent - the other properties of the instance are kept as they are (all the fields
    // filled in for a new instance)
    const changes = Object.fromEntries(
      [...changedFieldKeys].map((key) => [key, currentFieldValues[key] ?? null]),
    );
    setSaving(true);
    setSaveError(undefined);
    return getAccessToken()
      .then(async (token) => {
        if (isNewInstance) {
          return createInstance(
            token,
            instanceId,
            newInstanceType,
            changes,
            spaceChanged ? selectedSpace : newInstanceSpace,
          );
        }
        // Fields first, then the move, so the instance that lands in the new space already has them
        if (changedFieldKeys.size > 0) {
          const updated = await updateInstance(token, instanceId, changes);
          if (!spaceChanged) {
            return updated;
          }
        }
        if (spaceChanged) {
          return moveInstance(token, instanceId, selectedSpace);
        }
        return updateInstance(token, instanceId, changes);
      })
      .then((stored) => {
        removeDraft(instanceId);
        // The instances not saved yet don't know they are linked from here - unless told
        recordSavedLinks(
          stored.instanceId,
          clientOutgoingLinks(
            {
              instanceId: stored.instanceId,
              instanceName: stored.instanceName,
              type: stored.type,
              typeColor: stored.typeColor,
              space: stored.space,
            },
            currentFieldValues,
            linkFieldLabels,
          ),
        );
        setSpaceOverride(undefined);
        setInstance(withClientLinks(stored, currentFieldValues));
        if (!isNewInstance) {
          updateListedInstance(instanceId, { space: stored.space });
        }
        // Stays in the edit mode with nothing unsaved - the saved values must not be kept as a draft again until they
        // are replaced by the stored ones
        setBaseline(currentFieldValues);
        if (isNewInstance) {
          setIsNewInstance(false);
          setCreatedAtLocation(location.key);
          addInstance({
            id: instances.length + 1,
            instanceId: stored.instanceId,
            type: stored.type,
            typeColor: stored.typeColor,
            instanceName: stored.instanceName,
            space: stored.space,
            permissions: stored.permissions,
            favorite: false,
            contributed: true,
            releaseStatus: stored.releaseStatus,
          });
          // The instance is known to the core from now on - it is shown as any other instance
          navigate(`/editor/instances/${stored.instanceId}${modeSearch("edit")}`, { replace: true });
        }
        return stored;
      })
      .catch((e: unknown) => {
        console.error("Failed to save the instance", e);
        setSaveError(e instanceof Error ? e.message : String(e));
        throw e;
      })
      .finally(() => setSaving(false));
  };

  const confirmIncludedSave = () => {
    const currentDraft: (typeof unsavedDrafts)[number] = {
      instanceId,
      instanceName: instanceName || instance.instanceName || instanceId,
      type: instance.type,
      fieldValues: currentFieldValues,
      baseline,
      changedFieldLabels: pendingChangeLabels,
      updatedAt: 0,
      isNew: isNewInstance,
      typeIdentifier: isNewInstance ? newInstanceType : undefined,
      space: isNewInstance ? (spaceChanged ? selectedSpace : newInstanceSpace) : selectedSpace,
      moveToSpace: !isNewInstance && spaceChanged ? selectedSpace : undefined,
    };
    const catalog = [
      currentDraft,
      ...unsavedDrafts.filter((draft) => draft.instanceId !== instanceId),
    ];
    const ordered = orderDraftsForSave(catalog, saveIncludedIds);
    setConfirmSave(false);
    const failures: string[] = [];
    const createAnotherOf = isNewInstance && createAnother ? newInstanceType : undefined;
    let createAnotherIn: string | undefined;
    void (async () => {
      const token = await getAccessToken();
      let parentError: string | undefined;
      for (const draft of ordered) {
        if (draft.instanceId === instanceId) {
          try {
            const stored = await handleSave();
            createAnotherIn = stored.space;
          } catch (error) {
            parentError = error instanceof Error ? error.message : String(error);
          }
          continue;
        }
        try {
          const stored = await persistUnsavedDraft(token, draft);
          removeDraft(draft.instanceId);
          recordSavedLinks(draft.instanceId, savedDraftLinks(draft));
          if (draft.isNew && isCreatedInstance(stored)) {
            addInstance({
              id: instances.length + 1,
              instanceId: stored.instanceId,
              type: stored.type,
              typeColor: stored.typeColor,
              instanceName: stored.instanceName,
              space: stored.space,
              permissions: stored.permissions,
              favorite: false,
              contributed: true,
              releaseStatus: stored.releaseStatus,
            });
          }
        } catch (error) {
          failures.push(
            `${draft.instanceName}: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
      if (parentError || failures.length > 0) {
        setSaveError(
          [parentError, failures.length > 0 ? `Could not save linked instances. ${failures.join(" ")}` : undefined]
            .filter(Boolean)
            .join(" "),
        );
      } else if (createAnotherOf && createAnotherIn) {
        // Like "Create new instance" with the same type - the id is generated on the client
        navigate(
          `/editor/instances/${crypto.randomUUID()}?new=1&type=${encodeURIComponent(createAnotherOf)}` +
            `&space=${encodeURIComponent(createAnotherIn)}&another=1`,
        );
      }
    })();
  };

  const handleDelete = async () => {
    const token = await getAccessToken();
    await deleteInstance(token, instanceId);
    removeDraft(instanceId);
    deleteInstances([instanceId]);
    navigate("/editor");
  };

  /** Removes a stored identifier right away - the other unsaved changes are kept. */
  const handleRemoveIdentifier = async (identifier: string) => {
    const token = await getAccessToken();
    const stored = await removeIdentifier(token, instanceId, identifier);
    // The draft keeps the identifiers as edited - the removed one would come back as an added one otherwise
    const draft = getDraft(instanceId);
    if (draft && draft.rawJson === undefined) {
      upsertDraft({
        ...draft,
        fieldValues: withoutIdentifier(draft.fieldValues, identifier),
        baseline: draft.baseline && withoutIdentifier(draft.baseline, identifier),
      });
    }
    setInstance(stored);
  };

  /** Reverts the changed fields - stays in the edit mode (like the reset of the raw mode). */
  const handleReset = () => {
    removeDraft(instanceId || "");
    setSaveError(undefined);
    setCurrentFieldValues(baseline);
    setSpaceOverride(undefined);
  };

  const hasOutgoingLinks = outgoingLinks.length > 0;
  const hasIncomingLinks = incomingLinks.some((group) =>
    group.types.some((entry) => (entry.total ?? entry.links.length) > 0),
  );
  const hasLinkedRelationships = hasOutgoingLinks || hasIncomingLinks;
  const isReleasedInstance =
    instance.releaseStatus === "released" || instance.releaseStatus === "has changed";

  const getLinkStatusIcon = () => {
    const hasDirectLinks = hasOutgoingLinks;
    const hasReverseLinks = hasIncomingLinks;

    if (hasDirectLinks && hasReverseLinks) {
      return RevDirLinkIcon;
    } else if (hasDirectLinks) {
      return DirLinkIcon;
    } else if (hasReverseLinks) {
      return RevLinkIcon;
    } else {
      return NoLinksIcon;
    }
  };

  return (
    <>
      <div className="instance-detail">
      <div
        className={[
          "instance-detail-layout",
          collapsedSides.incoming && "instance-detail-layout--incoming-collapsed",
          collapsedSides.outgoing && "instance-detail-layout--outgoing-collapsed",
        ]
          .filter(Boolean)
          .join(" ")}
        ref={setLayoutEl}
      >
        <InstanceLinkConnectors layout={layoutEl} />
        <Breadcrumbs
          items={[
            { id: "__editor__", label: "Editor" },
            ...breadcrumbTrail,
          ]}
          onItemClick={(item, index) => {
            if (index === 0) {
              navigate("/editor");
            } else {
              navigate(`/editor/instances/${item.id}${modeSearch(requestedMode)}`);
            }
          }}
          className="instance-detail-breadcrumbs"
        />
        <aside className="instance-detail-side instance-detail-side--reverse">
          <IncomingLinksPanel
            incomingLinks={incomingLinks}
            loading={incomingLinksLoading}
            error={incomingLinksError}
            onLinkClick={handleLinkClick}
            onLoadMore={loadMoreIncomingLinks}
            isLoadingMore={isLoadingMoreIncomingLinks}
            collapsed={collapsedSides.incoming}
            onToggleCollapsed={() => toggleSide("incoming")}
            footer={
              isEditMode && linkTarget ? (
                <ManageIncomingLinks
                  typeIdentifier={linkTypeIdentifier}
                  target={linkTarget}
                  parentSpace={selectedSpace}
                />
              ) : undefined
            }
          />
        </aside>

        <div className="instance-detail-main">
          <div
            className="instance-focus-panel"
            style={
              { "--instance-type-color": typeColor } as React.CSSProperties
            }
          >
            <div className="instance-header">
              <div className="instance-header-layout">
                <div className="instance-header-type-row">
                  <div className="instance-type-label">
                    <FontAwesomeIcon
                      icon={faCircle}
                      className="instance-type-color-icon me-2"
                      style={{ color: typeColor }}
                    />
                    {instance.type}
                  </div>
                  {!isNewInstance && (
                    <fieldset
                      className="instance-header-modes"
                      aria-label="Mode"
                    >
                      {INSTANCE_MODES.map(({ mode: target, icon }) => {
                        // The modes are always shown - so they do not come and go when navigating between instances
                        const missingPermission = modePermissions[target];
                        const disabled = missingPermission !== undefined && !missingPermission.permitted;
                        return (
                          <DisabledHint
                            key={target}
                            reason={disabled ? noPermission(missingPermission.action) : undefined}
                          >
                            <Button
                              variant="link"
                              className={`edit-icon-btn${mode === target ? " edit-icon-btn--active" : ""}`}
                              onClick={() => switchMode(target)}
                              disabled={disabled}
                              aria-label={modeTitles[target]}
                              aria-pressed={mode === target}
                              title={disabled ? undefined : modeTitles[target]}
                            >
                              <FontAwesomeIcon icon={icon} />
                            </Button>
                          </DisabledHint>
                        );
                      })}
                    </fieldset>
                  )}
                  {!isNewInstance && instanceId && (
                    <Link
                      className="btn btn-link edit-icon-btn instance-header-visualizer-link"
                      to={visualizerPath(instanceId)}
                      aria-label="Open in visualizer"
                      title="Open in visualizer"
                    >
                      <FontAwesomeIcon icon={faDiagramProject} />
                    </Link>
                  )}
                </div>
                <div className="instance-header-title-row">
                  <div className="instance-header-title-column">
                    <div className="instance-name-row">
                      <h2 className="instance-name">{instanceName}</h2>
                      {/* A new instance is not known to the core yet - there is nothing to flag */}
                      {!isNewInstance && (
                        <FavoriteButton
                          favorite={Boolean(instance.favorite)}
                          instanceName={instanceName}
                          onToggle={handleToggleFavorite}
                          className="instance-name-favorite"
                        />
                      )}
                    </div>
                    <div className="instance-meta">
                      <div className="mb-1">
                        <strong>ID:</strong> {instanceId}
                        <Button
                          variant="link"
                          size="sm"
                          className="p-0 ms-2"
                          onClick={handleCopyId}
                          aria-label="Copy id"
                          title="Copy id"
                        >
                          <FontAwesomeIcon icon={faCopy} />
                        </Button>
                      </div>
                      {isEditMode && !isReleasedInstance ? (
                        <InstanceSpaceEditor value={selectedSpace} onChange={setSpaceOverride} />
                      ) : (
                        <div className="instance-space-block">
                          <div className="instance-space-line">
                            <span className="instance-space-value" title={instance.space}>
                              <strong>Space:</strong> {instance.space}
                            </span>
                          </div>
                          {isEditMode && isReleasedInstance && (
                            <p className="instance-space-note">
                              Unrelease this instance before changing its space.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="instance-header-status">
                    <img
                      src={getLinkStatusIcon()}
                      alt="Link status"
                      className="link-status-icon"
                    />
                    <InstanceStatusTags
                      releaseStatus={instance.releaseStatus}
                      contributed={instance.contributed}
                    />
                  </div>
                </div>
                <div className="instance-header-sections">
                  {validationResults && (
                    <InstanceValidationSection
                      key={instanceId}
                      validation={validationResults}
                      fieldLabels={fieldLabels}
                    />
                  )}
                  {/* Starts over with the mode - the identifiers added before are not to go unnoticed when editing.
                      Waits for the values since it decides on being expanded when mounted. */}
                  {isFieldValuesReady && (
                    <InstanceIdentifiers
                      key={`${instanceId}-${mode === "edit"}`}
                      instanceId={instanceId}
                      identifiers={identifiersOf(currentFieldValues)}
                      saved={isNewInstance ? [] : savedIdentifiers}
                      isEditMode={mode === "edit"}
                      onChange={(identifiers) => setFieldValue(IDENTIFIER, identifiers)}
                      onRemove={isNewInstance ? undefined : handleRemoveIdentifier}
                    />
                  )}
                </div>
              </div>
            </div>

            {hasUnsavedChanges && (
              <div className="instance-unsaved-summary" role="status">
                <span className="instance-unsaved-summary-title">Unsaved changes</span>
                {unsavedChangeLabels.length > 0 && (
                  <ul className="instance-unsaved-summary-fields">
                    {unsavedChangeLabels.map((label, index) => (
                      <li key={`${label}-${index}`}>{label}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {mode === "review" && <InstanceReview instanceId={instanceId} onInstanceClick={handleLinkClick} />}
            {mode === "info" && <InstanceInfo instanceId={instanceId} />}
            {mode === "release" && (
              <InstanceRelease
                instanceId={instanceId}
                onInstanceClick={handleLinkClick}
              />
            )}
            {mode === "raw" && (
              <RawInstanceEditor
                instanceId={instanceId}
                canEdit={canEdit}
                draftText={rawDraft}
                onDraftChange={handleRawDraftChange}
                onSaved={handleRawSaved}
              />
            )}
            {(mode === "edit" || mode === "read") && (
              <>
                {fields.length === 0 && (
                  <p className="text-muted">
                    {isNewInstance && loadError
                      ? `The fields of the type could not be loaded: ${loadError}`
                      : "This instance has no fields."}
                  </p>
                )}
                {!isEditMode ? (
                  <div className="instance-view">
                    {supportedFields.map((field) => (
                      <div key={field.identifier} {...fieldSectionProps(field)}>
                        {fieldComments(field)}
                        <ViewFieldLabel
                          tooltip={field.tooltip}
                          required={field.required}
                          isLabel={field.labelProperty}
                          validationErrors={fieldErrors.get(field.identifier)}
                        >
                          {field.label}
                        </ViewFieldLabel>
                        <InstanceFieldControl
                          field={field}
                          value={currentFieldValues[field.identifier]}
                          onChange={(value) =>
                            setFieldValue(field.identifier, value)
                          }
                          isEditMode={false}
                          onInstanceClick={handleLinkClick}
                        />
                        <FieldErrors errors={fieldErrors.get(field.identifier)} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="instance-form">
                    {supportedFields.map((field) => (
                      <Form.Group key={field.identifier} {...fieldSectionProps(field)}>
                        {fieldComments(field)}
                        {fieldAlternatives.toggle(field)}
                        <InstanceFieldLabel
                          isChanged={changedFieldKeys.has(field.identifier)}
                          tooltip={field.tooltip}
                          required={field.required}
                          isLabel={field.labelProperty}
                          validationErrors={fieldErrors.get(field.identifier)}
                        >
                          {field.label}
                        </InstanceFieldLabel>
                        <InstanceFieldControl
                          field={field}
                          value={currentFieldValues[field.identifier]}
                          onChange={(value) =>
                            setFieldValue(field.identifier, value)
                          }
                          isEditMode
                          onInstanceClick={handleLinkClick}
                          currentInstanceId={instanceId}
                          parentSpace={selectedSpace || instance.space}
                        />
                        <FieldErrors errors={fieldErrors.get(field.identifier)} />
                        {fieldAlternatives.panel(field)}
                      </Form.Group>
                    ))}

                    {unsupportedFields.length > 0 && (
                      <UnsupportedFieldsSection
                        fields={unsupportedFields}
                        values={currentFieldValues}
                        onChange={setFieldValue}
                        isEditMode
                        changedFieldKeys={changedFieldKeys}
                        fieldErrors={fieldErrors}
                        onInstanceClick={handleLinkClick}
                        fieldAlternatives={fieldAlternatives}
                      />
                    )}

                    {saveError && (
                      <Alert variant="danger" className="mt-3 mb-0">
                        {saveError}
                      </Alert>
                    )}
                    <div className="instance-form-actions">
                      {canEdit && !isNewInstance && (
                        <Button
                          type="button"
                          variant="outline-danger"
                          className="instance-delete-trigger"
                          onClick={() => setConfirmDelete(true)}
                          disabled={saving}
                        >
                          Delete instance
                        </Button>
                      )}
                      {/* "Create another" sits on top of the buttons it applies to */}
                      <div className="instance-form-actions-end">
                        {isNewInstance && (
                          <Form.Check
                            type="checkbox"
                            id={`create-another-${instanceId}`}
                            className="instance-create-another"
                            label="Create another"
                            checked={createAnother}
                            onChange={(e) => setCreateAnother(e.target.checked)}
                            disabled={saving}
                          />
                        )}
                        <div
                          className={`instance-form-actions-commit${changedFieldKeys.size === 0 && !spaceChanged ? " instance-form-actions-commit--unchanged" : ""}`}
                          title={changedFieldKeys.size === 0 && !spaceChanged ? "Nothing to change" : undefined}
                        >
                          <Button
                            type="button"
                            variant="outline-secondary"
                            onClick={handleReset}
                            disabled={(changedFieldKeys.size === 0 && !spaceChanged) || saving}
                          >
                            Discard changes
                          </Button>
                          <Button
                            type="button"
                            variant="dark"
                            onClick={() => {
                              setSaveIncludedIds([instanceId]);
                              setConfirmSave(true);
                            }}
                            disabled={(changedFieldKeys.size === 0 && !spaceChanged) || saving}
                          >
                            {saving && (
                              <Spinner animation="border" size="sm" className="me-2" />
                            )}
                            Save
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {!isEditMode && unsupportedFields.length > 0 && (
                  <UnsupportedFieldsSection
                    fields={unsupportedFields}
                    values={currentFieldValues}
                    onChange={setFieldValue}
                    isEditMode={false}
                    changedFieldKeys={changedFieldKeys}
                    fieldErrors={fieldErrors}
                    onInstanceClick={handleLinkClick}
                  />
                )}
              </>
            )}

            {canComment && !isNewInstance && (
              <div className="instance-footer-sections">
                <InstanceHeaderSection
                  key={instanceId}
                  title="Comments on this instance"
                  count={
                    instanceCommentCount > 0 && (
                      <span className="instance-header-section-count">({instanceCommentCount})</span>
                    )
                  }
                  expanded={showInstanceComments}
                  onToggle={() => setIsInstanceCommentsOpen((open) => !open)}
                  mountOnExpand
                >
                  <InstanceCommentsOverview
                    comments={comments}
                    fieldProperties={fieldProperties}
                    canModerate={canModerateComments}
                  />
                </InstanceHeaderSection>
              </div>
            )}
          </div>
        </div>

        <aside className="instance-detail-side instance-detail-side--direct">
          <InstanceLinksPanel
            links={outgoingLinks}
            onLinkClick={handleLinkClick}
            title="Outgoing Links"
            collapsed={collapsedSides.outgoing}
            onToggleCollapsed={() => toggleSide("outgoing")}
          />
        </aside>
      </div>
      </div>

      <UnsavedInstancesPanel
        currentInstanceId={instanceId}
        onDiscardCurrent={resetToSaved}
        onSaveCurrent={() => handleSave().then(() => undefined)}
      />
      <UnsavedActionDialog
        show={confirmSave}
        action="save"
        scope="one"
        drafts={[
          {
            instanceId,
            instanceName: instanceName || instance.instanceName || instanceId,
            type: instance.type,
            fieldValues: currentFieldValues,
            baseline,
            changedFieldLabels: pendingChangeLabels,
            updatedAt: 0,
            isNew: isNewInstance,
            typeIdentifier: isNewInstance ? newInstanceType : undefined,
            space: isNewInstance ? (spaceChanged ? selectedSpace : newInstanceSpace) : selectedSpace,
            moveToSpace: !isNewInstance && spaceChanged ? selectedSpace : undefined,
          },
          ...unsavedDrafts.filter((draft) => draft.instanceId !== instanceId),
        ]}
        offeredIds={[instanceId]}
        includedIds={saveIncludedIds}
        saveErrors={saveError ? { [instanceId]: saveError } : undefined}
        typeColorFor={() => typeColor}
        linkFieldLabel={(draftId, fieldKey) =>
          draftId === instanceId
            ? fields.find((field) => field.identifier === fieldKey)?.label
            : undefined
        }
        onToggle={(id) => {
          if (id === instanceId) {
            return;
          }
          setSaveIncludedIds((current) =>
            current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
          );
        }}
        onDismiss={() => setConfirmSave(false)}
        onConfirm={confirmIncludedSave}
      />
      <DeleteInstanceModal
        show={confirmDelete && isEditMode}
        instanceName={instanceName ?? instance.instanceName}
        type={instance.type}
        typeColor={typeColor}
        instanceId={instanceId}
        released={isReleasedInstance}
        linked={hasLinkedRelationships}
        onCancel={() => setConfirmDelete(false)}
        onDelete={handleDelete}
      />
    </>
  );
}

/** The fields not supported by the editor (yet) - shown as raw JSON and collapsed by default. */
function UnsupportedFieldsSection({
  fields,
  values,
  onChange,
  isEditMode,
  changedFieldKeys,
  fieldErrors,
  onInstanceClick,
  fieldAlternatives,
}: Readonly<{
  fields: InstanceField[];
  values: InstanceFieldValues;
  onChange: (identifier: string, value: unknown) => void;
  isEditMode: boolean;
  changedFieldKeys: Set<string>;
  fieldErrors: Map<string, FieldValidationError[]>;
  onInstanceClick: (instanceId: string) => void;
  /** The contributions are only offered while editing */
  fieldAlternatives?: FieldAlternativesControls;
}>) {
  const [isExpanded, setIsExpanded] = useState(false);
  // The section is flagged if any of its fields is - so the errors aren't missed while it is collapsed
  const errors = fields.flatMap((field) => fieldErrors.get(field.identifier) ?? []);
  return (
    <div className="instance-unsupported-fields">
      <Button
        type="button"
        variant="link"
        size="sm"
        className="instance-unsupported-fields-toggle p-0"
        onClick={() => setIsExpanded((previous) => !previous)}
        aria-expanded={isExpanded}
        aria-controls="instance-unsupported-fields-list"
      >
        Unsupported fields ({fields.length})
        {errors.length > 0 && <FieldValidationIndicator errors={errors} />}
        <FontAwesomeIcon
          icon={isExpanded ? faChevronUp : faChevronDown}
          className="ms-2 instance-unsupported-fields-toggle-icon"
        />
      </Button>
      <Collapse in={isExpanded}>
        <div id="instance-unsupported-fields-list">
          <div className={isEditMode ? "instance-form" : "instance-view"}>
            {fields.map((field) => {
              const control = (
                <InstanceFieldControl
                  field={field}
                  value={values[field.identifier]}
                  onChange={(value) => onChange(field.identifier, value)}
                  isEditMode={isEditMode}
                  onInstanceClick={onInstanceClick}
                />
              );
              return isEditMode ? (
                <Form.Group key={field.identifier} {...fieldSectionProps(field)}>
                  {fieldAlternatives?.toggle(field)}
                  <InstanceFieldLabel
                    isChanged={changedFieldKeys.has(field.identifier)}
                    tooltip={field.tooltip}
                    required={field.required}
                    validationErrors={fieldErrors.get(field.identifier)}
                  >
                    {field.label}
                  </InstanceFieldLabel>
                  {control}
                  <FieldErrors errors={fieldErrors.get(field.identifier)} />
                  {fieldAlternatives?.panel(field)}
                </Form.Group>
              ) : (
                <div key={field.identifier} {...fieldSectionProps(field)}>
                  <ViewFieldLabel
                    tooltip={field.tooltip}
                    required={field.required}
                    validationErrors={fieldErrors.get(field.identifier)}
                  >
                    {field.label}
                  </ViewFieldLabel>
                  {control}
                  <FieldErrors errors={fieldErrors.get(field.identifier)} />
                </div>
              );
            })}
          </div>
        </div>
      </Collapse>
    </div>
  );
}

/** The values without the identifier - unchanged if they have no identifiers (a draft stored before they were edited). */
function withoutIdentifier(values: InstanceFieldValues, identifier: string): InstanceFieldValues {
  return IDENTIFIER in values
    ? { ...values, [IDENTIFIER]: identifiersOf(values).filter((i) => i !== identifier) }
    : values;
}

/** The identifiers among the values of the fields - also of a draft stored before they were edited. */
function identifiersOf(values: InstanceFieldValues): string[] {
  const identifiers = values[IDENTIFIER];
  return Array.isArray(identifiers) ? identifiers.filter((i): i is string => typeof i === "string") : [];
}

function fieldSectionProps(field: InstanceField) {
  return {
    className: "mb-4 instance-field-section",
    "data-instance-field": field.label.trim(),
  };
}

/** Marks the field the instance is named by. */
function LabelTag() {
  return (
    <span className="instance-field-label-tag" title="The instance is named by this field">
      Label
    </span>
  );
}

function RequiredMark() {
  return (
    <span className="instance-field-required text-danger" title="Required">
      <span aria-hidden="true"> *</span>
      <span className="visually-hidden"> required</span>
    </span>
  );
}

/** The label of a field in the read mode - flagged if the validation reports errors for the field. */
function ViewFieldLabel({
  children,
  tooltip,
  required = false,
  isLabel = false,
  validationErrors,
}: Readonly<{
  children: React.ReactNode;
  tooltip?: string;
  required?: boolean;
  isLabel?: boolean;
  validationErrors?: FieldValidationError[];
}>) {
  return (
    <div className="view-label" title={tooltip}>
      {children}
      {required && <RequiredMark />}
      {isLabel && <LabelTag />}
      {validationErrors && <FieldValidationIndicator errors={validationErrors} />}
    </div>
  );
}

function FieldErrors({ errors }: Readonly<{ errors?: FieldValidationError[] }>) {
  return errors ? <FieldValidationErrors errors={errors} /> : null;
}

function InstanceFieldLabel({
  children,
  isChanged = false,
  tooltip,
  required = false,
  isLabel = false,
  validationErrors,
}: Readonly<{
  children: React.ReactNode;
  isChanged?: boolean;
  tooltip?: string;
  required?: boolean;
  isLabel?: boolean;
  validationErrors?: FieldValidationError[];
}>) {
  return (
    <Form.Label
      className={`view-label${isChanged ? " instance-field-label--changed" : ""}`}
      title={tooltip}
    >
      {children}
      {required && <RequiredMark />}
      {isLabel && <LabelTag />}
      {validationErrors && <FieldValidationIndicator errors={validationErrors} />}
      {isChanged && (
        <span className="instance-field-label-changed-badge">Unsaved</span>
      )}
    </Form.Label>
  );
}

/** Confirms deletion of the open instance. Warns when links or a released copy would go with it. */
function DeleteInstanceModal({
  show,
  instanceName,
  type,
  typeColor,
  instanceId,
  released,
  linked,
  onCancel,
  onDelete,
}: Readonly<{
  show: boolean;
  instanceName: string;
  type: string;
  typeColor: string;
  instanceId: string;
  released: boolean;
  linked: boolean;
  onCancel: () => void;
  onDelete: () => Promise<void>;
}>) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (show) {
      setError(undefined);
      setDeleting(false);
    }
  }, [show]);

  const submit = () => {
    setDeleting(true);
    setError(undefined);
    onDelete()
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : String(e));
        setDeleting(false);
      });
  };

  return (
    <Modal
      show={show}
      onHide={() => {
        if (!deleting) {
          onCancel();
        }
      }}
      centered
      animation={false}
      keyboard={!deleting}
      backdrop={deleting ? "static" : true}
      aria-labelledby="delete-instance-title"
      aria-describedby="delete-instance-description"
    >
      <Modal.Header closeButton>
        <Modal.Title id="delete-instance-title">Delete instance?</Modal.Title>
      </Modal.Header>
      <Modal.Body id="delete-instance-description">
        <p className="instance-delete-lead">
          You are about to permanently delete <strong>{instanceName}</strong>.
        </p>
        <div className="instance-delete-identity">
          <div className="instance-delete-identity-row">
            <span className="instance-delete-identity-label">Type:</span>
            <FontAwesomeIcon
              icon={faCircle}
              className="instance-type-color-icon"
              style={{ color: typeColor }}
              aria-hidden="true"
            />
            <span>{type}</span>
          </div>
          <div className="instance-delete-identity-row">
            <span className="instance-delete-identity-label">ID:</span>
            <span className="instance-delete-identity-id">{instanceId}</span>
          </div>
        </div>
        {(linked || released) && (
          <div className="instance-delete-warnings">
            {linked && (
              <p className="instance-delete-warning">
                <FontAwesomeIcon icon={faTriangleExclamation} aria-hidden="true" />
                <span>
                  Linked incoming and outgoing relationships will be removed with this instance.
                </span>
              </p>
            )}
            {released && (
              <p className="instance-delete-warning">
                <FontAwesomeIcon icon={faTriangleExclamation} aria-hidden="true" />
                <span>
                  This instance is released. Deleting it will also remove it from search.
                </span>
              </p>
            )}
          </div>
        )}
        <p className="instance-delete-irreversible">This action cannot be undone.</p>
        {error && (
          <Alert variant="danger" className="mt-3 mb-0">
            {error}
          </Alert>
        )}
      </Modal.Body>
      <Modal.Footer>
        <Button type="button" variant="outline-secondary" onClick={onCancel} disabled={deleting}>
          Cancel
        </Button>
        <Button
          type="button"
          variant="danger"
          onClick={submit}
          disabled={deleting}
          aria-busy={deleting}
        >
          {deleting && (
            <Spinner animation="border" size="sm" role="status" className="me-2" />
          )}
          {deleting ? "Deleting…" : "Delete instance"}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
