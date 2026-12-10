import React, { useMemo, useState } from "react";
import { Alert, Button, Form, Spinner } from "react-bootstrap";
import { Globe, Plus } from "lucide-react";
import { RoleDefinition } from "../../services/permissions";
import { useManagedSpaces } from "../../hooks/useManagedSpaces";
import { useSubNavActions } from "../../contexts/SubNavActionsContext";
import { useConfigurationMode } from "../../contexts/ConfigurationModeContext";
import { ConfigurationLock } from "../../components/ConfigurationNotices";
import { AssignmentDraft, AssignRoleModal, GLOBAL, newAssignmentDraft, RoleUserGroupsList, useRoleDefinitions } from "./RoleUserGroups";

/**
 * The overview of the roles of the core and the user groups they are assigned to - grouped by space (with the global
 * roles first) and role. Every space the user manages is listed - even without assignments (e.g. right after it has
 * been created). Who belongs to a user group is defined with the group itself (in the user groups section). The
 * assignments of a single space are shown along with the space as well.
 */
export default function PermissionsAdmin() {
  const { roles, definitions, userGroups, error, setError, busy, update, removeUserGroup } = useRoleDefinitions();
  const { spaces } = useManagedSpaces();
  const [filter, setFilter] = useState("");
  const [draft, setDraft] = useState<AssignmentDraft>();

  /** The role definitions grouped by space - global first, then the spaces by name (both even without definitions). */
  const sections = useMemo(() => {
    if (!definitions) {
      return [];
    }
    const grouped = new Map<string, RoleDefinition[]>([
      [GLOBAL, []],
      ...(spaces ?? []).map((s): [string, RoleDefinition[]] => [s.identifier, []]),
    ]);
    definitions.forEach((d) => {
      const key = d.space ?? GLOBAL;
      grouped.set(key, [...(grouped.get(key) ?? []), d]);
    });
    const term = filter.trim().toLowerCase();
    const names = new Map((userGroups ?? []).map((g) => [g.id, g.name.toLowerCase()]));
    return [...grouped.entries()]
      .filter(
        ([space, roleDefinitions]) =>
          !term ||
          (space || "global").toLowerCase().includes(term) ||
          roleDefinitions.some((d) => d.userGroups.some((g) => (names.get(g) ?? g).includes(term))),
      )
      .sort(([a], [b]) => (a === GLOBAL ? -1 : b === GLOBAL ? 1 : a.localeCompare(b)));
  }, [definitions, spaces, userGroups, filter]);

  const openDraft = (space: string) => setDraft(newAssignmentDraft(space, roles[0] ?? ""));

  const { readOnly } = useConfigurationMode();
  useSubNavActions(readOnly ? [] : [{ label: "Assign role", icon: <Plus size={16} />, onClick: () => openDraft(GLOBAL) }]);

  const save = async ({ space, role, userGroups: groups }: AssignmentDraft) => {
    if (await update(role, space.trim(), groups, false)) {
      setDraft(undefined);
    }
  };

  return (
    <div>
      <div className="d-flex align-items-center flex-wrap mb-3 gap-2">
        <Form.Control
          size="sm"
          type="search"
          className="admin-filter"
          placeholder="Filter by space or user group..."
          aria-label="Filter by space or user group"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        {definitions && (
          <span className="admin-result-count ms-auto">
            {sections.length} {sections.length === 1 ? "group" : "groups"}
          </span>
        )}
      </div>

      {error && (
        <Alert variant="danger" dismissible onClose={() => setError(undefined)}>
          {error}
        </Alert>
      )}

      {!definitions && !error && (
        <div className="admin-loading">
          <Spinner animation="border" size="sm" /> Loading permissions...
        </div>
      )}

      {definitions && sections.length === 0 && <p className="admin-empty">No permissions match the filter.</p>}

      <ConfigurationLock>
        {sections.map(([space, roleDefinitions]) => {
          const spaceLabel = space === GLOBAL ? "Global" : space;
          return (
            <section key={space || "global"} className="admin-space-card">
              <div className="admin-space-header">
                {space === GLOBAL && <Globe size={16} aria-hidden />}
                <span>{spaceLabel}</span>
                <Button
                  size="sm"
                  variant="link"
                  className="ms-auto edit-icon-btn admin-icon-btn"
                  title={`Assign role (${spaceLabel})`}
                  aria-label={`Assign role (${spaceLabel})`}
                  onClick={() => openDraft(space)}
                >
                  <Plus size={16} />
                </Button>
              </div>
              <div className="admin-space-body">
                <RoleUserGroupsList
                  roleDefinitions={roleDefinitions}
                  userGroups={userGroups}
                  emptyText={space === GLOBAL ? "No global roles are assigned." : "No roles are assigned in this space."}
                  busy={busy}
                  onRemove={removeUserGroup}
                />
              </div>
            </section>
          );
        })}
      </ConfigurationLock>

      <AssignRoleModal
        draft={draft}
        roles={roles}
        spaces={(spaces ?? []).map((s) => s.identifier)}
        definitions={definitions}
        userGroups={userGroups}
        busy={busy}
        onChange={setDraft}
        onHide={() => setDraft(undefined)}
        onSave={save}
      />
    </div>
  );
}
