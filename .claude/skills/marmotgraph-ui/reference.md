# Editor visual reference

Source of truth: the CSS below. Use these values when the stylesheet does not already provide a class. Reuse the class when it does.

## Where styles live

| Surface | Stylesheet | Reach for |
| --- | --- | --- |
| Page shell | `ui/src/App.css`, `ui/src/views/Layout.css` | `layout-container`, `layout-content`, `layout-main`. Colors come from the theme variables (`--mg-*`) |
| Sidebar | `ui/src/components/SidebarMG.css` | `SidebarMG`, `sidebar-nav-link` |
| Page actions | `ui/src/components/composites/AppSubNav.tsx` | subnav `ctas`, `variant: "dark"`, `size: "sm"` |
| Page actions from a view | `ui/src/contexts/SubNavActionsContext.tsx` | `useSubNavActions` when the action depends on view state or permissions |
| Instance list | `ui/src/modules/editor/EditorHome.css` | `editor-home`, `instance-card`, `instance-row-fields`. Colors come from the theme variables (`--mg-*`) |
| Table | `ui/src/modules/query-builder/SharedQueries.css` | `shared-queries-table` |
| Search | `ui/src/components/SearchBar.tsx` | `SearchBar` |
| Filters | `InstanceFilterPanel`, `FilterPill`, `FilterPillsOverflow.css` | existing filter components |
| Detail | `ui/src/modules/editor/InstanceDetail.css` | `instance-focus-panel`, `view-label`, `view-value`, `tag-badge`. Colors come from the theme variables (`--mg-*`) |
| Links | `ui/src/components/InstanceLinksPanel.css` | `instance-links-panel`, `type-group`, `link-item` |
| Connectors | `InstanceDetail.css` (`.instance-link-edge`) | existing connector layer |
| Breadcrumbs | `ui/src/components/Breadcrumbs/Breadcrumbs.css` | `breadcrumbs` |
| Release | `ui/src/components/InstanceRelease.css` | `release-status` |
| List and detail status pills | `ui/src/components/InstanceStatusTags.css` (`InstanceStatusTags.tsx`) | `instance-card-status`, `instance-status` |
| Validation | `ui/src/components/InstanceValidation.css` (`InstanceValidation.tsx`) | `ValidationStatus`, `InstanceValidationSection`, `instance-field-validation-*` |
| Header sections | `ui/src/components/InstanceHeaderSection.css` (`InstanceHeaderSection.tsx`) | `instance-header-sections`, `instance-header-section` |
| Comments | `ui/src/components/InstanceComments.css` (`InstanceComments.tsx`) | `instance-comments`, `comment-thread`, `comment-item` (on a field in the popup `field-comments-popover`) |
| Contributed values | `ui/src/components/InstanceAlternatives.css` (`InstanceAlternatives.tsx`) | `instance-field-panel` (`InstanceDetail.css`), `instance-alternative` |
| Query builder | `ui/src/modules/query-builder/QueryBuilder.css` | query tree and run panel. Colors come from the theme variables (`--mg-*`) |
| Visualizer | `ui/src/modules/visualizer/Visualizer.css` | graph chrome. The canvas reads the same tokens with `getComputedStyle`. Type colors stay data |
| Modeler | `ui/src/modules/modeler/Modeler.css` | type list and type graph. Colors come from the theme variables (`--mg-*`) |
| Statistics | `ui/src/modules/statistics/Statistics.css` | `statistics-card`, `statistics-table`, `statistics-compliance-bar`, `statistics-compliance-group--*`. Colors come from the theme variables (`--mg-*`) |
| Admin | `ui/src/modules/admin/Admin.css` | admin and spaces. Colors come from the theme variables (`--mg-*`) |
| Unsaved | `ui/src/components/UnsavedInstancesPanel.css` | `unsaved-instances-panel` |
| Footer | `ui/src/views/PoweredBy.tsx` | leave the credit line as it is |

The `--mg-*` variables are not defined in the UI. Core generates them into the stylesheet of the tenant, and the suite serves it (`/api/tenants/{name}/theme/css`, cached on disk). Their default values are in `src/main/resources/defaultTheme/variables.css` of core; a tenant overrides them in admin > tenants > theme variables. These tables are the default look. A screen that still uses a literal keeps that literal until its own pass. Do not retint it by editing a token.

## Color

