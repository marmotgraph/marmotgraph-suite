# Admin

Each section of the admin module is an entry of the "Admin" section of the navigation - you only see the sections you
have the global permissions for. The [spaces](spaces.md) are part of the section too.

## Configuration repository

The core can keep its configuration - user groups, space specifications, permissions, tenants and tools - in a git
repository. The Suite follows the mode the core runs in:

- **Database** - the configuration is managed here only.
- **Pull** - the configuration is applied from the repository and the core refuses changes through the API. The admin
  sections and the space settings show a notice with the branch and stay read-only: the configuration can still be
  inspected (and exported), but changes are made in the repository. Assigning types to spaces isn't affected.
- **Bidirectional** - the configuration is applied from the repository and can be changed here as well. The admin
  sections and the space settings show a notice with the branch, so this mode is told apart from the database one. The changes
  are stored by the core right away, but they only reach the repository when they are synced: as long as the
  configuration has changes which aren't synced to the repository yet (no matter who made them), the notice on the
  configuration screens tells since when - new commits of the repository aren't applied until the changes are synced.
  **Show changes** lists the files of the repository a sync would change, each with the changed lines. **Sync to
  repository** commits them (with you as the author and an optional commit message) and pushes them to the followed
  branch. **Revert** discards them instead and applies the latest state of the repository again - also the changes
  of other administrators; it needs the global permission to synchronize the configuration (`SYNC_CONFIGURATION`).
  The changes are only shown with the global permission to sync the configuration (`PUSH_CONFIGURATION`). If git
  can't merge the changes with the branch, the conflict is reported and nothing is synced.

The core checks the repository for new commits periodically. In the pull and the bidirectional mode, **Sync now** in
the notice applies a new commit right away (e.g. right after committing to the repository) and tells which commit the
configuration is at - or why it couldn't be applied. In the bidirectional mode, it applies the latest state of the
repository also if it has been applied already. It is only shown with the global permission to synchronize the
configuration (`SYNC_CONFIGURATION`). While there are changes which aren't synced to the repository yet, it is replaced
by **Revert**, which discards them after a confirmation.

## User groups

A user group decides who is part of it by the user information of the identity provider: either every authenticated
user or the users matching a claim pattern - e.g. `{"groups": ["^/curators$"]}`, whose leaves are regular expressions.
Roles, tools and tenants are assigned to user groups instead of claim patterns of their own, so a pattern is defined
once and reused. Changing the claims of a group applies right away to everything it is assigned to. A group can only be
deleted once it isn't assigned to a role, a tool or a tenant anymore. Group names are unique, ignoring the case.
Requires the permission to define user groups.

## Permissions

