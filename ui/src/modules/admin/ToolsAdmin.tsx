import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Button, Form, Modal, Spinner } from "react-bootstrap";
import { ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { DisabledHint } from "../../components/DisabledHint";
import ToolCategoryIcon from "../../components/ToolCategoryIcon";
import { useAuth } from "../../contexts/AuthContext";
import { useTools } from "../../contexts/ToolsContext";
import { useUserGroups } from "../../hooks/useUserGroups";
import { fetchTenantNames } from "../../services/tenants";
import { isEveryAuthenticatedUser, sortByName } from "../../services/userGroups";
import { UserGroupChecklist, UserGroupNames } from "./UserGroupPicker";
import {
  deleteTool,
  deleteToolCategory,
  fetchToolCategories,
  fetchToolDefinitions,
  iconSource,
  saveTool,
  saveToolCategory,
  ToolCategory,
  ToolDefinition,
} from "../../services/tools";
import { useConfigurationMode } from "../../contexts/ConfigurationModeContext";
import { ConfigurationLock } from "../../components/ConfigurationNotices";

interface CategoryDraft {
  id?: string;
  name: string;
  icon: string;
}

interface ToolDraft {
  id?: string;
  name: string;
  description: string;
  categoryId: string;
  endpoint: string;
  /** The ids of the user groups whose users get the tool listed */
  userGroups: string[];
  /** The names of the tenants the tool is listed in - null for all of them */
  tenants: string[] | null;
}

/**
 * Manages the tools built on top of the graph - grouped by the category they are listed in. Categories carry the icon
 * shown in the navigation, tools the user groups and tenants deciding who gets them listed.
 */
export default function ToolsAdmin() {
  const { getAccessToken } = useAuth();
  const { reload: reloadNavigation } = useTools();
  const [categories, setCategories] = useState<ToolCategory[]>();
  const [definitions, setDefinitions] = useState<ToolDefinition[]>([]);
  const [error, setError] = useState<string>();
  const [filter, setFilter] = useState("");
  const { readOnly } = useConfigurationMode();
  const [busy, setBusy] = useState(false);
  const [categoryDraft, setCategoryDraft] = useState<CategoryDraft>();
  const [toolDraft, setToolDraft] = useState<ToolDraft>();
  const { userGroups, error: userGroupsError } = useUserGroups();
  const [tenantNames, setTenantNames] = useState<string[]>([]);

  useEffect(() => {
    getAccessToken()
      .then(fetchTenantNames)
      .then(setTenantNames)
      .catch((e: Error) => setError(e.message));
  }, [getAccessToken]);

  useEffect(() => setError((current) => current ?? userGroupsError), [userGroupsError]);

  const load = useCallback(() => {
    getAccessToken()
      .then((token) => Promise.all([fetchToolCategories(token), fetchToolDefinitions(token)]))
      .then(([c, d]) => {
        setCategories(c);
        setDefinitions(d);
      })
      .catch((e: Error) => setError(e.message));
  }, [getAccessToken]);

  useEffect(load, [load]);

  /** The categories with their tools - filtered by the names of either. */
  const sections = useMemo(() => {
    const term = filter.trim().toLowerCase();
    return (categories ?? [])
      .map((category) => {
        const tools = definitions.filter((d) => d.category?.id === category.id);
        const categoryMatches = !term || category.name.toLowerCase().includes(term);
        return {
          category,
          count: tools.length,
          tools: categoryMatches ? tools : tools.filter((t) => t.name.toLowerCase().includes(term)),
          visible: categoryMatches || tools.some((t) => t.name.toLowerCase().includes(term)),
        };
      })
      .filter((section) => section.visible);
  }, [categories, definitions, filter]);

  /** Runs the modification and reloads everything (including the navigation) - true if it succeeded. */
  const modify = async (action: (token: string) => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await action(await getAccessToken());
      load();
      reloadNavigation();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const removeCategory = (category: ToolCategory) => {
    if (window.confirm(`Delete the category "${category.name}"?`)) {
      void modify((token) => deleteToolCategory(token, category.id));
    }
  };

  const removeTool = (tool: ToolDefinition) => {
    if (window.confirm(`Delete the tool "${tool.name}"? It is no longer listed to anyone.`)) {
      void modify((token) => deleteTool(token, tool.id));
    }
  };

  const saveCategoryDraft = async () => {
    if (
      categoryDraft &&
      (await modify((token) =>
        saveToolCategory(token, { id: categoryDraft.id, name: categoryDraft.name.trim(), icon: categoryDraft.icon.trim() || undefined }),
      ))
    ) {
      setCategoryDraft(undefined);
    }
  };

  const saveToolDraft = async () => {
    if (!toolDraft) {
      return;
    }
    const specification = {
      name: toolDraft.name.trim(),
      description: toolDraft.description.trim() || undefined,
      categoryId: toolDraft.categoryId,
      endpoint: toolDraft.endpoint.trim(),
      userGroups: toolDraft.userGroups,
      tenants: toolDraft.tenants,
    };
    if (await modify((token) => saveTool(token, specification, toolDraft.id))) {
      setToolDraft(undefined);
    }
  };

  /** Opens the tool - a new one is listed in all tenants to the (first) user group of every authenticated user. */
  const openTool = (categoryId: string, tool?: ToolDefinition) => {
    const everybody = userGroups?.find((g) => isEveryAuthenticatedUser(g.claims));
    setToolDraft({
      id: tool?.id,
      name: tool?.name ?? "",
      description: tool?.description ?? "",
      categoryId: tool?.category?.id ?? categoryId,
      endpoint: tool?.endpoint ?? "",
      userGroups: tool ? tool.userGroups ?? [] : everybody ? [everybody.id] : [],
      tenants: tool?.tenants ?? null,
    });
  };

  /** The tenants a tool can be listed in - including the ones of the tool which aren't listed to the user. */
  const selectableTenants = useMemo(
    () => [...new Set([...tenantNames, ...(toolDraft?.tenants ?? [])])],
    [tenantNames, toolDraft?.tenants],
  );

  const toggleTenant = (tenant: string, checked: boolean) =>
    toolDraft &&
    setToolDraft({
      ...toolDraft,
      tenants: selectableTenants.filter((t) => (t === tenant ? checked : toolDraft.tenants?.includes(t))),
    });

  const iconPreview = iconSource(categoryDraft?.icon);
  const toolDraftValid =
    !!toolDraft?.name.trim() &&
    !!toolDraft.categoryId &&
    /^https?:\/\/\S+$/i.test(toolDraft.endpoint.trim()) &&
    toolDraft.userGroups.length > 0 &&
    (toolDraft.tenants === null || toolDraft.tenants.length > 0);

  return (
    <div>
      <div className="d-flex align-items-center flex-wrap mb-3 gap-2">
        <Form.Control
          size="sm"
          type="search"
          className="admin-filter"
          placeholder="Filter by category or tool..."
          aria-label="Filter by category or tool"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <Button size="sm" variant="outline-secondary" disabled={readOnly} onClick={() => setCategoryDraft({ name: "", icon: "" })}>
          <Plus size={14} aria-hidden /> Add category
        </Button>
        {categories && (
          <span className="admin-result-count ms-auto">
            {definitions.length} {definitions.length === 1 ? "tool" : "tools"} in {categories.length}{" "}
            {categories.length === 1 ? "category" : "categories"}
          </span>
        )}
      </div>

      {error && (
        <Alert variant="danger" dismissible onClose={() => setError(undefined)}>
          {error}
        </Alert>
      )}

      {!categories && !error && (
        <div className="admin-loading">
          <Spinner animation="border" size="sm" /> Loading tools...
        </div>
      )}

      {categories?.length === 0 && <p className="admin-empty">No categories are defined yet. Add one to register tools in it.</p>}
      {!!categories?.length && sections.length === 0 && <p className="admin-empty">No tools match the filter.</p>}

      <ConfigurationLock>
        {sections.map(({ category, count, tools }) => (
          <section key={category.id} className="admin-space-card">
            <div className="admin-space-header">
              <span className="admin-tool-category-icon" aria-hidden="true">
                <ToolCategoryIcon icon={category.icon} size={16} />
              </span>
              <span>{category.name}</span>
              <span className="admin-space-unspecified">
                {count} {count === 1 ? "tool" : "tools"}
              </span>
              <Button
                size="sm"
                variant="link"
                className="ms-auto edit-icon-btn admin-icon-btn"
                title={`Add tool (${category.name})`}
                aria-label={`Add tool (${category.name})`}
                onClick={() => openTool(category.id)}
              >
                <Plus size={16} />
              </Button>
              <Button
                size="sm"
                variant="link"
                className="edit-icon-btn admin-icon-btn"
                title={`Edit category (${category.name})`}
                aria-label={`Edit category (${category.name})`}
                onClick={() => setCategoryDraft({ id: category.id, name: category.name, icon: category.icon ?? "" })}
              >
                <Pencil size={16} />
              </Button>
              <DisabledHint reason={count > 0 ? "Only a category without tools can be deleted" : undefined}>
                <Button
                  size="sm"
                  variant="link"
                  className="edit-icon-btn admin-icon-btn"
                  title={`Delete category (${category.name})`}
                  aria-label={`Delete category (${category.name})`}
                  disabled={busy || count > 0}
                  onClick={() => removeCategory(category)}
                >
                  <Trash2 size={16} />
                </Button>
              </DisabledHint>
            </div>
            <div className="admin-space-body">
              {tools.length === 0 && <p className="admin-space-empty">No tools are registered in this category.</p>}
              {tools.map((tool) => (
                <div key={tool.id} className="admin-role">
                  <div className="d-flex align-items-start gap-2">
                    <div className="flex-grow-1 admin-tool-text">
                      <div className="admin-tool-name">{tool.name}</div>
                      {tool.description && <div className="admin-tool-description">{tool.description}</div>}
                      <a className="admin-tool-endpoint" href={tool.endpoint} target="_blank" rel="noopener noreferrer">
                        {tool.endpoint}
                        <ExternalLink size={12} className="ms-1" aria-hidden="true" />
                        <span className="visually-hidden"> (opens in a new tab)</span>
                      </a>
                      <div className="admin-tool-claims">
                        <span className="admin-kicker">Listed to</span>{" "}
                        <UserGroupNames ids={sortByName(tool.userGroups ?? [], userGroups)} userGroups={userGroups} />
                      </div>
                      <div className="admin-tool-claims">
                        <span className="admin-kicker">Tenants</span>{" "}
                        {tool.tenants ? (
                          <span className="admin-user-group-names">
                            {tool.tenants.map((t) => (
                              <span key={t} className="admin-space-setting">
                                {t}
                              </span>
                            ))}
                          </span>
                        ) : (
                          <span>all</span>
                        )}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="link"
                      className="edit-icon-btn admin-icon-btn"
                      title={`Edit tool (${tool.name})`}
                      aria-label={`Edit tool (${tool.name})`}
                      onClick={() => openTool(category.id, tool)}
                    >
                      <Pencil size={14} />
                    </Button>
                    <Button
                      size="sm"
                      variant="link"
                      className="edit-icon-btn admin-icon-btn"
                      title={`Delete tool (${tool.name})`}
                      aria-label={`Delete tool (${tool.name})`}
                      disabled={busy}
                      onClick={() => removeTool(tool)}
                    >
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </ConfigurationLock>

      <Modal show={!!categoryDraft} onHide={() => setCategoryDraft(undefined)} centered className="admin-modal">
        <Modal.Header closeButton>
          <Modal.Title>{categoryDraft?.id ? "Edit category" : "Add category"}</Modal.Title>
        </Modal.Header>
        {categoryDraft && (
          <Modal.Body>
            <Form.Group className="mb-3" controlId="tool-category-name">
              <Form.Label>Name</Form.Label>
              <Form.Control
                size="sm"
                placeholder="e.g. Search"
                value={categoryDraft.name}
                onChange={(e) => setCategoryDraft({ ...categoryDraft, name: e.target.value })}
              />
            </Form.Group>
            <Form.Group controlId="tool-category-icon">
              <Form.Label>Icon (SVG)</Form.Label>
              <div className="d-flex gap-3 align-items-start">
                <Form.Control
                  as="textarea"
                  rows={6}
                  className="admin-code"
                  placeholder='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">...</svg>'
                  value={categoryDraft.icon}
                  onChange={(e) => setCategoryDraft({ ...categoryDraft, icon: e.target.value })}
                />
                <div className="admin-tool-icon-preview" aria-label="Icon preview" role="img">
                  {iconPreview ? <img src={iconPreview} alt="" /> : <span>None</span>}
                </div>
              </div>
              <Form.Text muted>
                Shown in the navigation. It has to be a self-contained SVG: no scripts, event handlers or links to anything outside
                the icon. Leave it empty for a generic icon.
              </Form.Text>
            </Form.Group>
          </Modal.Body>
        )}
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setCategoryDraft(undefined)}>
            Cancel
          </Button>
          <Button variant="dark" disabled={busy || !categoryDraft?.name.trim()} onClick={saveCategoryDraft}>
            {busy ? <Spinner animation="border" size="sm" /> : "Save"}
          </Button>
        </Modal.Footer>
      </Modal>

      <Modal show={!!toolDraft} onHide={() => setToolDraft(undefined)} centered className="admin-modal">
        <Modal.Header closeButton>
          <Modal.Title>{toolDraft?.id ? "Edit tool" : "Add tool"}</Modal.Title>
        </Modal.Header>
        {toolDraft && (
          <Modal.Body>
            <Form.Group className="mb-3" controlId="tool-name">
              <Form.Label>Name</Form.Label>
              <Form.Control
                size="sm"
                placeholder="e.g. Dataset search"
                value={toolDraft.name}
                onChange={(e) => setToolDraft({ ...toolDraft, name: e.target.value })}
              />
            </Form.Group>
            <Form.Group className="mb-3" controlId="tool-description">
              <Form.Label>Description</Form.Label>
              <Form.Control
                as="textarea"
                rows={2}
                size="sm"
                value={toolDraft.description}
                onChange={(e) => setToolDraft({ ...toolDraft, description: e.target.value })}
              />
            </Form.Group>
            <Form.Group className="mb-3" controlId="tool-category">
              <Form.Label>Category</Form.Label>
              <Form.Select size="sm" value={toolDraft.categoryId} onChange={(e) => setToolDraft({ ...toolDraft, categoryId: e.target.value })}>
                {categories?.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Form.Select>
            </Form.Group>
            <Form.Group className="mb-3" controlId="tool-endpoint">
              <Form.Label>URL</Form.Label>
              <Form.Control
                size="sm"
                type="url"
                placeholder="https://search.example.org"
                value={toolDraft.endpoint}
                isInvalid={!!toolDraft.endpoint.trim() && !/^https?:\/\/\S+$/i.test(toolDraft.endpoint.trim())}
                onChange={(e) => setToolDraft({ ...toolDraft, endpoint: e.target.value })}
              />
              <Form.Control.Feedback type="invalid">The URL has to start with http:// or https://</Form.Control.Feedback>
            </Form.Group>
            <fieldset className="mb-3">
              <legend className="form-label fs-6">
                Listed to{" "}
                {toolDraft.userGroups.length > 0 && <span className="admin-result-count">{toolDraft.userGroups.length} selected</span>}
              </legend>
              <UserGroupChecklist
                idPrefix="tool-user-group"
                userGroups={userGroups}
                selected={toolDraft.userGroups}
                onChange={(groups) => setToolDraft({ ...toolDraft, userGroups: groups })}
              />
              <Form.Text muted>The users of the selected groups get the tool listed - at least one. Administrators see all tools.</Form.Text>
            </fieldset>
            <fieldset>
              <legend className="form-label fs-6">Tenants</legend>
              <Form.Check
                type="radio"
                id="tool-tenants-all"
                name="tool-tenants"
                label="All tenants"
                checked={toolDraft.tenants === null}
                onChange={() => setToolDraft({ ...toolDraft, tenants: null })}
              />
              <Form.Check
                type="radio"
                id="tool-tenants-selected"
                name="tool-tenants"
                label="Only the selected tenants"
                checked={toolDraft.tenants !== null}
                onChange={() => setToolDraft({ ...toolDraft, tenants: toolDraft.tenants ?? [] })}
              />
              {toolDraft.tenants !== null && (
                <div className="admin-checklist mt-2">
                  {selectableTenants.map((tenant) => (
                    <Form.Check
                      key={tenant}
                      id={`tool-tenant-${tenant}`}
                      label={tenant}
                      checked={!!toolDraft.tenants?.includes(tenant)}
                      onChange={(e) => toggleTenant(tenant, e.target.checked)}
                    />
                  ))}
                </div>
              )}
              <Form.Text muted>The tool is listed if both match - the user groups and the tenant the user works in.</Form.Text>
            </fieldset>
          </Modal.Body>
        )}
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setToolDraft(undefined)}>
            Cancel
          </Button>
          <Button variant="dark" disabled={busy || !toolDraftValid} onClick={saveToolDraft}>
            {busy ? <Spinner animation="border" size="sm" /> : "Save"}
          </Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
}

