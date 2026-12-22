import React, { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { Alert, Button, Col, Collapse, Form, Modal, Row, Spinner, Table } from "react-bootstrap";
import { useNavigate, useSearchParams } from "react-router-dom";
import { instanceListSearch } from "./instanceListUrl";
import { typeColors } from "./typeColors";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faChevronDown,
  faChevronUp,
  faCircle,
  faClipboardCheck,
  faCode,
  faCopy,
  faEye,
  faFilter,
  faPen,
  faRocket,
  faSortDown,
  faSortUp,
  faStar as faStarSolid,
  faTriangleExclamation,
  faXmark,
  IconDefinition,
} from "@fortawesome/free-solid-svg-icons";
import { faStar as faStarRegular } from "@fortawesome/free-regular-svg-icons";
import RawInstanceEditor from "../../components/RawInstanceEditor";
import { useAuth } from "../../contexts/AuthContext";
import { InstanceSort, useInstances } from "../../contexts/InstancesContext";
import { useUnsavedInstances } from "../../contexts/UnsavedInstancesContext";
import { SearchBar } from "../../components/SearchBar";
import UnsavedInstancesPanel from "../../components/UnsavedInstancesPanel";
import { InstanceFilterPanel } from "../../components/InstanceFilterPanel";
import { FilterPill } from "../../components/FilterPill";
import InstanceFieldControl from "../../components/InstanceFieldControl";
import { useInfiniteScroll } from "../../hooks/useInfiniteScroll";
import { MOBILE_VIEWPORT_QUERY, useMediaQuery } from "../../hooks/useMediaQuery";
import { useTypes } from "../../hooks/useTypes";
import { useSpaces } from "../../hooks/useSpaces";
import { typeLabel } from "../../services/types";
import {
  batchDelete,
  fetchInstance,
  InstanceDetail,
  InstanceField,
  InstanceSortBy,
  moveInstance,
} from "../../services/instances";
import BulkMoveDialog, { moveBlockedSummary, moveDisabledReason } from "./BulkMoveDialog";
import { QuerySpace } from "../../services/queries";
import { useQuerySpaces } from "../query-builder/useQueryBuilderData";
import { Timestamp } from "../../components/Timestamp";
import { InstanceStatusTags } from "../../components/InstanceStatusTags";
import { InstanceSummary, ReleaseStatus } from "./editorMockData";
import { DisabledHint, noPermission } from "../../components/DisabledHint";
import { EDITOR_BREADCRUMB_TRAIL_KEY } from "./editorConstants";
import "../query-builder/SharedQueries.css";
import "./EditorHome.css";

const BREADCRUMB_TRAIL_STORAGE_KEY = EDITOR_BREADCRUMB_TRAIL_KEY;

type InstanceFilters = {
  types: string[];
  spaces: string[];
  permissions: string[];
  releaseStatuses: string[];
};

const SORT_FIELDS: Array<{ by: InstanceSortBy; label: string }> = [
  { by: "LAST_MODIFICATION", label: "Last modified" },
  { by: "TYPE", label: "Type" },
  { by: "NAME", label: "Instance name" },
];

function sortDirectionLabel(field: InstanceSortBy, direction: InstanceSort["direction"]) {
  if (field === "LAST_MODIFICATION") {
    return direction === "DESC" ? "Newest first" : "Oldest first";
  }
  return direction === "ASC" ? "A to Z" : "Z to A";
}

/** The field to sort by, and the direction of that order. Last modified, newest first, is the default. */
function InstanceSortControl({
  sort,
  onField,
  onToggleDirection,
}: Readonly<{
  sort: InstanceSort | null;
  onField: (field: InstanceSortBy) => void;
  onToggleDirection: () => void;
}>) {
  const field = sort?.by ?? "LAST_MODIFICATION";
  const direction = sort?.direction ?? "DESC";
  const label = sortDirectionLabel(field, direction);
  const opposite = sortDirectionLabel(field, direction === "ASC" ? "DESC" : "ASC");
  return (
    <div className="instances-sort">
      <label htmlFor="instance-sort-field">Sort</label>
      <Form.Select
        id="instance-sort-field"
        size="sm"
        aria-label="Sort instances"
        value={field}
        onChange={(event) => onField(event.target.value as InstanceSortBy)}
      >
        {SORT_FIELDS.map((option) => (
          <option key={option.by} value={option.by}>
            {option.label}
          </option>
        ))}
      </Form.Select>
      <Button
        type="button"
        variant="outline-secondary"
        size="sm"
        onClick={onToggleDirection}
        aria-label={`${label}. Switch to ${opposite}`}
      >
        <FontAwesomeIcon
          icon={direction === "ASC" ? faSortUp : faSortDown}
          className={`instances-sort-icon instances-sort-icon--${direction === "ASC" ? "up" : "down"}`}
          aria-hidden="true"
        />
        {label}
      </Button>
    </div>
  );
}

