import React, { useCallback, useEffect, useState } from "react";
import { Button, Form, Modal, Spinner } from "react-bootstrap";
import { Trash2 } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useUserGroups } from "../../hooks/useUserGroups";
import { fetchRoleDefinitions, fetchRoles, RoleDefinition, updateRoleDefinition } from "../../services/permissions";
import { sortByName, UserGroup } from "../../services/userGroups";
import { UserGroupChecklist } from "./UserGroupPicker";

/** The key of the global role definitions */
export const GLOBAL = "";

/** The global functionalities required to see (and modify) the assignments of the roles in the core. */
export const PERMISSION_FUNCTIONALITIES = ["CREATE_PERMISSION", "DELETE_PERMISSION"];

/** If the assignments of the roles can be managed with the given global functionalities. */
export function canManagePermissions(functionalities: string[] | undefined): boolean {
  return !!functionalities?.some((f) => PERMISSION_FUNCTIONALITIES.includes(f));
}

function sameRole(a: { space?: string | null; role: string }, b: { space?: string | null; role: string }) {
  return (a.space ?? GLOBAL) === (b.space ?? GLOBAL) && a.role === b.role;
}

/**
 * Loads the roles of the core, the user groups they are assigned to and the user groups themselves - and keeps them up
 * to date when they are modified.
 */
