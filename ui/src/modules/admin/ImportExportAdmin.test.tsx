import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ImportExportAdmin, { importableSections, permittedSections } from "./ImportExportAdmin";
import { exportSettings, importSettings } from "../../services/settings";
import { useGlobalFunctionalities } from "../../hooks/useGlobalFunctionalities";

const auth = vi.hoisted(() => ({ getAccessToken: () => Promise.resolve("token") }));
const reload = vi.hoisted(() => vi.fn());
const configurationMode = vi.hoisted(() => ({ readOnly: false }));
const managedSpaces = vi.hoisted(() => ({ spaces: [{ identifier: "project" }] as { identifier: string }[] | undefined }));

vi.mock("../../contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../../contexts/ToolsContext", () => ({ useTools: () => ({ reload }) }));
vi.mock("../../contexts/ConfigurationModeContext", () => ({ useConfigurationMode: () => configurationMode }));
vi.mock("../../hooks/useGlobalFunctionalities", () => ({ useGlobalFunctionalities: vi.fn() }));
vi.mock("../../hooks/useManagedSpaces", async (original) => ({
  ...(await original<object>()),
  useManagedSpaces: () => ({ spaces: managedSpaces.spaces, reload: vi.fn() }),
}));
vi.mock("../../services/settings", async (original) => ({
  ...(await original<object>()),
  exportSettings: vi.fn(),
  importSettings: vi.fn(),
}));

const FILE = {
  format: "marmotgraph-suite-settings",
  version: 2,
  userGroups: [{ name: "Admins", claims: { email: "admin@example.org" } }],
  spaces: [{ identifier: "project" }],
  permissions: [{ role: "admin", userGroups: ["Admins"] }, { role: "owner", space: "project", userGroups: ["Admins"] }],
  tenants: [{ name: "mytenant" }],
  tools: { categories: [{ name: "Search" }], definitions: [] },
  types: {
    definitions: [{ identifier: "https://example.org/Device", specification: { name: "Device" } }],
    properties: [{ identifier: "https://schema.org/name", specification: { name: "Name" } }],
  },
  validationSchemas: [{ type: "https://example.org/Device", name: "strict", schema: {} }],
};

function chooseFile(content: string) {
  const file = new File([content], "settings.json", { type: "application/json" });
  // jsdom doesn't implement reading files as text
  Object.defineProperty(file, "text", { value: () => Promise.resolve(content) });
  fireEvent.change(screen.getByLabelText("Settings file"), { target: { files: [file] } });
}

beforeEach(() => {
  vi.clearAllMocks();
  managedSpaces.spaces = [{ identifier: "project" }];
  configurationMode.readOnly = false;
  vi.mocked(useGlobalFunctionalities).mockReturnValue(["CREATE_PERMISSION", "DEFINE_TOOLS"]);
});

describe("permittedSections", () => {
  it("provides the sections the user may manage", () => {
    expect(
      permittedSections(
        ["DEFINE_USER_GROUPS", "CREATE_PERMISSION", "TENANT_MANAGEMENT", "DEFINE_TOOLS", "DEFINE_TYPES_AND_PROPERTIES", "DEFINE_VALIDATION_SCHEMAS"],
        true,
      ),
    ).toEqual(["userGroups", "spaces", "permissions", "tenants", "tools", "types", "validationSchemas"]);
    expect(permittedSections(["DEFINE_VALIDATION_SCHEMAS"], false)).toEqual(["validationSchemas"]);
    expect(permittedSections(["DEFINE_TOOLS"], false)).toEqual(["tools"]);
    expect(permittedSections(undefined, false)).toEqual([]);
  });
});

describe("importableSections", () => {
  it("provides only the types and validation schemas if the configuration is read-only", () => {
    expect(importableSections(["tools", "types", "validationSchemas"], false)).toEqual(["tools", "types", "validationSchemas"]);
    expect(importableSections(["tools", "types", "validationSchemas"], true)).toEqual(["types", "validationSchemas"]);
    expect(importableSections(["tools"], true)).toEqual([]);
  });
});

