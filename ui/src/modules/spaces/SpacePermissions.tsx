import React from "react";
import { Alert, Spinner } from "react-bootstrap";
import { Link } from "react-router-dom";
import { definitionsOf, RoleUserGroupsList, useRoleDefinitions } from "../admin/RoleUserGroups";

/** The user groups the roles in the space are assigned to - read only, they are managed in the permissions of the admin module. */
export default function SpacePermissions({ space }: { space: string }) {
  const { definitions, userGroups, error, setError } = useRoleDefinitions();

  return (
    <div>
      {error && (
        <Alert variant="danger" dismissible onClose={() => setError(undefined)}>
          {error}
        </Alert>
      )}
      <p className="text-muted small">
        The users of the user groups a role is assigned to are granted the role in the space. The assignments are managed in the{" "}
        <Link to="/admin/permissions" className="admin-link">
          permissions
        </Link>
        .
      </p>
      {!definitions && !error && (
        <div className="admin-loading">
          <Spinner animation="border" size="sm" /> Loading permissions...
        </div>
      )}
      {definitions && (
        <section className="admin-space-card">
          <div className="admin-space-body">
            <RoleUserGroupsList
              roleDefinitions={definitionsOf(definitions, space)}
              userGroups={userGroups}
              emptyText="No roles are assigned in this space."
            />
          </div>
        </section>
      )}
    </div>
  );
}