| Role | Value | Where it shows |
| --- | --- | --- |
| Page background | `--mg-page` (`#eee`) | `layout-content`, `layout-main` |
| Surfaces | `--mg-surface` (`#fff`) | `#root`, sidebar, top bar, footer, cards, list card |
| Header band | `--mg-surface-subtle` | table header row |
| Primary text | `#212529` | instance name, field values |
| Body text | `#495057` | table cells, link names, form labels, page text. `--mg-text-body` |
| Meta text | `#6c757d` | ids, space, kickers, breadcrumb current |
| Quiet meta | `#868e96` | link meta, field-group labels, counts. `--mg-text-faint` |
| Hairline | `#dee2e6` | card border, table rule, input border |
| Soft fill | `#f1f3f5` / `#f8f9fa` | icon hover, tag fill, neutral status |
| Nested border | `#e4e7eb` | link cards, type groups |
| Link | `#2563EB`, hover `#1D4ED8` | breadcrumbs, text links |
| Selection | hover `#e8e9f3`, selected `#eef0fb`, bar `#5b5fc7` | instance rows and cards |
| Field focus | `#6c8ebf`, ring `rgba(108, 142, 191, 0.25)` | inputs, highlighted link cards |
| Input background | `#fff` | Bootstrap default (`--bs-body-bg`, don't override it). Gray is for disabled inputs only |
| Checked checkbox | `--mg-accent` | `.form-check-input:checked` in `App.css` |
| Type fallback | `#6c757d` | missing `typeColor` |
| Released | text `#1e7a42`, fill `#e8f6ee`, bar `#2f9e5c` | status pill, validation |
| Changed / unsaved | text `#9a5b00`, fill `#fff4e5`, border `#ffe08a` | banner, badge, pill. `--mg-warning-fg`, `--mg-warning-bg` |
| Incomplete | text `#a3410a`, fill `#fff4e5`, bar `#f0a33a` | validation under 100%. `#a3410a` clears 4.5:1 on the fill and on white |
| Contribution | text `#1D4ED8`, fill `#e7f3ff` | "my contribution" pill. `#1D4ED8` clears 4.5:1 on the fill |
| Bulk selection | fill `--mg-accent-tint`, border accent at 25% | `bulk-actions-bar` |
| Sidebar hover / active | `--mg-nav-hover` | `sidebar-nav-link` |
| Nav icon | `#6c757d` | sidebar. Same gray as meta text |

Type color always comes from the instance or type (`typeColor`). The dot, the focus-card top border, the link-card side border, and the active connector share that color.

## Type

Inter, set on `#root`. Weight 400 for body, 500 for table headers and form labels, 600 for names, kickers, and the page title.

| Role | Size | Notes |
| --- | --- | --- |
| List title | `h2`, 1.25rem | one per list view |
| Instance name | 1.5rem | detail title, letter-spacing `-0.005em` |
| Card name | 1.05rem | list cards |
| Preview name | 1.15rem | side preview |
| Table header | `--mg-text-xs`, weight 500, `--mg-text-faint` | sticky, nowrap, `--mg-surface-subtle` band |
| Table cell | `--mg-text-sm` | |
| Field value | 0.95rem | |
| Meta, space | 0.8–0.9rem | |
| Kicker | `--mg-text-xs` or `--mg-text-sm` | uppercase, tracking 0.4–0.5px |
| Id | `--mg-text-xs`, monospace | ellipsis, copy control |
| Status pill | `--mg-text-xs` | radius 999px, padding `2px 8px` |

Percents and other aligned numbers use `font-variant-numeric: tabular-nums`.

## Shape

| Element | Radius | Border | Shadow |
| --- | --- | --- | --- |
| Canvas (`layout-content`) | none, fills the window | none | none |
| Focus card | `--mg-radius-panel` | 1px `--mg-border`; 3px type edge | `--mg-shadow-sm` |
| List card, filter card, home cards, outage card | `--mg-radius-card` | 1px `--mg-border-subtle` (home `--mg-border`) | `--mg-shadow-sm` |
| Card in a card (link card, links panel, field panel, comment, nested instance, ...) | `--mg-radius-control` | 1px `--mg-border-subtle`; 3px type edge on the outer side of a link card | link card hover: accent tint, accent border, 2px focus ring |
| Inputs, buttons, banners, icon buttons, dropdowns | `--mg-radius-control` | 1px `--mg-border-strong` on inputs and outline buttons | 3px `--mg-focus-ring` on focus |
| Tags (`tag-badge`, `view-badge`), filter pills | `--mg-radius-pill` | 1px `--mg-border`, fill `--mg-surface-subtle` | none |
| Status pills, counts | `--mg-radius-pill` | none | none |
| Menus | `--mg-radius-control` (breadcrumb menu `--mg-radius-card`) | 1px `--mg-border` | `--mg-shadow-menu` |
| Dialogs | `--mg-radius-card` | Bootstrap | Bootstrap |

Spacing rhythm: 4, 6, 8, 10, 12, 16, 20, 24, 28. Detail columns gap 40px. The link column is 300px, 340px from 1400px, 380px from 1800px. The open record's column caps at 900px.

## Components

### Shell and sidebar

`Layout` wraps every module: `SidebarMG` plus `layout-content`. Expanded sidebar 280px, collapsed 70px, white with a hairline on its right; the logo is 70% wide, at most 170px. Nav items are `--mg-text-sm`, weight 500, `--mg-text-body`; active and hover share `--mg-nav-hover` and `--mg-text`. User avatar is a 32px soft gray circle (`--mg-nav-hover`, hairline, `--mg-text-muted`), weight 600. Documentation and the user sit at the bottom, above a 32px round collapse control.

### Buttons

The page action is a subnav CTA, `btn btn-dark btn-sm`, label in sentence case. A static action goes in the module's `*SubNav.tsx`; an action that opens a view's dialog or needs a permission is registered from the view with `useSubNavActions` and renders as the same dark button. `SearchBar` has the other dark button: magnifying glass plus the word "Search", and Enter submits. Dialog confirmation uses `variant="dark"`; a destructive confirm uses `variant="danger"` (`Delete Selected`, `Clear all` is `outline-danger`). Toolbar and row actions use `edit-icon-btn`. `SaveButton` in a form is `outline-dark`, so it stays below the page action.

### List

`editor-home` is a column that fills the space above the footer. The window itself does not scroll. The table scrolls inside the list panel, the filters scroll inside their panel, and the preview scrolls inside its own. Header cells stick (`instances-table thead th`) with a 1px `#dee2e6` shadow as the rule. Rows use `shared-queries-table`: pointer, transparent until hover, 4px left bar, cell padding `1.25rem 1rem`. Selected rows keep `#eef0fb` even without hover.

A row shows bookmark, then one identity cell: type (dot and name) above the instance name, id, and "Saved in" plus the space name in italic, then last visited, status, and a Permissions column last. The identity header is "Instance" and sorts by name. Checkbox and favorite stay 40px. The date stays on one line with the time on the line below, and the permission icons stay in a row, and stack when the list column is under 900px so status is not pushed into them; the identity cell and status share the remaining width, with the identity cell taking most of it. Permissions are four icons in a fixed order — read (eye), write (pencil), review, release — and they are not buttons. An icon the user lacks stays in place, faded. Status is the release word plus a validation pill: icon, name, and percent (`name - percentage`). Clicking the row opens the side preview (`instance-preview`, 360px), which stays beside the list even when nothing is selected. Double-clicking the row opens the instance page. The empty preview says to select an instance. The preview shows the read view and the raw view, and Open instance leaves for the instance page.

The search (`.editor-home-search`, and `.viz-search` in the visualizer) is `calc(100% - 360px - 20px)` on the instance list, the query list, and the visualizer, and full width below 768px. The result count (`.instances-result-count`) is the first line of the list panel, above the table. The filter, list, and preview panels share one top edge. The list stays that table beside the preview. It becomes cards (`instance-card`) only when the list column is under 560px: sort moves to `instance-card-toolbar`, and status, space, permissions, and last modified stay on the card. While the list is cards, the filters move into the dialog. Below 768px those facts collapse behind Details, and the preview stacks under the list. Clicking a card opens the side preview.

### Detail

`instance-focus-panel` holds the open instance. Header rows: type kicker on the left and the mode icons on the right; then two columns. The title column (at least 66%) holds the instance name, the id with copy, and the space. The status column holds the link-status icon, then the same release and contribution pills as the list (`InstanceStatusTags`). Below them, what is no property of the instance sits in a gray nested strip (`instance-header-sections`, `InstanceHeaderSection`), one collapsed row per section: "Validation" and "Identifiers". In edit mode, an added identifier has an x to take it back; a stored one has a trash icon that turns the row into an inline confirmation ("Remove permanently?", Cancel, danger Remove), since the removal applies right away. The validation row keeps the error count on its kicker and the schema pills on the right. Expanded, it shows one nested card per failed schema (schema name, compliance bar, then one row per message). Then a divider (`#dee2e6`), then the fields. In edit mode, Delete instance sits on the left and Cancel then Save sit on the right. With nothing to change, both are gray. Delete opens a confirmation: the name, the type with its color, and the id, plus a warning when the instance is released or has links. The confirm is danger. Field labels use `view-label` in view and edit mode. View mode shows the value with `view-value` (underlined by `#f1f3f5`). Linked values are `view-badge` / `tag-badge` with a type dot. Plain values (dates, notes) stay text. Fields with multiple texts are tags without a dot, followed in edit mode by an input for new values (`MultipleTextField`). "Unsupported fields (n)" is a disclosure under a `#e9ecef` rule. "Comments on this instance" closes the card under a `#dee2e6` rule (`instance-footer-sections`, `InstanceHeaderSection`), expanded by default, in every mode, hidden without the permission to comment.

The mode switch is the icon row on the type line: read (eye), edit (pencil), raw (code), release. The current mode uses `edit-icon-btn--active`.

### Links and connectors

Outgoing links are grouped by type beside the field they come from (`instance-links-panel--aligned`). The panel title is a kicker, "Outgoing links (n)", with a collapse chevron. Each `type-group` has a tinted header (`#f8f9fb`), the type dot and name, and a count. Rows inside the group are flat, separated by `#f1f3f5`. A type group lists five links. With up to ten, "Show x more" unfolds the rest in place and "Show less" folds it again. With more than ten, there is no unfolding: "Show all n" opens them in a dialog (`LinksModal`), which loads further incoming links as it scrolls. The same rule holds for outgoing and incoming links (`InstanceLinksPanel`, `IncomingLinksPanel`; the limits are `LINKS_PAGE` and `LINKS_INLINE_MAX`).

Connectors: default stroke `#b7c0cc` at 1.5px; active stroke `var(--edge-color, #4f78ad)` at 2.25px; dimmed opacity 0.35; unresolved dash `4 4`. Ports are white with a 2px `#7f93ad` stroke. Handles are 9px circles, 2px accent border, white ring. The connector layer does not take clicks (`pointer-events: none`).

A highlighted link card uses fill `#f3f7fc` and a `#6c8ebf` ring. Unresolved cards are dashed and italic.

### Unsaved rail

The opener is an outline Unsaved button in the subnav, immediately before Create new instance. It opens the rail; the x on the rail closes it. There is no tab on the right edge. While open the rail is fixed to the right edge, its top level with the search bar, `z-index: 1040`, gray shell `#f1f3f5`, left corners radius 8px, 400px wide. The list and the action row inset 16px on the left. The count is a `#495057` pill with white text. Drafts are kept in `sessionStorage` for the browser tab, including across a refresh, and the rail is also on the instance list. Each draft has the link status icon (outgoing, incoming, both, or none), a save icon, and an X that cancels that draft’s unsaved changes. With more than one draft, Select all sits above the list, and a selection pins Save and Cancel underneath. Save and Cancel each ask for confirmation. Saving from the instance form uses the same dialog. When the instance links to other unsaved drafts, the dialog lists those linked drafts, warns that they are not part of the save, and can include them. Included linked drafts are saved first. The dialog is 800px wide, 960px from 1200px, 1100px from 1400px, and 1280px from 1800px. From 1200px the dialog is 80% of the window height and the instance list uses the space under the summary, so the included instances stay in view. It scrolls only when they cannot fit. It states how many instances and changes are included, and lists each instance on a card with its id and the previous and next value. Amber warnings (`#856404` on `#fff8e6`, border `#ffe08a`, `faTriangleExclamation`) mark a save that cannot proceed, a value that will be cleared, an instance that will be created, changes that will be dropped, a new draft that has never been stored, raw JSON that will replace the document, and a linked draft left out of the save. A cleared value is shown in the same amber. When more than one instance is listed, each can be left out before confirming. Cancel drops the edits. The instances are not deleted. New fixed UI must leave this rail reachable. Breadcrumb menus stack above it (`z-index: 1600`).

## States

| State | Treatment |
| --- | --- |
| Hover row | `#e8e9f3`, left bar `#5b5fc7` |
| Selected row | `#eef0fb`, same bar, including when hover is unavailable |
| Focus | 2px solid ring, 2px offset, in the color for that surface |
| Disabled | existing Bootstrap disabled treatment; no extra opacity hack |
| Empty | `.links-empty-state`: centered, 0.875rem, padding `24px 12px` |
| Loading | keep the same slots; do not swap the page for a blank spinner |
| Error on a field | Bootstrap invalid border and ring, as in `.json-field.form-control.is-invalid` |
| Validation error on a field | `#a3410a` warning icon in the label, the message in `#9a5b00` below the field with the schema in `#868e96` (`FieldValidationIndicator`, `FieldValidationErrors`) |
| Copy | existing tooltip: `#212529` background, white text, 4px radius |

## Motion and breakpoints

Transitions stay at or under 0.2s. Wrap new animation in `@media (prefers-reduced-motion: reduce)` and turn it off, as the links panel does.

`768px` is the phone breakpoint. At that width filters move into one dialog, and the sidebar starts as the icon rail. Above that, the list stays a table beside the 360px preview until the list column itself is under 560px, and the filters move into the dialog together with the cards.