export function useRoleDefinitions() {
  const { getAccessToken } = useAuth();
  const { userGroups, error: userGroupsError } = useUserGroups();
  const [roles, setRoles] = useState<string[]>([]);
  const [definitions, setDefinitions] = useState<RoleDefinition[]>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getAccessToken()
      .then((token) => Promise.all([fetchRoles(token), fetchRoleDefinitions(token)]))
      .then(([r, d]) => {
        setRoles(r);
        setDefinitions(d);
      })
      .catch((e: Error) => setError(e.message));
  }, [getAccessToken]);

  useEffect(() => setError((current) => current ?? userGroupsError), [userGroupsError]);

  /** Takes over the definition of a role as returned by the core after an update (dropping it if nothing remains). */
  const apply = useCallback(
    (updated: RoleDefinition) =>
      setDefinitions((current) => {
        const others = (current ?? []).filter((d) => !sameRole(d, updated));
        if (!updated.userGroups?.length) {
          return others;
        }
        return [...others, updated].sort(
          (a, b) => (a.space ?? GLOBAL).localeCompare(b.space ?? GLOBAL) || roles.indexOf(a.role) - roles.indexOf(b.role),
        );
      }),
    [roles],
  );

  /** Assigns the role of the space to the user groups (or removes them) - reports whether it succeeded. */
  const update = async (role: string, space: string, groups: string[], remove: boolean) => {
    setBusy(true);
    setError(undefined);
    try {
      apply(await updateRoleDefinition(await getAccessToken(), role, space || null, groups, remove));
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** Removes the user group from the role after the confirmation of the user. */
  const removeUserGroup = (definition: RoleDefinition, userGroup: string) => {
    const where = definition.space ? `in the space "${definition.space}"` : "globally";
    const name = userGroups?.find((g) => g.id === userGroup)?.name ?? userGroup;
    if (window.confirm(`Remove the user group "${name}" from the role "${definition.role}" ${where}?`)) {
      void update(definition.role, definition.space ?? GLOBAL, [userGroup], true);
    }
  };

  return { roles, definitions, userGroups, error, setError, busy, update, removeUserGroup };
}

/** The role definitions of the space (global if it is {@link GLOBAL}). */
export function definitionsOf(definitions: RoleDefinition[] | undefined, space: string): RoleDefinition[] {
  return (definitions ?? []).filter((d) => (d.space ?? GLOBAL) === space);
}

/** The user groups of the roles in one space - each one can be removed on its own (read only without onRemove). */
export function RoleUserGroupsList({ roleDefinitions, userGroups, emptyText, busy = false, onRemove }: Readonly<{
  roleDefinitions: RoleDefinition[];
  userGroups: UserGroup[] | undefined;
  emptyText: string;
  busy?: boolean;
  onRemove?: (definition: RoleDefinition, userGroup: string) => void;
}>) {
  if (roleDefinitions.length === 0) {
    return <p className="admin-space-empty">{emptyText}</p>;
  }
  return (
    <>
      {roleDefinitions.map((definition) => (
        <div key={definition.role} className="admin-role">
          <div className="admin-kicker">{definition.role}</div>
          <ul className="list-unstyled mb-0">
            {sortByName(definition.userGroups, userGroups).map((id) => {
              const group = userGroups?.find((g) => g.id === id);
              const name = group?.name ?? id;
              return (
                <li key={id} className="admin-claim d-flex align-items-center">
                  <span className="flex-grow-1 admin-user-group-text">
                    <span className={group ? "admin-user-group-name" : "admin-identifier"}>{name}</span>
                    {group?.description && <span className="admin-user-group-description">{group.description}</span>}
                  </span>
                  {onRemove && (
                    <Button
                      size="sm"
                      variant="link"
                      className="ms-2 edit-icon-btn admin-icon-btn"
                      title="Remove this user group"
                      aria-label={`Remove the user group ${name} from ${definition.role}`}
                      disabled={busy}
                      onClick={() => onRemove(definition, id)}
                    >
                      <Trash2 size={14} />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </>
  );
}

/** A role which is about to be assigned to user groups. */
export interface AssignmentDraft {
  space: string;
  role: string;
  userGroups: string[];
}

export function newAssignmentDraft(space: string, role: string): AssignmentDraft {
  return { space, role, userGroups: [] };
}

/**
 * Asks for the user groups to assign a role to - the user groups the role is already assigned to aren't offered.
 *
 * @param spaces the spaces to suggest - the space can't be changed if they are not given
 */
export function AssignRoleModal({ draft, roles, spaces, definitions, userGroups, busy, onChange, onHide, onSave }: Readonly<{
  draft?: AssignmentDraft;
  roles: string[];
  spaces?: string[];
  definitions: RoleDefinition[] | undefined;
  userGroups: UserGroup[] | undefined;
  busy: boolean;
  onChange: (draft: AssignmentDraft) => void;
  onHide: () => void;
  onSave: (draft: AssignmentDraft) => void;
}>) {
  const assigned = draft ? ((definitions ?? []).find((d) => sameRole(d, { space: draft.space.trim(), role: draft.role }))?.userGroups ?? []) : [];
  // Groups selected before the space or role changed may be assigned already - they are left out
  const selected = draft?.userGroups.filter((g) => !assigned.includes(g)) ?? [];

  return (
    <Modal show={!!draft} onHide={onHide} centered className="admin-modal">
      <Modal.Header closeButton>
        <Modal.Title>{draft && !spaces ? `Assign role (${draft.space || "Global"})` : "Assign role"}</Modal.Title>
      </Modal.Header>
      {draft && (
        <Modal.Body>
          {spaces && (
            <Form.Group className="mb-3" controlId="admin-assignment-space">
              <Form.Label>Space</Form.Label>
              <Form.Control
                size="sm"
                list="admin-spaces"
                placeholder="Leave empty for a global role"
                value={draft.space}
                onChange={(e) => onChange({ ...draft, space: e.target.value })}
              />
              <datalist id="admin-spaces">
                {spaces.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </Form.Group>
          )}
          <Form.Group className="mb-3" controlId="admin-assignment-role">
            <Form.Label>Role</Form.Label>
            <Form.Select size="sm" value={draft.role} onChange={(e) => onChange({ ...draft, role: e.target.value })}>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Form.Select>
          </Form.Group>
          <fieldset>
            <legend className="form-label fs-6">
              User groups{" "}
              {selected.length > 0 && <span className="admin-result-count">{selected.length} selected</span>}
            </legend>
            <UserGroupChecklist
              idPrefix="admin-assignment-group"
              userGroups={userGroups}
              exclude={assigned}
              selected={selected}
              onChange={(groups) => onChange({ ...draft, userGroups: groups })}
            />
            <Form.Text muted>The users of the selected groups get the role - in addition to the groups it is assigned to already.</Form.Text>
          </fieldset>
        </Modal.Body>
      )}
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onHide}>
          Cancel
        </Button>
        <Button variant="dark" disabled={busy || selected.length === 0 || !draft?.role} onClick={() => draft && onSave({ ...draft, userGroups: selected })}>
          {busy ? <Spinner animation="border" size="sm" /> : "Assign"}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
