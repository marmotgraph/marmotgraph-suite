import React, { useMemo, useState } from "react";
import { Alert, Button, Form, Modal, Spinner } from "react-bootstrap";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useSubNavActions } from "../../contexts/SubNavActionsContext";
import { useConfigurationMode } from "../../contexts/ConfigurationModeContext";
import { ConfigurationLock } from "../../components/ConfigurationNotices";
import { useUserGroups } from "../../hooks/useUserGroups";
import {
  deleteUserGroup,
  EVERY_AUTHENTICATED_USER,
  isEveryAuthenticatedUser as isEveryone,
  parseClaims,
  saveUserGroup,
  UserGroup,
} from "../../services/userGroups";

interface UserGroupDraft {
  id?: string;
  name: string;
  description: string;
  /** Every authenticated user is part of the group - otherwise the users matching the claims */
  everyone: boolean;
  claims: string;
}

const CLAIMS_EXAMPLE = '{\n  "groups": ["^/curators$"]\n}';

/**
 * Manages the user groups - reusable claim patterns deciding who gets a role (permissions), a tool or a tenant listed.
 * A change of the claims applies right away to everything the group is assigned to. A group can only be deleted once
 * it isn't assigned anymore (the core rejects it otherwise).
 */
export default function UserGroupsAdmin() {
  const { getAccessToken } = useAuth();
  const { userGroups, error, setError, reload } = useUserGroups();
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<UserGroupDraft>();

  const open = (group?: UserGroup) => {
    const everyone = !group || isEveryone(group.claims);
    setDraft({
      id: group?.id,
      name: group?.name ?? "",
      description: group?.description ?? "",
      everyone,
      claims: group && !everyone ? JSON.stringify(group.claims, null, 2) : CLAIMS_EXAMPLE,
    });
  };

  const { readOnly } = useConfigurationMode();
  useSubNavActions(readOnly ? [] : [{ label: "Add user group", icon: <Plus size={16} />, onClick: () => open() }]);

  const filtered = useMemo(() => {
    const term = filter.trim().toLowerCase();
    return (userGroups ?? []).filter(
      (g) =>
        !term ||
        g.name.toLowerCase().includes(term) ||
        !!g.description?.toLowerCase().includes(term) ||
        JSON.stringify(g.claims).toLowerCase().includes(term),
    );
  }, [userGroups, filter]);

  /** Runs the modification and reloads the user groups - true if it succeeded. */
  const modify = async (action: (token: string) => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await action(await getAccessToken());
      reload();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const remove = (group: UserGroup) => {
    if (window.confirm(`Delete the user group "${group.name}"? This is only possible if it isn't assigned to a role, a tool or a tenant anymore.`)) {
      void modify((token) => deleteUserGroup(token, group.id));
    }
  };

  const draftClaims = useMemo(() => (draft && !draft.everyone ? parseClaims(draft.claims) : {}), [draft]);
  const draftValid = !!draft?.name.trim() && (draft.everyone || !!draftClaims.claims);

  const save = async () => {
    const claims = draft?.everyone ? EVERY_AUTHENTICATED_USER : draftClaims.claims;
    if (!draft || !claims) {
      return;
    }
    const specification = { name: draft.name.trim(), description: draft.description.trim() || undefined, claims };
    if (await modify((token) => saveUserGroup(token, specification, draft.id))) {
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
          placeholder="Filter by name or claims..."
          aria-label="Filter by name or claims"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        {userGroups && (
          <span className="admin-result-count ms-auto">
            {userGroups.length} {userGroups.length === 1 ? "user group" : "user groups"}
          </span>
        )}
      </div>

      <p className="admin-transfer-hint">
        A user group decides who is part of it by the user information of the identity provider. Roles, tools and tenants are assigned
        to user groups - changing the claims of a group applies right away to everything it is assigned to.
      </p>

      {error && (
        <Alert variant="danger" dismissible onClose={() => setError(undefined)}>
          {error}
        </Alert>
      )}

      {!userGroups && !error && (
        <div className="admin-loading">
          <Spinner animation="border" size="sm" /> Loading user groups...
        </div>
      )}

      {userGroups?.length === 0 && <p className="admin-empty">No user groups are defined yet. Add one to assign roles, tools or tenants to it.</p>}
      {!!userGroups?.length && filtered.length === 0 && <p className="admin-empty">No user groups match the filter.</p>}

      {filtered.length > 0 && (
        <ConfigurationLock>
          <section className="admin-space-card">
            <div className="admin-space-body">
              {filtered.map((group) => (
                <div key={group.id} className="admin-role">
                  <div className="d-flex align-items-start gap-2">
                    <div className="flex-grow-1 admin-tool-text">
                      <div className="admin-tool-name">{group.name}</div>
                      {group.description && <div className="admin-tool-description">{group.description}</div>}
                      <div className="admin-tool-claims">
                        <span className="admin-kicker">Members</span>{" "}
                        {isEveryone(group.claims) ? <span>every authenticated user</span> : <code>{JSON.stringify(group.claims)}</code>}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="link"
                      className="edit-icon-btn admin-icon-btn"
                      title={`Edit user group (${group.name})`}
                      aria-label={`Edit user group (${group.name})`}
                      onClick={() => open(group)}
                    >
                      <Pencil size={14} />
                    </Button>
                    <Button
                      size="sm"
                      variant="link"
                      className="edit-icon-btn admin-icon-btn"
                      title={`Delete user group (${group.name})`}
                      aria-label={`Delete user group (${group.name})`}
                      disabled={busy}
                      onClick={() => remove(group)}
                    >
                      <Trash2 size={14} />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </ConfigurationLock>
      )}

      <Modal show={!!draft} onHide={() => setDraft(undefined)} centered className="admin-modal">
        <Modal.Header closeButton>
          <Modal.Title>{draft?.id ? "Edit user group" : "Add user group"}</Modal.Title>
        </Modal.Header>
        {draft && (
          <Modal.Body>
            <Form.Group className="mb-3" controlId="user-group-name">
              <Form.Label>Name</Form.Label>
              <Form.Control
                size="sm"
                placeholder="e.g. Curators"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
              <Form.Text muted>Unique, ignoring the case.</Form.Text>
            </Form.Group>
            <Form.Group className="mb-3" controlId="user-group-description">
              <Form.Label>Description</Form.Label>
              <Form.Control
                as="textarea"
                rows={2}
                size="sm"
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              />
            </Form.Group>
            <fieldset>
              <legend className="form-label fs-6">Members</legend>
              <Form.Check
                type="radio"
                id="user-group-everyone"
                name="user-group-members"
                label="Every authenticated user"
                checked={draft.everyone}
                onChange={() => setDraft({ ...draft, everyone: true })}
              />
              <Form.Check
                type="radio"
                id="user-group-claims"
                name="user-group-members"
                label="Users matching the claims"
                checked={!draft.everyone}
                onChange={() => setDraft({ ...draft, everyone: false })}
              />
            </fieldset>
            {!draft.everyone && (
              <Form.Group className="mt-2" controlId="user-group-claims-json">
                <Form.Control
                  as="textarea"
                  rows={6}
                  className="admin-code"
                  aria-label="Claims (JSON)"
                  value={draft.claims}
                  isInvalid={!!draftClaims.error}
                  onChange={(e) => setDraft({ ...draft, claims: e.target.value })}
                />
                <Form.Control.Feedback type="invalid">{draftClaims.error}</Form.Control.Feedback>
                <Form.Text muted>
                  Matched against the user information of the identity provider - the leaves are regular expressions (or lists of them),
                  e.g. <code>{'{"groups": ["^/curators$"]}'}</code>.
                </Form.Text>
              </Form.Group>
            )}
          </Modal.Body>
        )}
        <Modal.Footer>
          <Button variant="outline-secondary" onClick={() => setDraft(undefined)}>
            Cancel
          </Button>
          <Button variant="dark" disabled={busy || !draftValid} onClick={save}>
            {busy ? <Spinner animation="border" size="sm" /> : "Save"}
          </Button>
        </Modal.Footer>
      </Modal>
    </div>
  );
}
