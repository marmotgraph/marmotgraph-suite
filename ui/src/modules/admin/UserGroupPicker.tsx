import React from "react";
import { Form } from "react-bootstrap";
import { Link, useInRouterContext } from "react-router-dom";
import { UserGroup } from "../../services/userGroups";

/** The path of the admin section the user groups are defined in. */
export const USER_GROUPS_PATH = "/admin/user-groups";

/** Points to the section the user groups are defined in - as plain text outside of a router (e.g. in isolated tests). */
function UserGroupsLink({ children }: Readonly<{ children: React.ReactNode }>) {
  return useInRouterContext() ? (
    <Link to={USER_GROUPS_PATH} className="admin-link">
      {children}
    </Link>
  ) : (
    <>{children}</>
  );
}

/**
 * The user groups to choose from - each with its description. Groups which are listed in `exclude` (e.g. the ones a
 * role is already assigned to) aren't offered.
 */
export function UserGroupChecklist({ userGroups, selected, onChange, idPrefix, exclude = [], disabled = false }: Readonly<{
  userGroups: UserGroup[] | undefined;
  selected: string[];
  onChange: (selected: string[]) => void;
  /** Makes the ids of the checkboxes unique on the page */
  idPrefix: string;
  exclude?: string[];
  disabled?: boolean;
}>) {
  const offered = (userGroups ?? []).filter((g) => !exclude.includes(g.id));
  if (!userGroups) {
    return <p className="admin-space-empty">Loading user groups...</p>;
  }
  if (offered.length === 0) {
    return (
      <p className="admin-space-empty">
        {userGroups.length === 0 ? "No user groups are defined yet" : "There are no further user groups"} - they are defined in the{" "}
        <UserGroupsLink>user groups</UserGroupsLink>.
      </p>
    );
  }
  const toggle = (id: string, checked: boolean) =>
    onChange(offered.map((g) => g.id).filter((g) => (g === id ? checked : selected.includes(g))));
  return (
    <div className="admin-checklist">
      {offered.map((group) => (
        <Form.Check
          key={group.id}
          id={`${idPrefix}-${group.id}`}
          disabled={disabled}
          checked={selected.includes(group.id)}
          onChange={(e) => toggle(group.id, e.target.checked)}
          label={
            <>
              <span className="admin-user-group-name">{group.name}</span>
              {group.description && <span className="admin-user-group-description">{group.description}</span>}
            </>
          }
        />
      ))}
    </div>
  );
}

/** The name of a user group - with its description as tooltip. The id is shown if the group is unknown. */
export function UserGroupName({ id, userGroups }: Readonly<{ id: string; userGroups: UserGroup[] | undefined }>) {
  const group = userGroups?.find((g) => g.id === id);
  return group ? (
    <span className="admin-space-setting" title={group.description ?? undefined}>
      {group.name}
    </span>
  ) : (
    <span className="admin-space-setting admin-identifier" title="Unknown user group">
      {id}
    </span>
  );
}

/** The names of the user groups - inline. */
export function UserGroupNames({ ids, userGroups }: Readonly<{ ids: string[]; userGroups: UserGroup[] | undefined }>) {
  return (
    <span className="admin-user-group-names">
      {ids.map((id) => (
        <UserGroupName key={id} id={id} userGroups={userGroups} />
      ))}
    </span>
  );
}