describe("ImportExportAdmin", () => {
  it("waits for the permissions of the user", () => {
    vi.mocked(useGlobalFunctionalities).mockReturnValue(undefined);
    render(<ImportExportAdmin />);
    expect(screen.getByText(/Loading permissions/)).toBeInTheDocument();
  });

  it("exports the selected sections the user has the permissions for", async () => {
    vi.mocked(exportSettings).mockResolvedValue({ format: "marmotgraph-suite-settings", version: 2 });
    URL.createObjectURL = vi.fn(() => "blob:settings");
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    render(<ImportExportAdmin />);

    expect(screen.queryByLabelText("Tenants")).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByLabelText("Permissions")[0]);
    fireEvent.click(screen.getByRole("button", { name: "Export settings" }));

    await waitFor(() => expect(exportSettings).toHaveBeenCalledWith("token", ["spaces", "tools"]));
    await waitFor(() => expect(click).toHaveBeenCalled());
  });

  it("rejects files which are no settings export", async () => {
    render(<ImportExportAdmin />);
    chooseFile('{"foo": 1}');

    expect(await screen.findByText("The file is not a MarmotGraph settings export.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Import settings" })).not.toBeInTheDocument();
  });

  it("imports the sections of the file the user has the permissions for and reports the outcome", async () => {
    vi.mocked(importSettings).mockResolvedValue([
      { section: "permissions", item: "admin (global)" },
      { section: "tools", item: "Category Search", error: "Forbidden (403)" },
    ]);
    render(<ImportExportAdmin />);
    chooseFile(JSON.stringify(FILE));

    // The tenants and user groups are part of the file but the user may not manage them
    const tenants = await screen.findByLabelText(/Tenants/);
    expect(tenants).toBeDisabled();
    expect(tenants).not.toBeChecked();
    expect(screen.getByLabelText(/User groups/)).toBeDisabled();
    expect(screen.getByLabelText(/Permissions 2/)).toBeChecked();
    // The types are counted with the global specifications of their properties
    expect(screen.getByLabelText(/Types 2/)).toBeDisabled();
    expect(screen.getByLabelText(/Validation schemas 1/)).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Import settings" }));

    await waitFor(() => expect(importSettings).toHaveBeenCalledWith("token", FILE, ["spaces", "permissions", "tools"]));
    expect(await screen.findByText("1 imported, 1 failed")).toBeInTheDocument();
    expect(screen.getByText("Forbidden (403)")).toBeInTheDocument();
    expect(reload).toHaveBeenCalled();
  });

  it("imports only the types and validation schemas if the configuration is read-only", async () => {
    configurationMode.readOnly = true;
    vi.mocked(useGlobalFunctionalities).mockReturnValue(["DEFINE_TOOLS", "DEFINE_TYPES_AND_PROPERTIES", "DEFINE_VALIDATION_SCHEMAS"]);
    vi.mocked(importSettings).mockResolvedValue([]);
    render(<ImportExportAdmin />);
    chooseFile(JSON.stringify(FILE));

    const tools = await screen.findByLabelText(/Tools 1/);
    expect(tools).toBeDisabled();
    expect(tools).not.toBeChecked();
    expect(screen.getByLabelText(/Tools 1 - the configuration is read-only/)).toBe(tools);
    expect(screen.getByLabelText(/User groups 1 - you don.t have the permissions/)).toBeDisabled();
    expect(screen.getByLabelText(/Types 2/)).toBeChecked();
    expect(screen.getByLabelText(/Validation schemas 1/)).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Import settings" }));

    await waitFor(() => expect(importSettings).toHaveBeenCalledWith("token", FILE, ["types", "validationSchemas"]));
    expect(reload).not.toHaveBeenCalled();
  });
});
