import React, { useEffect, useMemo, useState } from "react";
import { Alert, Button, Col, Form, Modal, Row, Spinner, Table } from "react-bootstrap";
import { useNavigate } from "react-router-dom";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircle, faCopy, faFilter, faGlasses, faPen } from "@fortawesome/free-solid-svg-icons";
import { useAuth } from "../../contexts/AuthContext";
import { SearchBar } from "../../components/SearchBar";
import { FilterPill } from "../../components/FilterPill";
import { FilterSection, FilterTypeLabel, ItemListFilter } from "../../components/InstanceFilterPanel";
import { MOBILE_VIEWPORT_QUERY, useMediaQuery } from "../../hooks/useMediaQuery";
import { fetchQueries, QuerySummary } from "../../services/queries";
import { simpleName, typeName } from "./queryModel";
import { findSpace, spaceLabel, useQuerySpaces, useQueryTypes } from "./useQueryBuilderData";
import "../editor/EditorHome.css";
import "./SharedQueries.css";
import "./QueryBuilder.css";

type Scope = "all" | "private" | "shared";

const SCOPES: [Scope, string][] = [
  ["all", "All queries"],
  ["private", "My private queries"],
  ["shared", "Shared queries"],
];

function matches(query: QuerySummary, search: string): boolean {
  return [query.label, query.description, query.id].some((value) => value?.toLowerCase().includes(search));
}

