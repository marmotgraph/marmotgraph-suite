# Admin

Each section of the admin module is an entry of the "Admin" section of the navigation - you only see the sections you
have the global permissions for. The [spaces](spaces.md) are part of the section too.

## Permissions

The overview of all claims mapped to the roles of the core - the global ones and those of every space. Claims can be
added to any space (also to one which doesn't exist yet) and removed one by one. Requires the permission to create or
to delete permissions.

## Tenants

Define the tenants of the core together with their branding - colors, font and custom stylesheet - and the spaces they
cover. The `default` tenant can be customized like any other: whatever another tenant doesn't define is taken from it.
Tenants can be deleted (after a confirmation) together with their theme and space restriction - except for `default`.
Users who worked within a deleted tenant are switched to another one listed to them. Requires the permission to manage
tenants.

- **Login** - what the login page of the tenant offers: the login with username and password and either all identity
  providers of the realm or only the listed ones (by their alias in Keycloak, in the order given, optionally with an
  SVG icon). This only changes what the page shows - Keycloak still accepts every login of the realm. A tenant without a
  login configuration of its own uses the one of `default`.
- **Visibility** - who gets the tenant listed: everybody, every authenticated user or the users matching a claim
  pattern (like the claims of the tools). Only the users it is listed to can read data within the tenant; the theme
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
  listed either to every authenticated user or to the users matching a claim pattern - e.g.
  `{"groups": ["^/curators$"]}`, whose leaves are regular expressions matched against the user information of the
  identity provider.

Users only see the categories with at least one tool listed to them. Administrators see all tools. Requires the
permission to define tools.

## Import/export

Export the settings of the admin sections into a single JSON file - and import such a file again, e.g. to restore the
tools and permissions after the database has been wiped or to transfer them to another deployment. The file contains:

- **Spaces** - the settings of every space you manage which has a specification (auto release, client space, defer
  cache). The types assigned to a space are not part of the export.
- **Permissions** - the claims of every role, global and per space.
- **Tenants** - every tenant including the default one, with its definition (including the login configuration and
  the visibility), theme (font, colors, custom stylesheet),
  images (logos, backgrounds and favicon) and space restriction. Tenants are imported after the spaces, so they can be
  restricted to spaces of the same file.
- **Tools** - the categories with their icons and the tools with their claims. Tools refer to their category by name.

You can choose which sections to export and, after selecting a file, which of the sections it contains to import. Only
the sections you have the permissions for are offered. An import never removes anything: spaces, tenants, categories
and tools with the same name are updated, everything else is created, and claims are added to the ones a role already
has. The outcome is reported for each setting - a setting which can't be imported doesn't stop the import of the
others.

The file holds no identifiers of the core, so it can be imported into an empty database. It does contain the claims of
your permissions - keep it as confidential as the setup itself.
