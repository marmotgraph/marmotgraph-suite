import React, { useCallback, useEffect, useState } from "react";
import { Alert, Button, Col, Form, Modal, Row, Spinner, Tab, Tabs } from "react-bootstrap";
import { ArrowDown, ArrowUp, Plus, Trash2, Upload } from "lucide-react";
import { useAuth } from "../../contexts/AuthContext";
import { useSubNavActions } from "../../contexts/SubNavActionsContext";
import { useConfigurationMode } from "../../contexts/ConfigurationModeContext";
import { ConfigurationLock } from "../../components/ConfigurationNotices";
import SaveButton from "../../components/SaveButton";
import { DisabledHint } from "../../components/DisabledHint";
import { iconSource } from "../../services/tools";
import { useUserGroups } from "../../hooks/useUserGroups";
import { UserGroupChecklist } from "./UserGroupPicker";
import {
  COLOR_GROUP,
  defineTenant,
  deleteTenant,
  definitionOf,
  fetchTenant,
  fetchTenantNames,
  Font,
  IdentityProvider,
  imageUrl,
  Login,
  MAX_ICON_LENGTH,
  MODE_SPECIFIC_IMAGES,
  setCustomCss,
  setFont,
  setSpaceRestriction,
  fetchSpaceRestriction,
  SpaceRestriction,
  Tenant,
  TENANT_NAME_PATTERN,
  TenantDefinition,
  TenantImage,
  ThemeVariables,
  setThemeVariables,
  uploadImage,
} from "../../services/tenants";

const VARIABLE_GROUP_LABELS: Record<string, string> = {
  colors: "Colors",
  sizes: "Sizes",
};

/** What the theme variables are used for (as documented by the core) - variables the core adds later show their name only. */
const VARIABLE_DESCRIPTIONS: Record<string, string> = {
  accent: "Selections, highlights and the active navigation",
  accentTint: "Backgrounds of selected elements",
  link: "Links",
  linkHover: "Links while hovered",
  focus: "The edge of a focused control",
  focusRing: "The ring around a focused control",
  action: "Primary (dark) action buttons",
  page: "The background of the page",
  surface: "Cards, panels and dialogs",
  surfaceSubtle: "Subtle backgrounds within a surface",
  hover: "Rows of lists while hovered",
  navHover: "Entries of the navigation while hovered",
  neutralHover: "Neutral elements while hovered",
  icon: "Icons",
  border: "Borders",
  borderStrong: "The edge of controls",
  borderSubtle: "Borders of nested elements",
  text: "Titles and emphasized text",
  textBody: "Body text",
  textMuted: "Secondary text",
  textFaint: "Hints and placeholders",
  radiusControl: "The corner radius of controls",
  radiusCard: "The corner radius of cards",
  radiusPanel: "The corner radius of panels",
  radiusCanvas: "The corner radius of canvases",
};

const IMAGE_LABELS: Record<TenantImage, string> = {
  logo: "Logo",
  background: "Background image",
  favicon: "Favicon",
};