export default function EditorHome() {
  const navigate = useNavigate();
  // const location = useLocation();
  const {
    instances,
    total,
    loading,
    hasMore,
    loadingMore,
    loadMore,
    searchTerm,
    setSearchTerm,
    reloadInstances,
    typeFilter,
    setTypeFilter,
    spaceFilter,
    setSpaceFilter,
    favoritesOnly,
    setFavoritesOnly,
    contributedOnly,
    setContributedOnly,
    releaseStatusFilter,
    setReleaseStatusFilter,
    sort,
    setSort,
    toggleFavorite,
    updateInstance,
    deleteInstances,
  } = useInstances({ load: true });
  const { getAccessToken } = useAuth();
  const { removeDraft } = useUnsavedInstances();
  // Filtering by a type without instances can't lead to any result
  const types = useTypes(true);
  const spaces = useSpaces();
  const querySpaces = useQuerySpaces();
  const [searchQuery, setSearchQuery] = useState<string>(searchTerm);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyId = (instanceId: string) => {
    navigator.clipboard.writeText(instanceId);
    setCopiedId(instanceId);
    setTimeout(() => setCopiedId(null), 2000);
  };
  const [selectedInstances, setSelectedInstances] = useState<Set<string>>(
    new Set(),
  );
  const [searchParams, setSearchParams] = useSearchParams();
  const [previewInstanceId, setPreviewInstanceId] = useState<string | null>(null);
  const [expandedCardIds, setExpandedCardIds] = useState<Set<string>>(
    new Set(),
  );
  const isMobile = useMediaQuery(MOBILE_VIEWPORT_QUERY);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string>();
  const [deleteReleased, setDeleteReleased] = useState(false);
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [moving, setMoving] = useState(false);
  const [moveError, setMoveError] = useState<string>();
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [localFilters, setLocalFilters] = useState<
    Pick<InstanceFilters, "permissions">
  >({
    permissions: [],
  });
  // The type, space, release status, favorites and contribution filters are applied by the backend (see
  // InstancesContext) - the others on the client
  const filters: InstanceFilters = useMemo(
    () => ({
      ...localFilters,
      types: typeFilter,
      spaces: spaceFilter,
      releaseStatuses: releaseStatusFilter,
    }),
    [localFilters, typeFilter, spaceFilter, releaseStatusFilter],
  );
  const setFilters = ({
    types,
    spaces,
    releaseStatuses,
    ...rest
  }: InstanceFilters) => {
    setLocalFilters(rest);
    setTypeFilter(types);
    setSpaceFilter(spaces);
    setReleaseStatusFilter(releaseStatuses as ReleaseStatus[]);
  };
  const activeFilterCount =
    (favoritesOnly ? 1 : 0) +
    (contributedOnly ? 1 : 0) +
    filters.types.length +
    filters.spaces.length +
    filters.releaseStatuses.length;
  const clearFilters = () => {
    setFavoritesOnly(false);
    setContributedOnly(false);
    setFilters({
      types: [],
      spaces: [],
      permissions: [],
      releaseStatuses: [],
    });
  };

  // Reset the instance breadcrumb trail when the user returns to the editor home so that each new navigation
  // session starts fresh.
  useEffect(() => {
    try {
      sessionStorage.removeItem(BREADCRUMB_TRAIL_STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }, []);

  // The types (filtered by their identifier) and spaces to filter by
  const availableTypes = useMemo(() => {
    return types
      .map((type) => ({
        name: typeLabel(type),
        url: type.identifier,
        description: type.description,
        color: type.color || typeColors[typeLabel(type)],
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [types]);

  const availableSpaces = useMemo(() => {
    return Array.from(new Set(spaces.map((space) => space.identifier))).sort((a, b) => a.localeCompare(b));
  }, [spaces]);

  // Infinite scrolling: load the following page once the sentinel below the table becomes visible
  const showLoadMore = !loading && hasMore;
  const { rootRef: scrollContainerRef, sentinelRef: loadMoreRef } = useInfiniteScroll<HTMLDivElement, HTMLDivElement>(
    showLoadMore && !loadingMore,
    loadMore,
  );
  // The table needs a wide column. Beside the filters it does not have one, so the same list becomes cards.
  const listFitsTable = useListFitsTable(scrollContainerRef);
  const showCards = isMobile || !listFitsTable;

  const handleSearch = () => {
    setSearchTerm(searchQuery.trim());
    // Every search loads the instances again, also with the same term (the list may have changed meanwhile). A new
    // term is batched with this into a single load.
    reloadInstances();
  };

  const handleRemoveFilter = (
    filterType: keyof InstanceFilters,
    value: string,
  ) => {
    setFilters({
      ...filters,
      [filterType]: filters[filterType].filter((item) => item !== value),
    });
  };

  const handleSortField = (field: InstanceSortBy) => {
    // A date reads newest first. A name or a type reads A to Z.
    setSort({ by: field, direction: field === "LAST_MODIFICATION" ? "DESC" : "ASC" });
  };

  const toggleSortDirection = () => {
    const current = sort ?? { by: "LAST_MODIFICATION" as const, direction: "DESC" as const };
    setSort({ by: current.by, direction: current.direction === "ASC" ? "DESC" : "ASC" });
  };

  const handleSelectInstance = (instanceId: string) => {
    setSelectedInstances((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(instanceId)) {
        newSet.delete(instanceId);
      } else {
        newSet.add(instanceId);
      }
      return newSet;
    });
  };

  const handleSelectAll = () => {
    if (
      selectedInstances.size ===
      instances.length
    ) {
      setSelectedInstances(new Set());
    } else {
      const allIds = new Set(
        instances.map((inst) => inst.instanceId),
      );
      setSelectedInstances(allIds);
    }
  };

  const canDeleteSelected = () => {
    return Array.from(selectedInstances).every((id) => {
      const inst = instances.find((i) => i.instanceId === id);
      return (
        inst?.permissions.includes("Edit") ||
        inst?.permissions.includes("Release")
      );
    });
  };

  const selectedSummaries = instances.filter((inst) =>
    selectedInstances.has(inst.instanceId),
  );
  const releasedDeletable = selectedSummaries.filter(
    (inst) => isReleased(inst) && canDeleteReleased(inst),
  );
  const releasedBlocked = selectedSummaries.filter(
    (inst) => isReleased(inst) && !canDeleteReleased(inst),
  );
  const instancesToDelete = selectedSummaries.filter(
    (inst) => !isReleased(inst) || (deleteReleased && canDeleteReleased(inst)),
  );

  const handleDeleteClick = () => {
    if (selectedInstances.size > 0 && canDeleteSelected()) {
      setDeleteError(undefined);
      setDeleteReleased(false);
      setShowDeleteModal(true);
    }
  };

  const moveReason = moveDisabledReason(selectedSummaries, querySpaces.data, querySpaces.error);
  const moveNote = moveReason ?? moveBlockedSummary(selectedSummaries);

  const handleMoveClick = () => {
    if (selectedInstances.size > 0 && !moveReason) {
      setMoveError(undefined);
      setShowMoveModal(true);
    }
  };

  /**
   * Moves the instances that can change space. A failure stays selected so the dialog can be tried again.
   * An instance that leaves the active space filter drops out of the list.
   */
  const handleConfirmMove = async (space: QuerySpace, ids: string[]) => {
    setMoving(true);
    setMoveError(undefined);
    try {
      const token = await getAccessToken();
      const settled = await Promise.allSettled(ids.map((id) => moveInstance(token, id, space.identifier)));
      const moved: string[] = [];
      const failed: string[] = [];
      const dropped: string[] = [];
      let firstError: string | undefined;
      settled.forEach((result, index) => {
        const id = ids[index];
        if (result.status === "fulfilled") {
          moved.push(id);
          const nextSpace = result.value.space;
          if (spaceFilter.length > 0 && !spaceFilter.includes(nextSpace)) {
            dropped.push(id);
          } else {
            updateInstance(id, { space: nextSpace });
          }
        } else {
          failed.push(id);
          if (!firstError) {
            firstError = result.reason instanceof Error ? result.reason.message : String(result.reason);
          }
        }
      });
      if (dropped.length > 0) {
        deleteInstances(dropped);
      }
      setSelectedInstances((current) => {
        const kept = new Set(current);
        moved.forEach((id) => kept.delete(id));
        return kept;
      });
      if (failed.length > 0) {
        setMoveError(
          `${failed.length} of ${ids.length} could not be moved: ${firstError ?? "unknown reason"}`,
        );
      } else {
        setShowMoveModal(false);
      }
    } catch (e) {
      setMoveError(e instanceof Error ? e.message : String(e));
    } finally {
      setMoving(false);
    }
  };

  /**
   * Deletes the selection without the released instances which are left out. What the backend rejects stays selected,
   * so the dialog offers it for another attempt.
   */
  const handleConfirmDelete = async () => {
    const ids = instancesToDelete.map((inst) => inst.instanceId);
    setDeleting(true);
    setDeleteError(undefined);
    try {
      const token = await getAccessToken();
      const { items } = await batchDelete(token, ids);
      const deleted = items.filter((item) => item.succeeded).map((item) => item.instanceId);
      deleted.forEach((id) => removeDraft(id));
      deleteInstances(deleted);
      const failures = items.filter((item) => !item.succeeded);
      setSelectedInstances(new Set(failures.map((item) => item.instanceId)));
      if (failures.length > 0) {
        setDeleteError(`${failures.length} of ${ids.length} could not be deleted: ${failures[0].error ?? "unknown reason"}`);
      } else {
        setShowDeleteModal(false);
      }
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : String(e));
    } finally {
      setDeleting(false);
    }
  };

  const handleToggleFavorite = (instanceId: string) => {
    toggleFavorite(instanceId).catch((e: unknown) =>
      console.error("Failed to change the favorite", e),
    );
  };

  const openInstance = (instanceId: string, search = "") => {
    navigate(`/editor/instances/${instanceId}${search}`);
  };

  useEffect(() => {
    if (loading) {
      return;
    }
    if (
      previewInstanceId &&
      !instances.some((instance) => instance.instanceId === previewInstanceId)
    ) {
      setPreviewInstanceId(null);
    }
  }, [instances, loading, previewInstanceId]);

  const previewInstance = instances.find(
    (instance) => instance.instanceId === previewInstanceId,
  );

  // The URL reflects the list, so it can be opened again as it is (e.g. in a new tab when embedded in an iframe)
  const listSearch = instanceListSearch({
    searchTerm,
    typeFilter,
    spaceFilter,
    favoritesOnly,
    contributedOnly,
    releaseStatusFilter,
    sort,
  });
  useEffect(() => {
    if (listSearch !== searchParams.toString()) {
      setSearchParams(listSearch, { replace: true });
    }
  }, [listSearch, searchParams, setSearchParams]);

  return (
    <div className="editor-home">
      {/* Search Bar */}
      <div className="editor-home-search">
        <SearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          onSearch={handleSearch}
          placeholder="Search instance"
          ariaLabel="Search instances"
        />
      </div>

      {/* Cards have no room for a filter column, so the filters move into the same dialog as on a phone. */}
      {showCards && (
        <Row className="mb-3">
          <Col>
            <Button
              type="button"
              variant={activeFilterCount > 0 ? "dark" : "outline-secondary"}
              size="sm"
              className="d-inline-flex align-items-center gap-2"
              onClick={() => setShowMobileFilters(true)}
              aria-haspopup="dialog"
            >
              <FontAwesomeIcon icon={faFilter} />
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
            </Button>
          </Col>
        </Row>
      )}

      {showCards && (
        <Modal
          show={showMobileFilters}
          onHide={() => setShowMobileFilters(false)}
          centered
          scrollable
          fullscreen="md-down"
        >
          <Modal.Header closeButton>
            <Modal.Title>Filters</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <Form.Check
              type="checkbox"
              id="favorites-filter-editor"
              label="Show favorites only"
              checked={favoritesOnly}
              onChange={(e) => setFavoritesOnly(e.target.checked)}
              className="mb-2"
            />
            <Form.Check
              type="checkbox"
              id="contributed-filter-editor"
              label="Show my contributions only"
              checked={contributedOnly}
              onChange={(e) => setContributedOnly(e.target.checked)}
              className="mb-3"
            />
            <InstanceFilterPanel
              filters={filters}
              onFiltersChange={setFilters}
              availableTypes={availableTypes}
              availableSpaces={availableSpaces}
            />
          </Modal.Body>
          <Modal.Footer className="d-flex justify-content-between">
            <Button
              variant="outline-danger"
              onClick={clearFilters}
              disabled={activeFilterCount === 0}
            >
              Clear all
            </Button>
            <Button variant="dark" onClick={() => setShowMobileFilters(false)}>
              Done
            </Button>
          </Modal.Footer>
        </Modal>
      )}

      {/* Active Filter Pills */}
      {(filters.types.length > 0 ||
        filters.spaces.length > 0 ||
        filters.releaseStatuses.length > 0) && (
        <Row className="mb-3">
          <Col>
            <div className="d-flex flex-wrap">
              {filters.types.map((type) => (
                <FilterPill
                  key={type}
                  label="Type"
                  value={
                    availableTypes.find((t) => t.url === type)?.name ?? type
                  }
                  title={
                    availableTypes.find((t) => t.url === type)?.description
                  }
                  onRemove={() => handleRemoveFilter("types", type)}
                />
              ))}
              {filters.spaces.map((space) => (
                <FilterPill
                  key={space}
                  label="Space"
                  value={space}
                  onRemove={() => handleRemoveFilter("spaces", space)}
                />
              ))}
              {filters.releaseStatuses.map((status) => (
                <FilterPill
                  key={status}
                  label="Status"
                  value={status}
                  onRemove={() => handleRemoveFilter("releaseStatuses", status)}
                />
              ))}
            </div>
          </Col>
        </Row>
      )}

      {selectedInstances.size > 0 && (
        <div className="bulk-actions-bar">
          <div className="bulk-actions-bar-row">
            <span className="bulk-actions-summary">
              <span className="text-muted">
                {selectedInstances.size} instance
                {selectedInstances.size !== 1 ? "s" : ""} selected
              </span>
              <Button
                variant="link"
                size="sm"
                className="bulk-actions-clear p-0"
                onClick={() => setSelectedInstances(new Set())}
              >
                Clear selection
              </Button>
            </span>
            <div className="bulk-actions">
              <DisabledHint reason={moveReason}>
                <Button
                  variant="outline-secondary"
                  size="sm"
                  onClick={handleMoveClick}
                  disabled={!!moveReason}
                  aria-describedby={moveNote ? "bulk-move-note" : undefined}
                >
                  Move to space
                </Button>
              </DisabledHint>
              <DisabledHint
                reason={canDeleteSelected() ? undefined : noPermission("delete all the selected instances")}
              >
                <Button
                  variant="danger"
                  size="sm"
                  onClick={handleDeleteClick}
                  disabled={!canDeleteSelected()}
                >
                  Delete Selected
                </Button>
              </DisabledHint>
            </div>
          </div>
          {moveNote && (
            <p id="bulk-move-note" className="bulk-actions-note">
              {moveNote}
            </p>
          )}
        </div>
      )}

      {/* The table takes the remaining height of the page and only scrolls its body (the header is sticky) */}
      <div className="editor-home-body">
        {!showCards && (
          <aside className="instance-filters" aria-label="Filters">
            <div className="instance-filters-header">
              <h3 className="instance-filters-title">Filters</h3>
              {activeFilterCount > 0 && (
                <Button
                  variant="link"
                  size="sm"
                  className="instance-filters-clear p-0"
                  onClick={clearFilters}
                >
                  Clear all
                </Button>
              )}
            </div>
            <div className="instance-filters-toggles">
              <Form.Check
                type="checkbox"
                id="favorites-filter-editor"
                label="Show favorites only"
                checked={favoritesOnly}
                onChange={(e) => setFavoritesOnly(e.target.checked)}
              />
              <Form.Check
                type="checkbox"
                id="contributed-filter-editor"
                label="Show my contributions only"
                checked={contributedOnly}
                onChange={(e) => setContributedOnly(e.target.checked)}
              />
            </div>
            <InstanceFilterPanel
              filters={filters}
              onFiltersChange={setFilters}
              availableTypes={availableTypes}
              availableSpaces={availableSpaces}
            />
          </aside>
        )}
        <div className="instance-list-column">
        <div className="instances-result-count">
          <span className="instances-result-count-value text-muted small">
            {!loading && `${total} result${total !== 1 ? "s" : ""}`}
          </span>
          <InstanceSortControl
            sort={sort}
            onField={handleSortField}
            onToggleDirection={toggleSortDirection}
          />
        </div>
        <div className="table-scroll-container" ref={scrollContainerRef}>
          {showCards && (
            <div className="instance-card-toolbar">
              <Form.Check
                type="checkbox"
                id="select-all-instances"
                label="Select all"
                checked={
                  selectedInstances.size === instances.length &&
                  selectedInstances.size > 0
                }
                onChange={handleSelectAll}
                disabled={loading || instances.length === 0}
              />
            </div>
          )}
          {showCards ? (
            <InstanceCardList
              instances={instances}
              loading={loading}
              selectedInstances={selectedInstances}
              expandedIds={expandedCardIds}
              copiedId={copiedId}
              detailsCollapsed={isMobile}
              previewInstanceId={previewInstance?.instanceId}
              onOpen={setPreviewInstanceId}
              onOpenInstance={isMobile ? undefined : openInstance}
              onToggleSelected={handleSelectInstance}
              onToggleFavorite={handleToggleFavorite}
              onToggleDetails={(instanceId) =>
                setExpandedCardIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(instanceId)) {
                    next.delete(instanceId);
                  } else {
                    next.add(instanceId);
                  }
                  return next;
                })
              }
              onCopyId={copyId}
            />
          ) : (
            <Table className="shared-queries-table instances-table" striped>
              <thead>
                <tr>
                  <th>
                    <Form.Check
                      type="checkbox"
                      aria-label={`Select all ${instances.length} instances`}
                      title={`Select all ${instances.length} instances`}
                      checked={
                        selectedInstances.size ===
                          instances.length && selectedInstances.size > 0
                      }
                      onChange={handleSelectAll}
                    />
                  </th>
                  {/* No visible header: next to the select-all checkbox any text or icon reads as what it selects */}
                  <th aria-label="Favorite" />
                  <th>Instance</th>
                  <th>Last modified</th>
                  <th>Status</th>
                  <th>Permissions</th>
                </tr>
              </thead>
              {loading && (
                <tbody>
                  <tr>
                    <td colSpan={6} className="text-center py-4">
                      <Spinner
                        animation="border"
                        size="sm"
                        role="status"
                        className="me-2"
                      />
                      Loading instances...
                    </td>
                  </tr>
                </tbody>
              )}
              {!loading &&
                instances.map((instance) => {
                      const previewing = previewInstance?.instanceId === instance.instanceId;
                      return (
                      <tbody
                        key={instance.instanceId}
                        className={
                          previewing ? "instance-group instance-row-selected" : "instance-group"
                        }
                        onClick={(e) => {
                          if (
                            (e.target as HTMLElement).closest(
                              'input[type="checkbox"]',
                            )
                          ) {
                            return;
                          }
                          setPreviewInstanceId(instance.instanceId);
                        }}
                        onDoubleClick={(e) => {
                          if (
                            (e.target as HTMLElement).closest(
                              'input[type="checkbox"], button, [role="button"]',
                            )
                          ) {
                            return;
                          }
                          openInstance(instance.instanceId);
                        }}
                        style={{ cursor: "pointer" }}
                      >
                      <tr className="instance-main-row">
                        <td onClick={(e) => e.stopPropagation()}>
                          <Form.Check
                            type="checkbox"
                            aria-label={`Select ${instance.instanceName}`}
                            checked={selectedInstances.has(instance.instanceId)}
                            onChange={() =>
                              handleSelectInstance(instance.instanceId)
                            }
                          />
                        </td>
                        <td>
                          <FavoriteToggle
                            instance={instance}
                            onToggle={handleToggleFavorite}
                          />
                        </td>
                        <td className="instance-identity">
                          <div className="instance-identity-type" title={instance.typeDescription}>
                            <FontAwesomeIcon
                              icon={faCircle}
                              className="type-color-icon me-2"
                              style={{
                                color:
                                  instance.typeColor ||
                                  typeColors[instance.type] ||
                                  "var(--mg-type-fallback)",
                              }}
                            />
                            {instance.type}
                          </div>
                          <div className="instance-identity-name">{instance.instanceName}</div>
                          <div className="instance-id-info">
                            <span className="instance-id-text">
                              {instance.instanceId}
                            </span>
                            <span
                              className="copy-id-wrapper"
                              role="button"
                              tabIndex={0}
                              aria-label="Copy instance ID"
                              onClick={(e) => {
                                e.stopPropagation();
                                copyId(instance.instanceId);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  copyId(instance.instanceId);
                                }
                              }}
                            >
                              <FontAwesomeIcon
                                icon={faCopy}
                                className="ms-2 copy-icon"
                              />
                              <span className="copy-id-tooltip">
                                {copiedId === instance.instanceId
                                  ? "ID copied!"
                                  : "Copy ID"}
                              </span>
                            </span>
                          </div>
                          <div className="instance-space-info">
                            Saved in <span className="instance-space-name">{instance.space}</span>
                          </div>
                        </td>
                        <td>
                          <Timestamp value={instance.lastModified} fallback="" stacked />
                        </td>
                        <td>
                          <InstanceStatusTags
                            releaseStatus={instance.releaseStatus}
                            contributed={instance.contributed}
                            validation={instance.validation}
                          />
                        </td>
                        <td className="instance-permissions-cell">
                          <InstancePermissions instance={instance} />
                        </td>
                      </tr>
                      </tbody>
                      );
                    })}
            </Table>
          )}
          {showLoadMore && (
            <div
              ref={loadMoreRef}
              className="text-center text-muted small py-2"
            >
              <Spinner animation="border" size="sm" className="me-2" />
              Loading more instances...
            </div>
          )}
        </div>
        </div>
        <aside
          className="instance-preview"
          style={
            previewInstance
              ? {
                  borderTopColor:
                    previewInstance.typeColor ||
                    typeColors[previewInstance.type] ||
                    "var(--mg-type-fallback)",
                }
              : undefined
          }
          aria-label={
            previewInstance ? `Preview of ${previewInstance.instanceName}` : "Instance preview"
          }
        >
          {previewInstance ? (
            <InstancePreview
              key={previewInstance.instanceId}
              instance={previewInstance}
              onToggleFavorite={handleToggleFavorite}
              onClose={() => setPreviewInstanceId(null)}
              onOpen={openInstance}
            />
          ) : (
            <p className="instance-preview-empty">
              Select an instance to preview it here.
            </p>
          )}
        </aside>
      </div>

      <BulkMoveDialog
        show={showMoveModal}
        instances={selectedSummaries}
        spaces={querySpaces.data}
        spacesError={querySpaces.error}
        moving={moving}
        error={moveError}
        onHide={() => setShowMoveModal(false)}
        onRemove={handleSelectInstance}
        onConfirm={handleConfirmMove}
      />

      {/* Delete Confirmation Modal */}
      <Modal
        show={showDeleteModal}
        onHide={() => {
          if (!deleting) {
            setShowDeleteModal(false);
          }
        }}
        keyboard={!deleting}
        backdrop={deleting ? "static" : true}
        centered
      >
        <Modal.Header closeButton={!deleting}>
          <Modal.Title>Confirm Delete</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p>
            Are you sure you want to delete the following instance
            {selectedInstances.size !== 1 ? "s" : ""}?
          </p>
          <p className="text-muted small">
            Click on an instance to remove it from the deletion list.
          </p>
          <ul className="list-unstyled mb-0">
            {Array.from(selectedInstances).map((id) => {
              const inst = instances.find((i) => i.instanceId === id);
              const kept =
                inst && isReleased(inst) && !instancesToDelete.includes(inst);
              return inst ? (
                <li
                  key={id}
                  className="delete-modal-item"
                  role="button"
                  tabIndex={deleting ? -1 : 0}
                  aria-disabled={deleting}
                  onClick={() => {
                    if (!deleting) {
                      handleSelectInstance(id);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (!deleting && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      handleSelectInstance(id);
                    }
                  }}
                  style={{
                    cursor: deleting ? "default" : "pointer",
                    padding: "8px 12px",
                    marginBottom: "4px",
                    backgroundColor: "var(--mg-surface-subtle)",
                    border: "1px solid var(--mg-border)",
                    borderRadius: "var(--mg-radius-sm)",
                    transition: "all 0.2s",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = "#e9ecef";
                    e.currentTarget.style.borderColor = "#adb5bd";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = "var(--mg-surface-subtle)";
                    e.currentTarget.style.borderColor = "var(--mg-border)";
                  }}
                >
                  <strong>{inst.instanceName}</strong> ({inst.type})
                  <span className="ms-2 text-muted small">✕</span>
                  {isReleased(inst) && (
                    <div className="delete-modal-item-status">
                      <InstanceStatusTags releaseStatus={inst.releaseStatus} />
                      {kept && (
                        <span className="text-muted small">Will not be deleted</span>
                      )}
                    </div>
                  )}
                </li>
              ) : null;
            })}
          </ul>
          {selectedInstances.size === 0 && (
            <p className="text-muted text-center mt-3 mb-0">
              No instances selected for deletion.
            </p>
          )}
          {releasedBlocked.length > 0 && (
            <p className="delete-modal-warning">
              <FontAwesomeIcon icon={faTriangleExclamation} aria-hidden="true" />
              <span>
                {releasedBlocked.length === 1
                  ? "1 selected instance is released and can't be deleted"
                  : `${releasedBlocked.length} selected instances are released and can't be deleted`}
                {" "}without the Release permission.
                {selectedSummaries.length > releasedBlocked.length &&
                  " Only the remaining ones are deleted."}
              </span>
            </p>
          )}
          {releasedDeletable.length > 0 && (
            <Form.Check
              type="checkbox"
              id="delete-released-instances"
              className="delete-modal-released-option"
              label={`Also delete released instances (${releasedDeletable.length}) - this removes them from search as well`}
              checked={deleteReleased}
              disabled={deleting}
              onChange={(e) => setDeleteReleased(e.target.checked)}
            />
          )}
          {deleteError && (
            <Alert variant="danger" className="mt-3 mb-0">
              {deleteError}
            </Alert>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button
            variant="outline-secondary"
            onClick={() => setShowDeleteModal(false)}
            disabled={deleting}
          >
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={handleConfirmDelete}
            disabled={deleting || instancesToDelete.length === 0}
            aria-busy={deleting}
          >
            {deleting && (
              <Spinner animation="border" size="sm" className="me-2" aria-hidden="true" />
            )}
            {deleting ? "Deleting…" : "Delete"}
          </Button>
        </Modal.Footer>
      </Modal>
      <UnsavedInstancesPanel />
    </div>
  );
}

/**
 * Cards replace the table only when the list column itself cannot hold the columns. The preview is always
 * reserved beside the list, so this is lower than the width the table used when it had that space too.
 * Coming back to the table waits until the column is a little wider, so a scrollbar cannot flip the view.
 * The filters leave the page while the list is cards, which gives that column their width back. The table
 * returns only once it would still fit after that column comes back, so the two cannot chase each other.
 */
const CARD_LIST_BELOW = 560;
const TABLE_LIST_AT = 608;
const FILTER_COLUMN_GAP = 20;

function filterColumnWidth() {
  const width = window.innerWidth;
  if (width <= 1100) return 190;
  if (width >= 1800) return 320;
  if (width >= 1400) return 270;
  return 220;
}

function useListFitsTable(ref: React.RefObject<HTMLElement | null>) {
  const [fits, setFits] = useState(true);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver !== "function") {
      return;
    }
    const update = () => {
      const width = el.clientWidth;
      setFits((showingTable) => {
        // An unlaid-out tree reports 0. Keep the table until a real width arrives.
        if (!(width > 0)) {
          return true;
        }
        if (showingTable) {
          return width >= CARD_LIST_BELOW;
        }
        return width >= TABLE_LIST_AT + filterColumnWidth() + FILTER_COLUMN_GAP;
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return fits;
}

/** Whether the instance has a released version - also if it has changed since. */
function isReleased(instance: InstanceSummary) {
  return instance.releaseStatus === "released" || instance.releaseStatus === "has changed";
}

/** Deleting a released instance takes it out of search as well, which is up to those who may release it. */
function canDeleteReleased(instance: InstanceSummary) {
  return instance.permissions.includes("Release");
}

/** The star flagging an instance as favorite of the user - toggles the flag without opening the instance. */
function FavoriteToggle({
  instance,
  onToggle,
}: Readonly<{
  instance: InstanceSummary;
  onToggle: (instanceId: string) => void;
}>) {
  const label = instance.favorite
    ? `Remove ${instance.instanceName} from favorites`
    : `Add ${instance.instanceName} to favorites`;
  return (
    <button
      type="button"
      className={
        instance.favorite
          ? "favorite-toggle favorite-toggle--active"
          : "favorite-toggle"
      }
      aria-pressed={instance.favorite}
      aria-label={label}
      title={instance.favorite ? "Remove from favorites" : "Add to favorites"}
      onClick={(event) => {
        event.stopPropagation();
        onToggle(instance.instanceId);
      }}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <FontAwesomeIcon icon={instance.favorite ? faStarSolid : faStarRegular} />
    </button>
  );
}

/** What the user may do with an instance, in the order the Permissions column shows them. */
const permissionMarks = [
  { permission: "View", label: "Read", icon: faEye },
  { permission: "Edit", label: "Write", icon: faPen },
  { permission: "Review", label: "Review", icon: faClipboardCheck },
  { permission: "Release", label: "Release", icon: faRocket },
] as const;

function InstancePermissions({ instance }: Readonly<{ instance: InstanceSummary }>) {
  return (
    <ul className="instance-permissions" aria-label={`Permissions on ${instance.instanceName}`}>
      {permissionMarks.map((item) => {
        const permitted = instance.permissions.includes(item.permission);
        const name = permitted ? item.label : `No ${item.label.toLowerCase()} permission`;
        return (
          <li
            key={item.permission}
            className={permitted ? "instance-permission" : "instance-permission instance-permission--absent"}
            title={name}
          >
            <FontAwesomeIcon icon={item.icon} aria-hidden="true" />
            <span className="visually-hidden">{name}</span>
          </li>
        );
      })}
    </ul>
  );
}

function InstanceCardList({
  instances,
  loading,
  selectedInstances,
  expandedIds,
  copiedId,
  detailsCollapsed,
  previewInstanceId,
  onOpen,
  onOpenInstance,
  onToggleSelected,
  onToggleFavorite,
  onToggleDetails,
  onCopyId,
}: Readonly<{
  instances: InstanceSummary[];
  loading: boolean;
  selectedInstances: Set<string>;
  expandedIds: Set<string>;
  copiedId: string | null;
  /** A phone keeps status, space, and permissions behind Details. A card that replaces the table shows them. */
  detailsCollapsed: boolean;
  previewInstanceId?: string;
  onOpen: (instanceId: string) => void;
  /** A desktop card opens the instance page on a double-click. A phone has no double-click. */
  onOpenInstance?: (instanceId: string) => void;
  onToggleSelected: (instanceId: string) => void;
  onToggleFavorite: (instanceId: string) => void;
  onToggleDetails: (instanceId: string) => void;
  onCopyId: (instanceId: string) => void;
}>) {
  if (loading) {
    return (
      <div className="text-center py-4">
        <Spinner animation="border" size="sm" role="status" className="me-2" />
        Loading instances...
      </div>
    );
  }

  return (
    <div className="instance-cards">
      {instances.map((instance) => {
        const typeColor =
          instance.typeColor || typeColors[instance.type] || "#999";
        const detailsOpen = expandedIds.has(instance.instanceId);
        return (
          <article
            key={instance.instanceId}
            className={
              previewInstanceId === instance.instanceId
                ? "instance-card instance-card-selected"
                : "instance-card"
            }
            aria-label={instance.instanceName}
            tabIndex={0}
            onClick={(event) => {
              if (
                (event.target as HTMLElement).closest('input[type="checkbox"]')
              ) {
                return;
              }
              onOpen(instance.instanceId);
            }}
            onDoubleClick={
              onOpenInstance
                ? (event) => {
                    if (
                      (event.target as HTMLElement).closest(
                        'input[type="checkbox"], button, [role="button"]',
                      )
                    ) {
                      return;
                    }
                    onOpenInstance(instance.instanceId);
                  }
                : undefined
            }
            onKeyDown={(event) => {
              if (event.target === event.currentTarget && event.key === "Enter") {
                event.preventDefault();
                onOpen(instance.instanceId);
              }
            }}
          >
            <div className="instance-card-main">
              <div
                className="instance-card-select"
                onClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => event.stopPropagation()}
              >
                <Form.Check
                  type="checkbox"
                  aria-label={`Select ${instance.instanceName}`}
                  checked={selectedInstances.has(instance.instanceId)}
                  onChange={() => onToggleSelected(instance.instanceId)}
                />
              </div>
              <div className="instance-card-content">
                <div className="instance-card-kicker">
                  <span title={instance.typeDescription}>
                    <FontAwesomeIcon
                      icon={faCircle}
                      className="type-color-icon me-2"
                      style={{ color: typeColor }}
                    />
                    {instance.type}
                  </span>
                  <FavoriteToggle
                    instance={instance}
                    onToggle={onToggleFavorite}
                  />
                </div>
                <h3 className="instance-card-name">{instance.instanceName}</h3>
                <div className="instance-card-id">
                  <span
                    className="instance-card-id-text"
                    title={instance.instanceId}
                  >
                    {instance.instanceId}
                  </span>
                  <button
                    type="button"
                    className="instance-preview-copy"
                    aria-label={
                      copiedId === instance.instanceId ? "ID copied" : "Copy ID"
                    }
                    onClick={(event) => {
                      event.stopPropagation();
                      onCopyId(instance.instanceId);
                    }}
                  >
                    <FontAwesomeIcon icon={faCopy} />
                  </button>
                </div>
                {!detailsCollapsed && (
                  <div className="instance-card-space">
                    Saved in <span className="instance-space-name">{instance.space}</span>
                  </div>
                )}
                {!detailsCollapsed && (
                  <div className="instance-card-summary">
                    <div className="instance-card-summary-row">
                      <InstanceStatusTags
                        releaseStatus={instance.releaseStatus}
                        contributed={instance.contributed}
                        validation={instance.validation}
                      />
                      <div className="instance-card-summary-when">
                        <span className="instance-preview-meta-label">
                          Last modified
                        </span>
                        <Timestamp
                          value={instance.lastModified}
                          fallback="Unknown"
                        />
                      </div>
                    </div>
                    <div className="instance-card-permissions">
                      <span className="instance-preview-meta-label">Permissions</span>
                      <InstancePermissions instance={instance} />
                    </div>
                  </div>
                )}
                {detailsCollapsed && (
                  <button
                    type="button"
                    className="instance-card-details-toggle"
                    aria-expanded={detailsOpen}
                    onClick={(event) => {
                      event.stopPropagation();
                      onToggleDetails(instance.instanceId);
                    }}
                  >
                    <FontAwesomeIcon
                      icon={detailsOpen ? faChevronUp : faChevronDown}
                      className="me-2"
                    />
                    {detailsOpen ? "Hide details" : "Details"}
                  </button>
                )}
                {detailsCollapsed && detailsOpen && (
                  <div className="instance-card-details">
                    <div>
                      <span className="instance-preview-meta-label">Status</span>
                      <InstanceStatusTags
                        releaseStatus={instance.releaseStatus}
                        contributed={instance.contributed}
                        validation={instance.validation}
                      />
                    </div>
                    <div>
                      <span className="instance-preview-meta-label">Space</span>
                      {instance.space}
                    </div>
                    <div>
                      <span className="instance-preview-meta-label">Permissions</span>
                      <InstancePermissions instance={instance} />
                    </div>
                    <div>
                      <span className="instance-preview-meta-label">
                        Last modified
                      </span>
                      <Timestamp
                        value={instance.lastModified}
                        fallback="Unknown"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function useInstanceFields(instanceId: string) {
  const { getAccessToken } = useAuth();
  const [detail, setDetail] = useState<InstanceDetail | undefined>();
  const [fieldsLoading, setFieldsLoading] = useState(true);
  const [fieldsError, setFieldsError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    setFieldsLoading(true);
    setFieldsError(undefined);
    setDetail(undefined);
    getAccessToken()
      .then((token) => fetchInstance(token, instanceId))
      .then((loaded) => {
        if (!cancelled) {
          setDetail(loaded);
          setFieldsLoading(false);
        }
      })
      .catch((e: unknown) => {
        console.error("Failed to load the instance fields", e);
        if (!cancelled) {
          setFieldsError(e instanceof Error ? e.message : String(e));
          setFieldsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [getAccessToken, instanceId]);

  const fields = detail?.fields ?? [];
  return {
    fields,
    fieldsLoading,
    fieldsError,
    supportedFields: fields.filter((field) => field.kind !== "UNSUPPORTED"),
    unsupportedFields: fields
      .filter((field) => field.kind === "UNSUPPORTED")
      .sort((a, b) => a.label.localeCompare(b.label)),
  };
}

function InstanceFieldsView({ instanceId }: Readonly<{ instanceId: string }>) {
  const navigate = useNavigate();
  const { fields, fieldsLoading, fieldsError, supportedFields, unsupportedFields } =
    useInstanceFields(instanceId);
  const openLinked = (linkedId: string) => navigate(`/editor/instances/${linkedId}`);

  return (
    <div className="instance-preview-fields">
      {fieldsLoading && (
        <div className="instance-preview-fields-status text-muted">
          <Spinner animation="border" size="sm" role="status" className="me-2" />
          Loading fields...
        </div>
      )}
      {!fieldsLoading && fieldsError && (
        <p className="instance-preview-fields-status text-muted mb-0">
          The fields could not be loaded.
        </p>
      )}
      {!fieldsLoading && !fieldsError && fields.length === 0 && (
        <p className="instance-preview-fields-status text-muted mb-0">
          This instance has no fields.
        </p>
      )}
      {!fieldsLoading &&
        !fieldsError &&
        supportedFields.map((field) => (
          <PreviewField key={field.identifier} field={field} onInstanceClick={openLinked} />
        ))}
      {!fieldsLoading && !fieldsError && unsupportedFields.length > 0 && (
        <PreviewUnsupportedFields fields={unsupportedFields} onInstanceClick={openLinked} />
      )}
      <PreviewRaw instanceId={instanceId} />
    </div>
  );
}

/** The raw document sits under the read fields and stays folded until it is opened. */
function PreviewRaw({ instanceId }: Readonly<{ instanceId: string }>) {
  const [isExpanded, setIsExpanded] = useState(false);
  return (
    <div className="instance-preview-raw">
      <button
        type="button"
        className="instance-preview-unsupported-toggle"
        onClick={() => setIsExpanded((previous) => !previous)}
        aria-expanded={isExpanded}
      >
        <FontAwesomeIcon icon={faCode} className="me-2" aria-hidden="true" />
        Raw
        <FontAwesomeIcon
          icon={isExpanded ? faChevronUp : faChevronDown}
          className="ms-2"
          aria-hidden="true"
        />
      </button>
      <Collapse in={isExpanded}>
        <div>
          {isExpanded && (
            <RawInstanceEditor
              key={instanceId}
              instanceId={instanceId}
              canEdit={false}
              onDraftChange={() => undefined}
              onSaved={() => undefined}
            />
          )}
        </div>
      </Collapse>
    </div>
  );
}

function InstancePreview({
  instance,
  onToggleFavorite,
  onClose,
  onOpen,
}: Readonly<{
  instance: InstanceSummary;
  onToggleFavorite: (instanceId: string) => void;
  onClose: () => void;
  onOpen: (instanceId: string, search: string) => void;
}>) {
  const [copied, setCopied] = useState(false);
  const typeColor =
    instance.typeColor || typeColors[instance.type] || "var(--mg-type-fallback)";

  useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  return (
    <>
      <div className="instance-preview-header">
        <div className="instance-preview-toolbar">
          <FavoriteToggle instance={instance} onToggle={onToggleFavorite} />
          <button
            type="button"
            className="instance-preview-close"
            onClick={onClose}
            aria-label="Close preview"
          >
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>
        <div className="instance-preview-type" title={instance.typeDescription}>
          <FontAwesomeIcon
            icon={faCircle}
            className="type-color-icon me-2"
            style={{ color: typeColor }}
          />
          {instance.type}
        </div>
        <h3 className="instance-preview-name">{instance.instanceName}</h3>
        <div className="instance-preview-id">
          <span className="instance-preview-id-text" title={instance.instanceId}>
            {instance.instanceId}
          </span>
          <button
            type="button"
            className="instance-preview-copy"
            onClick={() => {
              navigator.clipboard.writeText(instance.instanceId);
              setCopied(true);
            }}
            aria-label={copied ? "ID copied" : "Copy ID"}
            title={copied ? "ID copied!" : "Copy ID"}
          >
            <FontAwesomeIcon icon={faCopy} />
          </button>
        </div>
        <div className="instance-preview-actions">
          <div className="instance-preview-space">
            <span className="instance-preview-meta-label">Space</span>
            <span className="instance-preview-space-name">{instance.space}</span>
          </div>
          <button
            type="button"
            className="instance-permission-btn instance-permission-btn--labeled"
            onClick={() => onOpen(instance.instanceId, "")}
            aria-label="Open instance"
          >
            Open instance
          </button>
        </div>
      </div>
      <InstanceFieldsView instanceId={instance.instanceId} />
    </>
  );
}

function PreviewField({
  field,
  onInstanceClick,
}: Readonly<{
  field: InstanceField;
  onInstanceClick: (instanceId: string) => void;
}>) {
  return (
    <div className="instance-preview-field">
      <div className="instance-preview-field-label" title={field.tooltip}>
        {field.label}
      </div>
      <InstanceFieldControl
        field={field}
        value={field.value ?? null}
        onChange={() => undefined}
        isEditMode={false}
        onInstanceClick={onInstanceClick}
      />
    </div>
  );
}

function PreviewUnsupportedFields({
  fields,
  onInstanceClick,
}: Readonly<{
  fields: InstanceField[];
  onInstanceClick: (instanceId: string) => void;
}>) {
  const [isExpanded, setIsExpanded] = useState(false);
  return (
    <div className="instance-preview-unsupported">
      <button
        type="button"
        className="instance-preview-unsupported-toggle"
        onClick={() => setIsExpanded((previous) => !previous)}
        aria-expanded={isExpanded}
      >
        Unsupported fields ({fields.length})
        <FontAwesomeIcon
          icon={isExpanded ? faChevronUp : faChevronDown}
          className="ms-2"
        />
      </button>
      <Collapse in={isExpanded}>
        <div>
          {fields.map((field) => (
            <PreviewField
              key={field.identifier}
              field={field}
              onInstanceClick={onInstanceClick}
            />
          ))}
        </div>
      </Collapse>
    </div>
  );
}