/** Lists the stored queries the user can read - to open one, filtered by text, type and private / shared. */
export function QueryHome() {
  const navigate = useNavigate();
  const { getAccessToken } = useAuth();
  const { data: types } = useQueryTypes();
  const { data: spaces } = useQuerySpaces();
  const [queries, setQueries] = useState<QuerySummary[]>();
  const [error, setError] = useState<string>();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [scope, setScope] = useState<Scope>("all");
  const [reload, setReload] = useState(0);
  const [copiedId, setCopiedId] = useState<string>();
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const isMobile = useMediaQuery(MOBILE_VIEWPORT_QUERY);

  useEffect(() => {
    let cancelled = false;
    setError(undefined);
    getAccessToken()
      .then((token) => fetchQueries(token))
      .then((loaded) => !cancelled && setQueries(loaded))
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
  }, [getAccessToken, reload]);

  const label = (identifier: string) => (types ? typeName(types, identifier) : simpleName(identifier));

  const queryTypes = useMemo(
    () =>
      Array.from(new Set((queries ?? []).map((q) => q.type).filter((t): t is string => !!t))).sort((a, b) =>
        label(a).localeCompare(label(b)),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [queries, types],
  );

  const visible = useMemo(() => {
    const text = search.trim().toLowerCase();
    return (queries ?? [])
      .filter((q) => !text || matches(q, text))
      .filter((q) => !selectedTypes.length || (!!q.type && selectedTypes.includes(q.type)))
      .filter((q) => {
        if (scope === "all") {
          return true;
        }
        const isPrivate = !!findSpace(spaces, q.space)?.isPrivate;
        return scope === "private" ? isPrivate : !isPrivate;
      })
      .sort((a, b) => (a.label || a.id).localeCompare(b.label || b.id));
  }, [queries, search, selectedTypes, scope, spaces]);

  const activeFilterCount = selectedTypes.length + (scope === "all" ? 0 : 1);
  const clearFilters = () => {
    setSelectedTypes([]);
    setScope("all");
  };
  const toggleType = (identifier: string) =>
    setSelectedTypes((current) =>
      current.includes(identifier) ? current.filter((t) => t !== identifier) : [...current, identifier],
    );

  // Like the favorites in the editor: not a filter section of its own but a choice at the top of the filters
  const scopeToggles = (
    <div role="radiogroup" aria-label="Show queries" className="instance-filters-toggles">
      {SCOPES.map(([value, text]) => (
        <Form.Check
          key={value}
          type="radio"
          id={`query-scope-${value}`}
          name="query-scope"
          label={text}
          checked={scope === value}
          onChange={() => setScope(value)}
        />
      ))}
    </div>
  );

  const filterSheet = (
    <div className="instance-filter-sheet">
      <FilterSection
        title="Type"
        total={queryTypes.length}
        selected={selectedTypes.length}
        onClear={() => setSelectedTypes([])}
      >
        <ItemListFilter
          items={queryTypes}
          labels={Object.fromEntries(queryTypes.map((t) => [t, label(t)]))}
          selectedItems={selectedTypes}
          renderLabel={(t) => <FilterTypeLabel url={t} name={label(t)} color={types?.get(t)?.color} />}
          onItemToggle={toggleType}
          placeholder="Filter types..."
          emptyMessage="No types found matching"
          idPrefix="query-type"
          listMaxHeight={300}
        />
      </FilterSection>
    </div>
  );

  const open = (query: QuerySummary) => navigate(`/queries/${query.id}`);

  const copyId = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(undefined), 2000);
  };

  return (
    <div className="editor-home query-home">
      <div className="editor-home-search">
        <SearchBar
          value={searchInput}
          onChange={setSearchInput}
          onSearch={() => setSearch(searchInput)}
          placeholder="Search queries by title, description or id"
          ariaLabel="Search queries"
        />
      </div>

      {/* On a phone the filters collapse into one button so the list stays in view. Otherwise they are a column beside the list. */}
      {isMobile && (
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

      {isMobile && (
        <Modal show={showMobileFilters} onHide={() => setShowMobileFilters(false)} centered scrollable fullscreen="md-down">
          <Modal.Header closeButton>
            <Modal.Title>Filters</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <div className="mb-3">{scopeToggles}</div>
            {filterSheet}
          </Modal.Body>
          <Modal.Footer className="d-flex justify-content-between">
            <Button variant="outline-danger" onClick={clearFilters} disabled={activeFilterCount === 0}>
              Clear all
            </Button>
            <Button variant="dark" onClick={() => setShowMobileFilters(false)}>
              Done
            </Button>
          </Modal.Footer>
        </Modal>
      )}

      {activeFilterCount > 0 && (
        <Row className="mb-3">
          <Col>
            <div className="d-flex flex-wrap">
              {scope !== "all" && (
                <FilterPill
                  label="Show"
                  value={SCOPES.find(([value]) => value === scope)?.[1] ?? scope}
                  onRemove={() => setScope("all")}
                />
              )}
              {selectedTypes.map((t) => (
                <FilterPill key={t} label="Type" value={label(t)} title={t} onRemove={() => toggleType(t)} />
              ))}
            </div>
          </Col>
        </Row>
      )}

      {error ? (
        <Alert variant="danger" className="d-flex align-items-center justify-content-between">
          <span>{error}</span>
          <Button variant="outline-dark" size="sm" onClick={() => setReload((r) => r + 1)}>
            Retry
          </Button>
        </Alert>
      ) : (
        <div className="editor-home-body">
          {!isMobile && (
              <aside className="instance-filters" aria-label="Filters">
                <div className="instance-filters-header">
                  <h3 className="instance-filters-title">Filters</h3>
                  {activeFilterCount > 0 && (
                    <Button variant="link" size="sm" className="instance-filters-clear p-0" onClick={clearFilters}>
                      Clear all
                    </Button>
                  )}
                </div>
                {scopeToggles}
                {filterSheet}
              </aside>
            )}
          <div className="instance-list-column">
          <div className="instances-result-count text-muted small">
            {queries && `${visible.length} result${visible.length !== 1 ? "s" : ""}`}
          </div>
          <div className="table-scroll-container">
            <Table className="shared-queries-table instances-table query-home-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Title</th>
                  <th>Description</th>
                  <th>Permissions</th>
                </tr>
              </thead>
              <tbody>
                {!queries && (
                  <tr>
                    <td colSpan={4} className="text-center text-muted">
                      <Spinner animation="border" size="sm" role="status" className="me-2" />
                      Loading queries...
                    </td>
                  </tr>
                )}
                {queries && visible.length === 0 && (
                  <tr>
                    <td colSpan={4} className="links-empty-state">
                      {queries.length === 0
                        ? "No saved queries yet. Create a new query to get started."
                        : "No queries match the filters."}
                    </td>
                  </tr>
                )}
                {visible.map((query) => {
                  const space = findSpace(spaces, query.space);
                  const color = (query.type && types?.get(query.type)?.color) || "var(--mg-type-fallback)";
                  return (
                    <tr
                      key={query.id}
                      tabIndex={0}
                      onClick={() => open(query)}
                      onKeyDown={(e) => e.key === "Enter" && open(query)}
                      aria-label={`Open query ${query.label || query.id}`}
                    >
                      <td className="text-nowrap">
                        <FontAwesomeIcon icon={faCircle} className="type-color-icon me-2" style={{ color }} />
                        {query.type ? label(query.type) : "Unknown type"}
                      </td>
                      <td className="query-home-title">
                        <div>{query.label || <span className="text-muted">Untitled</span>}</div>
                        <div className="instance-id-info">
                          <span className="instance-id-text">{query.id}</span>
                          <span
                            className="copy-id-wrapper"
                            role="button"
                            tabIndex={0}
                            aria-label="Copy query ID"
                            onClick={(e) => {
                              e.stopPropagation();
                              copyId(query.id);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                e.stopPropagation();
                                copyId(query.id);
                              }
                            }}
                          >
                            <FontAwesomeIcon icon={faCopy} className="ms-2 copy-icon" />
                            <span className="copy-id-tooltip">{copiedId === query.id ? "ID copied!" : "Copy ID"}</span>
                          </span>
                        </div>
                        <div className="instance-space-info">Saved in space {spaceLabel(space, query.space)}</div>
                      </td>
                      <td className="query-home-description">{query.description}</td>
                      <td className="query-home-permissions">
                        <FontAwesomeIcon icon={faGlasses} className="me-2" title="Can view" />
                        <span className="visually-hidden">Can view</span>
                        {space?.canWrite && (
                          <>
                            <FontAwesomeIcon icon={faPen} title="Can edit" />
                            <span className="visually-hidden">Can edit</span>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </div>
          </div>
        </div>
      )}
    </div>
  );
}