/** Lists the tenants of the core and allows to create new ones and to customize their definition and theme. */
export default function TenantsAdmin() {
  const { getAccessToken } = useAuth();
  const [names, setNames] = useState<string[]>();
  const [selected, setSelected] = useState<string>();
  const [tenant, setTenant] = useState<Tenant>();
  const [error, setError] = useState<string>();
  const [creating, setCreating] = useState(false);

  const loadNames = useCallback(() => {
    getAccessToken()
      .then(fetchTenantNames)
      .then((n) => {
        setNames(n);
        setSelected((current) => current ?? n[0]);
      })
      .catch((e: Error) => setError(e.message));
  }, [getAccessToken]);

  useEffect(loadNames, [loadNames]);

  const loadTenant = useCallback(
    (name: string) => {
      setTenant(undefined);
      getAccessToken()
        .then((token) => fetchTenant(token, name))
        .then(setTenant)
        .catch((e: Error) => setError(e.message));
    },
    [getAccessToken],
  );

  useEffect(() => {
    if (selected) {
      loadTenant(selected);
    }
  }, [selected, loadTenant]);

  /** Runs a modification of the selected tenant and reloads it afterwards (to show what the core actually stored). */
  const modify = async (action: (token: string, name: string) => Promise<void>) => {
    if (!tenant) {
      return false;
    }
    setError(undefined);
    try {
      await action(await getAccessToken(), tenant.name);
      loadTenant(tenant.name);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  const created = (name: string) => {
    setCreating(false);
    setNames((current) => (current?.includes(name) ? current : [...(current ?? []), name].sort((a, b) => a.localeCompare(b))));
    setSelected(name);
    if (selected === name) {
      loadTenant(name);
    }
  };

  const remove = async (name: string) => {
    if (
      !window.confirm(
        `Delete the tenant "${name}"? Its definition, theme and space restriction are removed - users who work within it are switched to another portal.`,
      )
    ) {
      return;
    }
    setError(undefined);
    try {
      await deleteTenant(await getAccessToken(), name);
      const remaining = (names ?? []).filter((n) => n !== name);
      setNames(remaining);
      setTenant(undefined);
      setSelected(remaining[0]);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const { readOnly } = useConfigurationMode();
  useSubNavActions(readOnly ? [] : [{ label: "Create new tenant", icon: <Plus size={16} />, onClick: () => setCreating(true) }]);

  return (
    <div>
      {error && (
        <Alert variant="danger" dismissible onClose={() => setError(undefined)}>
          {error}
        </Alert>
      )}
      <Row>
        <Col md={3} className="mb-3">
          <div className="d-flex align-items-center mb-2">
            <span className="admin-kicker">Tenants</span>
            {names && <span className="admin-result-count ms-auto">{names.length}</span>}
          </div>
          {!names && !error && (
            <div className="admin-loading">
              <Spinner animation="border" size="sm" /> Loading tenants...
            </div>
          )}
          {names?.length === 0 && <p className="admin-empty">No tenants are defined yet.</p>}
          {!!names?.length && (
            <div className="admin-list">
              {names.map((name) => (
                <button
                  type="button"
                  key={name}
                  aria-current={name === selected ? "true" : undefined}
                  className={`admin-list-item${name === selected ? " admin-list-item--selected" : ""}`}
                  onClick={() => setSelected(name)}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
        </Col>
        <Col md={9}>
          {selected && !tenant && !error && (
            <div className="admin-loading">
              <Spinner animation="border" size="sm" /> Loading tenant...
            </div>
          )}
          {tenant && <TenantDetails key={tenant.name} tenant={tenant} modify={modify} onDelete={() => void remove(tenant.name)} />}
        </Col>
      </Row>
      <CreateTenantModal show={creating} existing={names ?? []} onHide={() => setCreating(false)} onCreated={created} />
    </div>
  );
}

type Modify = (action: (token: string, name: string) => Promise<void>) => Promise<boolean>;

function TenantDetails({ tenant, modify, onDelete }: Readonly<{ tenant: Tenant; modify: Modify; onDelete: () => void }>) {
  const { readOnly } = useConfigurationMode();
  return (
    <div className="instance-focus-panel admin-details">
      <div className="instance-header admin-details-header">
        <div className="admin-details-heading">
          <div className="instance-type-label">Tenant</div>
          <h2 className="instance-name">{tenant.title || tenant.name}</h2>
          <div className="admin-identifier">{tenant.name}</div>
        </div>
        <DisabledHint reason={tenant.defaultTenant ? `The "${tenant.name}" tenant can't be deleted - it is the fallback of all others` : undefined}>
          <Button
            variant="link"
            size="sm"
            className="admin-delete-btn d-inline-flex align-items-center"
            disabled={tenant.defaultTenant || readOnly}
            onClick={onDelete}
          >
            <Trash2 size={14} className="me-1" />
            Delete tenant
          </Button>
        </DisabledHint>
      </div>
      {tenant.defaultTenant && (
        <Alert variant="info" className="py-2">
          Whatever another tenant doesn't define is taken from the "{tenant.name}" tenant - and from the built-in values of the
          core if this tenant doesn't define it either.
        </Alert>
      )}
      <Tabs defaultActiveKey="general" className="mb-3">
        <Tab eventKey="general" title="General">
          <ConfigurationLock>
            <GeneralForm tenant={tenant} modify={modify} />
          </ConfigurationLock>
        </Tab>
        <Tab eventKey="font" title="Font">
          <ConfigurationLock>
            <FontForm font={tenant.theme.font} modify={modify} />
          </ConfigurationLock>
        </Tab>
        <Tab eventKey="variables" title="Theme variables">
          <ConfigurationLock>
            <ThemeVariablesForm
              variables={tenant.theme.variables}
              resolved={tenant.resolvedVariables}
              defaultTenant={tenant.defaultTenant}
              modify={modify}
            />
          </ConfigurationLock>
        </Tab>
        <Tab eventKey="images" title="Images">
          <ConfigurationLock>
            <ImagesForm name={tenant.name} modify={modify} />
          </ConfigurationLock>
        </Tab>
        <Tab eventKey="css" title="Custom CSS">
          <ConfigurationLock>
            <CustomCssForm css={tenant.theme.customCss} modify={modify} />
          </ConfigurationLock>
        </Tab>
        <Tab eventKey="login" title="Login">
          <ConfigurationLock>
            <LoginForm tenant={tenant} modify={modify} />
          </ConfigurationLock>
        </Tab>
        <Tab eventKey="visibility" title="Visibility">
          <ConfigurationLock>
            <VisibilityForm tenant={tenant} modify={modify} />
          </ConfigurationLock>
        </Tab>
        <Tab eventKey="spaces" title="Spaces">
          <ConfigurationLock>
            <SpacesForm tenant={tenant} modify={modify} />
          </ConfigurationLock>
        </Tab>
        <Tab eventKey="resultingCss" title="Resulting CSS">
          <pre className="admin-code admin-resulting-css">{tenant.css}</pre>
          <Form.Text muted>The stylesheet the core provides for the tenant - generated from its font, theme variables and custom CSS.</Form.Text>
        </Tab>
      </Tabs>
    </div>
  );
}

function DefinitionFields({
  definition,
  onChange,
}: Readonly<{
  definition: TenantDefinition;
  onChange: (definition: TenantDefinition) => void;
}>) {
  return (
    <>
      <Form.Group className="mb-3">
        <Form.Label>Title</Form.Label>
        <Form.Control
          size="sm"
          value={definition.title ?? ""}
          onChange={(e) => onChange({ ...definition, title: e.target.value })}
        />
      </Form.Group>
      <Form.Group className="mb-3">
        <Form.Label>Contact email</Form.Label>
        <Form.Control
          size="sm"
          type="email"
          value={definition.contactEmail ?? ""}
          onChange={(e) => onChange({ ...definition, contactEmail: e.target.value })}
        />
      </Form.Group>
      <Form.Group className="mb-3">
        <Form.Label>Copyright</Form.Label>
        <Form.Control
          size="sm"
          value={definition.copyright ?? ""}
          onChange={(e) => onChange({ ...definition, copyright: e.target.value })}
        />
      </Form.Group>
    </>
  );
}

function GeneralForm({ tenant, modify }: Readonly<{ tenant: Tenant; modify: Modify }>) {
  const [definition, setDefinition] = useState<TenantDefinition>({
    title: tenant.title,
    contactEmail: tenant.contactEmail,
    copyright: tenant.copyright,
  });
  return (
    <Form onSubmit={(e) => e.preventDefault()}>
      <DefinitionFields definition={definition} onChange={setDefinition} />
      {tenant.idNamespace && (
        <Form.Group className="mb-3">
          <Form.Label>Id namespace</Form.Label>
          <Form.Control size="sm" readOnly plaintext value={tenant.idNamespace} />
        </Form.Group>
      )}
      <SaveButton onSave={() => modify((token, name) => defineTenant(token, name, { ...definitionOf(tenant), ...definition }))} />
    </Form>
  );
}

/** Why the identity providers can't be saved - undefined if they can. */
function identityProvidersError(providers: IdentityProvider[]): string | undefined {
  const aliases = providers.map((p) => p.alias.trim());
  if (aliases.some((alias) => !alias)) {
    return "Every identity provider needs an alias.";
  }
  if (new Set(aliases).size !== aliases.length) {
    return "Every identity provider can only be listed once.";
  }
  return undefined;
}

/**
 * What the login page of the tenant offers: the username / password form and the identity providers of Keycloak (all
 * of the realm or the listed ones, in this order). Presentation only - Keycloak still accepts every login of the realm.
 */
function LoginForm({ tenant, modify }: Readonly<{ tenant: Tenant; modify: Modify }>) {
  const [localLogin, setLocalLogin] = useState(tenant.login?.localLogin !== false);
  const [providers, setProviders] = useState<IdentityProvider[] | undefined>(tenant.login?.identityProviders);
  const [iconError, setIconError] = useState<string>();
  const error = providers && identityProvidersError(providers);

  const update = (index: number, provider: IdentityProvider) =>
    setProviders((current) => current?.map((p, i) => (i === index ? provider : p)));
  const move = (index: number, offset: number) =>
    setProviders((current) => {
      const result = [...(current ?? [])];
      [result[index], result[index + offset]] = [result[index + offset], result[index]];
      return result;
    });
  const remove = (index: number) => setProviders((current) => current?.filter((_, i) => i !== index));

  const uploadIcon = async (index: number, provider: IdentityProvider, file: File | undefined) => {
    if (!file) {
      return;
    }
    const icon = await file.text();
    if (icon.length > MAX_ICON_LENGTH) {
      setIconError(`The icon of "${provider.alias || "the identity provider"}" is too large (at most ${MAX_ICON_LENGTH} characters).`);
      return;
    }
    setIconError(undefined);
    update(index, { ...provider, icon });
  };

  const login: Login = {
    localLogin,
    identityProviders: providers?.map((p) => ({ alias: p.alias.trim(), icon: p.icon || undefined })),
  };

  return (
    <Form onSubmit={(e) => e.preventDefault()}>
      <Form.Check
        type="switch"
        id="tenant-local-login"
        className="mb-3"
        label="Offer the login with username and password"
        checked={localLogin}
        onChange={(e) => setLocalLogin(e.target.checked)}
      />
      <fieldset className="mb-3">
        <legend className="admin-kicker">Identity providers</legend>
        <Form.Check
          type="radio"
          id="tenant-idps-all"
          name="tenant-idps"
          label="All identity providers of the realm"
          checked={!providers}
          onChange={() => setProviders(undefined)}
        />
        <Form.Check
          type="radio"
          id="tenant-idps-listed"
          name="tenant-idps"
          label="Only the following, in this order"
          checked={!!providers}
          onChange={() => setProviders([])}
        />
      </fieldset>
      {providers && (
        <div className="mb-3">
          {providers.length === 0 ? (
            <p className="admin-empty">No identity provider is offered.</p>
          ) : (
            <div className="admin-idp-list">
              {providers.map((provider, index) => {
                const label = provider.alias.trim() || `identity provider ${index + 1}`;
                const preview = iconSource(provider.icon);
                return (
                  // eslint-disable-next-line react/no-array-index-key -- the aliases are edited, the position is the identity
                  <div key={index} className="admin-idp-row">
                    <div className="admin-tool-icon-preview admin-idp-icon" role="img" aria-label={`Icon of ${label}`}>
                      {preview ? <img src={preview} alt="" /> : <span>Default</span>}
                    </div>
                    <Form.Control
                      size="sm"
                      className="admin-idp-alias"
                      aria-label={`Alias of ${label}`}
                      placeholder="Alias in Keycloak, e.g. github"
                      value={provider.alias}
                      isInvalid={!provider.alias.trim()}
                      onChange={(e) => update(index, { ...provider, alias: e.target.value })}
                    />
                    <div className="admin-idp-actions">
                      <Form.Label className="btn btn-sm btn-outline-secondary mb-0 d-inline-flex align-items-center" title="Upload an SVG icon">
                        <Upload size={14} className="me-1" />
                        Icon
                        <input
                          type="file"
                          accept=".svg,image/svg+xml"
                          hidden
                          aria-label={`Icon file of ${label}`}
                          onChange={(e) => {
                            void uploadIcon(index, provider, e.target.files?.[0]);
                            e.target.value = "";
                          }}
                        />
                      </Form.Label>
                      {provider.icon && (
                        <Button variant="link" size="sm" className="admin-delete-btn" onClick={() => update(index, { ...provider, icon: undefined })}>
                          Remove icon
                        </Button>
                      )}
                      <Button
                        variant="link"
                        className="edit-icon-btn admin-icon-btn"
                        aria-label={`Move ${label} up`}
                        disabled={index === 0}
                        onClick={() => move(index, -1)}
                      >
                        <ArrowUp size={14} />
                      </Button>
                      <Button
                        variant="link"
                        className="edit-icon-btn admin-icon-btn"
                        aria-label={`Move ${label} down`}
                        disabled={index === providers.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        <ArrowDown size={14} />
                      </Button>
                      <Button variant="link" className="edit-icon-btn admin-icon-btn" aria-label={`Remove ${label}`} onClick={() => remove(index)}>
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <Button
            variant="outline-secondary"
            size="sm"
            className="mt-2 d-inline-flex align-items-center"
            onClick={() => setProviders((current) => [...(current ?? []), { alias: "" }])}
          >
            <Plus size={14} className="me-1" />
            Add identity provider
          </Button>
        </div>
      )}
      {iconError && <p className="text-danger small">{iconError}</p>}
      {error && <p className="text-danger small">{error}</p>}
      <p className="admin-transfer-hint">
        This only changes what the login page shows: Keycloak still accepts the login with username and password and with every
        identity provider of the realm. Icons have to be self-contained SVGs (no scripts, event handlers or external references).
        {tenant.defaultTenant
          ? " Tenants without a login configuration of their own use this one."
          : " Without a configuration of its own, the tenant uses the one of the default tenant - which is shown here then."}
      </p>
      <SaveButton disabled={!!error} onSave={() => modify((token, name) => defineTenant(token, name, { ...definitionOf(tenant), login }))} />
    </Form>
  );
}

/**
 * Who gets the tenant listed (e.g. in a tenant switcher) - everybody or the users of the selected user groups. This
 * limits what is offered, it isn't access control.
 */
function VisibilityForm({ tenant, modify }: Readonly<{ tenant: Tenant; modify: Modify }>) {
  const { userGroups, error } = useUserGroups();
  const [visibility, setVisibility] = useState<string[] | undefined>(tenant.visibility?.length ? tenant.visibility : undefined);

  return (
    <Form onSubmit={(e) => e.preventDefault()}>
      {error && <Alert variant="danger">{error}</Alert>}
      <fieldset className="mb-3">
        <legend className="admin-kicker">Listed to</legend>
        <Form.Check
          type="radio"
          id="tenant-visibility-everybody"
          name="tenant-visibility"
          label="Everybody"
          checked={!visibility}
          onChange={() => setVisibility(undefined)}
        />
        <Form.Check
          type="radio"
          id="tenant-visibility-groups"
          name="tenant-visibility"
          label="The users of the selected user groups"
          checked={!!visibility}
          onChange={() => setVisibility(visibility ?? [])}
        />
      </fieldset>
      {visibility && (
        <fieldset className="mb-3">
          <legend className="admin-kicker">
            User groups <span className="admin-result-count">{`${visibility.length} selected`}</span>
          </legend>
          <UserGroupChecklist idPrefix="tenant-visibility-group" userGroups={userGroups} selected={visibility} onChange={setVisibility} />
          {visibility.length === 0 && <Form.Text muted>Select at least one user group.</Form.Text>}
        </fieldset>
      )}
      <p className="admin-transfer-hint">
        Decides who gets the tenant offered - users with the permission to manage tenants get all of them. It isn't access
        control: the theme of the tenant stays public, but only the users it is listed to can read data within the tenant.
        {tenant.defaultTenant && " It isn't inherited by the other tenants."}
      </p>
      <SaveButton
        disabled={!!visibility && visibility.length === 0}
        onSave={() => modify((token, name) => defineTenant(token, name, { ...definitionOf(tenant), visibility }))}
      />
    </Form>
  );
}

function FontForm({ font: initial, modify }: Readonly<{ font: Font; modify: Modify }>) {
  const [draft, setDraft] = useState<Font>(initial ?? {});
  return (
    <Form onSubmit={(e) => e.preventDefault()}>
      <Form.Group className="mb-3">
        <Form.Label>Font URL</Form.Label>
        <Form.Control
          size="sm"
          placeholder="https://fonts.googleapis.com/css?family=..."
          value={draft.url ?? ""}
          onChange={(e) => setDraft({ ...draft, url: e.target.value })}
        />
        <Form.Text muted>The stylesheet the font is imported from (optional).</Form.Text>
      </Form.Group>
      <Form.Group className="mb-3">
        <Form.Label>Font family</Form.Label>
        <Form.Control
          size="sm"
          placeholder="'Roboto', sans-serif"
          value={draft.fontFamily ?? ""}
          onChange={(e) => setDraft({ ...draft, fontFamily: e.target.value })}
        />
      </Form.Group>
      <SaveButton onSave={() => modify((token, name) => setFont(token, name, draft))} />
    </Form>
  );
}

/** The value for the native color picker (which only supports #rrggbb) - undefined if the color has another format. */
function pickerValue(color: string | null | undefined): string | undefined {
  const match = color?.trim().match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i);
  return match ? `#${match[1]}` : undefined;
}

/** The CSS variable of a theme variable (e.g. "--mg-accent-tint" for "accentTint"). */
function cssVariable(variable: string): string {
  return `--mg-${variable.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}

/** The variables with a value - without the blank ones and the groups without any (they are inherited). */
function overridden(variables: ThemeVariables): ThemeVariables {
  return Object.fromEntries(
    Object.entries(variables)
      .map(([group, values]) => [group, Object.fromEntries(Object.entries(values).filter(([, v]) => v?.trim()).map(([k, v]) => [k, v.trim()]))])
      .filter(([, values]) => Object.keys(values).length > 0),
  );
}

/** The groups and variables to offer - the ones the core resolves (all of them) and the ones the tenant overrides. */
function variableNames(own: ThemeVariables, resolved: ThemeVariables): [string, string[]][] {
  const groups = [...new Set([...Object.keys(resolved), ...Object.keys(own)])];
  return groups.map((group) => [group, [...new Set([...Object.keys(resolved[group] ?? {}), ...Object.keys(own[group] ?? {})])]]);
}

/**
 * The theme variables the tenant overrides. An empty field is inherited - its placeholder shows the value which applies
 * (from the default tenant or the built-in one of the core).
 */
function ThemeVariablesForm({
  variables: initial,
  resolved,
  defaultTenant,
  modify,
}: Readonly<{ variables?: ThemeVariables; resolved?: ThemeVariables; defaultTenant: boolean; modify: Modify }>) {
  const [draft, setDraft] = useState<ThemeVariables>(initial ?? {});
  const change = (group: string, variable: string, value: string) =>
    setDraft({ ...draft, [group]: { ...draft[group], [variable]: value } });

  return (
    <Form onSubmit={(e) => e.preventDefault()}>
      <p className="admin-transfer-hint">
        Overrides the --mg-* variables the suite (and other clients of the core) style themselves with. Leave a field empty
        to inherit its value {defaultTenant ? "built into the core" : "of the default tenant (or the one built into the core)"}.
      </p>
      {variableNames(draft, resolved ?? {}).map(([group, names]) => (
        <fieldset key={group} className="mb-3">
          <legend className="admin-kicker">{VARIABLE_GROUP_LABELS[group] ?? group}</legend>
          <Row>
            {names.map((variable) => {
              const value = draft[group]?.[variable] ?? "";
              const inherited = value.trim() ? undefined : resolved?.[group]?.[variable];
              const shown = value.trim() || inherited;
              const picker = pickerValue(shown);
              const id = `theme-variable-${group}-${variable}`;
              return (
                <Col key={variable} xs={12} sm={6} lg={4} className="mb-2">
                  <Form.Label htmlFor={id} className="small mb-0" title={VARIABLE_DESCRIPTIONS[variable]}>
                    {VARIABLE_DESCRIPTIONS[variable] ?? variable}
                  </Form.Label>
                  <div className="admin-theme-variable-name">{cssVariable(variable)}</div>
                  <div className="d-flex align-items-center gap-2">
                    {group === COLOR_GROUP && (
                      <Form.Control
                        type="color"
                        size="sm"
                        className="admin-color-picker"
                        aria-label={`Pick ${cssVariable(variable)}`}
                        disabled={!picker}
                        title={picker ? "Pick a color" : "Only available for colors in the format #rrggbb(aa)"}
                        value={picker ?? "#000000"}
                        // Keeps the alpha channel of the previous value (the picker doesn't support it)
                        onChange={(e) => change(group, variable, e.target.value + (shown?.trim().slice(7) ?? ""))}
                      />
                    )}
                    <Form.Control
                      id={id}
                      size="sm"
                      className="admin-code"
                      placeholder={inherited ?? "Inherited"}
                      value={value}
                      onChange={(e) => change(group, variable, e.target.value)}
                    />
                    {group === COLOR_GROUP && (
                      // An inset shadow instead of the background to keep the checkerboard visible behind transparent colors
                      <span className="admin-color-swatch" style={{ boxShadow: shown ? `inset 0 0 0 1rem ${shown}` : undefined }} />
                    )}
                  </div>
                </Col>
              );
            })}
          </Row>
        </fieldset>
      ))}
      <SaveButton onSave={() => modify((token, name) => setThemeVariables(token, name, overridden(draft)))} />
    </Form>
  );
}

function ImagesForm({ name, modify }: Readonly<{ name: string; modify: Modify }>) {
  const [version, setVersion] = useState(() => Date.now());
  const variants: { image: TenantImage; darkMode: boolean; label: string }[] = (
    ["logo", "background", "favicon"] as TenantImage[]
  ).flatMap((image) =>
    MODE_SPECIFIC_IMAGES.includes(image)
      ? [
          { image, darkMode: true, label: `${IMAGE_LABELS[image]} (dark mode)` },
          { image, darkMode: false, label: `${IMAGE_LABELS[image]} (bright mode)` },
        ]
      : [{ image, darkMode: true, label: IMAGE_LABELS[image] }],
  );

  const upload = async (image: TenantImage, darkMode: boolean, file: File | undefined) => {
    if (file && (await modify((token, tenant) => uploadImage(token, tenant, image, file, darkMode)))) {
      setVersion(Date.now());
    }
  };

  return (
    <Row>
      {variants.map(({ image, darkMode, label }) => (
        <Col key={`${image}-${darkMode}`} xs={12} sm={6} lg={4} className="mb-3">
          <div className="admin-kicker mb-1">{label}</div>
          <div className={`admin-image-preview ${darkMode ? "admin-image-preview-dark" : ""}`}>
            <img
              src={imageUrl(name, image, darkMode, version)}
              alt={label}
              onError={(e) => (e.currentTarget.style.visibility = "hidden")}
              onLoad={(e) => (e.currentTarget.style.visibility = "visible")}
            />
          </div>
          <Form.Label
            className="btn btn-sm btn-outline-secondary mt-2 d-inline-flex align-items-center"
          >
            <Upload size={14} className="me-1" />
            Upload
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                void upload(image, darkMode, e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </Form.Label>
        </Col>
      ))}
    </Row>
  );
}

function CustomCssForm({ css: initial, modify }: Readonly<{ css: string; modify: Modify }>) {
  const [css, setCss] = useState(initial ?? "");
  return (
    <Form onSubmit={(e) => e.preventDefault()}>
      <Form.Group className="mb-3">
        <Form.Control
          as="textarea"
          rows={12}
          className="admin-code"
          placeholder=".my-class { ... }"
          value={css}
          onChange={(e) => setCss(e.target.value)}
        />
        <Form.Text muted>Appended to the stylesheet generated from the font and theme variables of the tenant.</Form.Text>
      </Form.Group>
      <SaveButton onSave={() => modify((token, name) => setCustomCss(token, name, css))} />
    </Form>
  );
}

/**
 * Restricts the tenant to some spaces - or lets it cover all of them. The default tenant always covers all spaces.
 * Private spaces aren't offered - the private space of the user is part of every tenant. Spaces the tenant is restricted
 * to but which aren't listed for the user are offered as well (so they aren't lost on save).
 */
function SpacesForm({ tenant, modify }: Readonly<{ tenant: Tenant; modify: Modify }>) {
  const { getAccessToken } = useAuth();
  const [restriction, setRestriction] = useState<SpaceRestriction>();
  const [spaces, setSpaces] = useState<string[]>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (tenant.defaultTenant) {
      return;
    }
    getAccessToken()
      .then((token) => fetchSpaceRestriction(token, tenant.name))
      .then((r) => {
        setRestriction(r.spaces);
        setSpaces(r.assignableSpaces);
      })
      .catch((e: Error) => setError(e.message));
  }, [getAccessToken, tenant.name, tenant.defaultTenant]);

  if (tenant.defaultTenant) {
    return <p className="admin-transfer-hint">The "{tenant.name}" tenant always covers all spaces - it can not be restricted.</p>;
  }
  if (error) {
    return <Alert variant="danger">{error}</Alert>;
  }
  if (restriction === undefined || !spaces) {
    return (
      <div className="admin-loading">
        <Spinner animation="border" size="sm" /> Loading spaces...
      </div>
    );
  }

  const selectable = [...new Set([...spaces, ...(restriction ?? [])])].sort((a, b) => a.localeCompare(b));
  const toggle = (space: string, checked: boolean) =>
    setRestriction((current) => (checked ? [...(current ?? []), space] : (current ?? []).filter((s) => s !== space)));

  return (
    <Form onSubmit={(e) => e.preventDefault()}>
      <fieldset className="mb-3">
        <legend className="admin-kicker">Covered spaces</legend>
        <Form.Check
          type="radio"
          id="tenant-spaces-all"
          name="tenant-spaces"
          label="All spaces"
          checked={restriction === null}
          onChange={() => setRestriction(null)}
        />
        <Form.Check
          type="radio"
          id="tenant-spaces-restricted"
          name="tenant-spaces"
          label="Only the selected spaces"
          checked={restriction !== null}
          onChange={() => setRestriction([])}
        />
      </fieldset>
      {restriction !== null && (
        <fieldset className="mb-3">
          <legend className="admin-kicker">
            Spaces <span className="admin-result-count">{`${restriction.length} of ${selectable.length} selected`}</span>
          </legend>
          {selectable.length === 0 ? (
            <p className="admin-empty">No spaces exist yet.</p>
          ) : (
            <div className="admin-checklist">
              {selectable.map((space) => (
                <Form.Check
                  key={space}
                  id={`tenant-space-${space}`}
                  label={space}
                  checked={restriction.includes(space)}
                  onChange={(e) => toggle(space, e.target.checked)}
                />
              ))}
            </div>
          )}
          {restriction.length === 0 && (
            <Form.Text muted>Without a selected space, the tenant covers only the private space of each user.</Form.Text>
          )}
        </fieldset>
      )}
      <p className="admin-transfer-hint">
        The private space of each user (&quot;myspace&quot;) is always part of the tenant - it can&apos;t be assigned.
      </p>
      <SaveButton onSave={() => modify((token, name) => setSpaceRestriction(token, name, restriction))} />
    </Form>
  );
}

/** Why the name can not be given to a new tenant - undefined if it can (or if there is no name yet) */
function tenantNameError(name: string, existing: string[]): string | undefined {
  if (name && !TENANT_NAME_PATTERN.test(name)) {
    return 'Only letters, digits, "-" and "_" are allowed';
  }
  if (name && existing.includes(name)) {
    return "A tenant with this name already exists";
  }
  return undefined;
}

function CreateTenantModal({
  show,
  existing,
  onHide,
  onCreated,
}: Readonly<{
  show: boolean;
  existing: string[];
  onHide: () => void;
  onCreated: (name: string) => void;
}>) {
  const { getAccessToken } = useAuth();
  const [name, setName] = useState("");
  const [definition, setDefinition] = useState<TenantDefinition>({});
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (show) {
      setName("");
      setDefinition({});
      setError(undefined);
    }
  }, [show]);

  const trimmed = name.trim();
  const nameError = tenantNameError(trimmed, existing);

  const create = async () => {
    setSaving(true);
    setError(undefined);
    try {
      await defineTenant(await getAccessToken(), trimmed, definition);
      onCreated(trimmed);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal show={show} onHide={onHide} centered className="admin-modal">
      <Modal.Header closeButton>
        <Modal.Title>New tenant</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {error && <Alert variant="danger">{error}</Alert>}
        <Form onSubmit={(e) => e.preventDefault()}>
          <Form.Group className="mb-3">
            <Form.Label>
              Name <span className="text-danger">*</span>
            </Form.Label>
            <Form.Control
              size="sm"
              autoFocus
              value={name}
              isInvalid={!!nameError}
              onChange={(e) => setName(e.target.value)}
            />
            <Form.Control.Feedback type="invalid">{nameError}</Form.Control.Feedback>
          </Form.Group>
          <DefinitionFields definition={definition} onChange={setDefinition} />
          <Form.Text muted>The theme (font, theme variables, images) can be customized once the tenant is created.</Form.Text>
        </Form>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={onHide}>
          Cancel
        </Button>
        <Button variant="dark" disabled={saving || !trimmed || !!nameError} onClick={create}>
          {saving ? <Spinner animation="border" size="sm" /> : "Create"}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