The overview of the roles of the core and the user groups they are assigned to - the global ones and those of every
space. A role can be assigned to user groups in any space (also in one which doesn't exist yet), and each user group can
be removed from a role on its own. Requires the permission to create or to delete permissions.

## Tenants

Define the tenants of the core together with their branding - theme variables, font and custom stylesheet - and the
spaces they cover. The `default` tenant can be customized like any other: whatever another tenant doesn't define is taken from it.
Tenants can be deleted (after a confirmation) together with their theme and space restriction - except for `default`.
Users who worked within a deleted tenant are switched to another one listed to them. Requires the permission to manage
tenants.

- **Theme variables** - the colors and corner radii (`--mg-*` CSS variables) the suite and other clients of the core
  style themselves with, e.g. the accent, links, surfaces and text. Each is optional: an empty field inherits the value
  of the `default` tenant or the built-in one of the core, which the field shows as placeholder.
- **Login** - what the login page of the tenant offers: the login with username and password and either all identity
  providers of the realm or only the listed ones (by their alias in Keycloak, in the order given, optionally with an
  SVG icon). This only changes what the page shows - Keycloak still accepts every login of the realm. A tenant without a
  login configuration of its own uses the one of `default`.
- **Visibility** - who gets the tenant listed: everybody or the users of the selected [user groups](#user-groups). Only the users it is listed to can read data within the tenant; the theme
  stays public. The visibility of `default` isn't inherited.
- **Spaces** - a tenant covers all spaces unless it is restricted to some of them (the spaces have to exist). Private
  spaces can't be assigned: the private space of each user ("myspace") is part of every tenant. `default` always covers
  all spaces.

A single Suite serves all tenants. Users who get more than one tenant listed (by its visibility - or all of them with
the permission to manage tenants) can switch between them in the sidebar, where tenants are called **portals**, shown
with their title and logo (and their name, except for `default`). The Suite is loaded again within the selected tenant, in its branding, and remembers the
choice in the browser. The core then only returns what is in the spaces of the tenant (and in the private space of the
user) - for instances, queries, spaces, types and statistics. Without a selection, the Suite works within `default`,
which doesn't restrict anything. If the selected tenant (or `default`, without a selection) isn't listed to the user,
the Suite switches to the first tenant that is. A user without any tenant listed isn't set up to see anything: instead
of the Suite, a page explains that no portal is assigned to them yet. The administration always works across tenants, so it shows and manages all spaces.

The Suite logs in without tenant, so the login pages show the branding of `default`. Clients deployed for a single
tenant (e.g. a search) can still pass theirs to the login.

## Tools

Register the tools built on top of the knowledge graph - e.g. a search or a dashboard which runs on its own. Tools are
grouped in categories, and each category gets an entry with its icon in the "Tools built on KG" section of the
navigation. The entry opens an overview of the tools of the category, from where each tool opens in a new tab.

- A **category** has a name and an optional icon: a self-contained SVG (no scripts, event handlers or links to anything
  outside the icon). A category can only be deleted once it has no tools anymore.
- A **tool** has a name, an optional description, its category and the URL it runs at (`http` or `https`). It is
  listed to the users of the selected [user groups](#user-groups) (at least one) - in all tenants or only in the
  selected ones. A tool is listed if both match: a user group of the user and the tenant the user works in.

Users only see the categories with at least one tool listed to them. Administrators see all tools. Requires the
permission to define tools.

## Import/export

Export the settings of the admin sections and the model of the [modeler](modeler.md) into a single JSON file - and
import such a file again, e.g. to restore the tools, permissions and types after the database has been wiped or to
transfer them to another deployment. The file contains:

- **User groups** - every user group with its claims.
- **Spaces** - the settings of every space you manage which has a specification (auto release, client space, defer
  cache). The types assigned to a space are not part of the export.
- **Permissions** - the user groups of every role, global and per space.
- **Tenants** - every tenant including the default one, with its definition (including the login configuration and
  the visibility), theme (font, the theme variables the tenant overrides, custom stylesheet),
  images (logos and favicon) and space restriction. Tenants are imported after the spaces, so they can be
  restricted to spaces of the same file.
- **Tools** - the categories with their icons and the tools with their user groups and tenants. Tools refer to their
  category by name.
- **Types** - every type with a specification (name, description, color, label property, searchable properties,
  embedded only) or with properties specified for it, together with these property specifications, and the global
  specifications of the properties of the types. Types and properties are identified by their full name. The positions
  of the types in the graph are kept in the browser and are not part of the export.
- **Validation schemas** - the JSON-Schema documents attached to the types, by type and name. They are imported after
  the types.

Roles, tenants and tools refer to the user groups by name. The user groups are imported first, so the ones they refer to
have to exist already or be part of the same file. Files exported before the user groups were introduced can't be
imported anymore.

You can choose which sections to export and, after selecting a file, which of the sections it contains to import. Only
the sections you have the permissions for are offered (the types require the right to define types and properties, the
validation schemas the right to define validation schemas). If the configuration is read-only (applied from a git repository in the pull mode), only the
types and validation schemas can be imported - they aren't part of the repository. An import never removes anything: spaces, tenants, categories
and tools with the same name and types, properties and validation schemas with the same full name are updated (user
groups ignoring the case), everything else is created, and user groups
are added to the ones a role already has. The outcome is reported for each setting - a setting which can't be imported doesn't stop the import of the
others.

The file holds no identifiers of the core, so it can be imported into an empty database. It does contain the claims of
your user groups - keep it as confidential as the setup itself.
