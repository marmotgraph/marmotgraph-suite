import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import TenantsAdmin from "./TenantsAdmin";
import {
  defineTenant,
  deleteTenant,
  fetchSpaceRestriction,
  fetchTenant,
  fetchTenantNames,
  setSpaceRestriction,
  setThemeVariables,
  Tenant,
} from "../../services/tenants";
import { fetchUserGroups } from "../../services/userGroups";

const auth = vi.hoisted(() => ({ getAccessToken: () => Promise.resolve("token") }));

vi.mock("../../contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../../contexts/SubNavActionsContext", () => ({ useSubNavActions: vi.fn() }));
vi.mock("../../services/tenants", async (original) => ({
  ...(await original<object>()),
  fetchTenantNames: vi.fn(),
  fetchTenant: vi.fn(),
  defineTenant: vi.fn(),
  deleteTenant: vi.fn(),
  fetchSpaceRestriction: vi.fn(),
  setSpaceRestriction: vi.fn(),
  setThemeVariables: vi.fn(),
}));
vi.mock("../../services/userGroups", async (original) => ({
  ...(await original<object>()),
  fetchUserGroups: vi.fn(),
}));

const tenant = (name: string, definition: Partial<Tenant> = {}): Tenant => ({
  theme: { font: {}, variables: {}, customCss: "" },
  ...definition,
  name,
  defaultTenant: name === "default",
});

async function openTab(tab: string, name: string, definition: Partial<Tenant> = {}) {
  vi.mocked(fetchTenantNames).mockResolvedValue([name]);
  vi.mocked(fetchTenant).mockResolvedValue(tenant(name, definition));
  render(<TenantsAdmin />);
  fireEvent.click(await screen.findByRole("tab", { name: tab }));
}

const openSpacesTab = (name: string) => openTab("Spaces", name);

/** The save button of the form the element is part of */
const saveOf = (element: HTMLElement) => within(element.closest("form")!).getByRole<HTMLButtonElement>("button", { name: "Save" });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(defineTenant).mockResolvedValue();
});

describe("TenantsAdmin", () => {
  it("deletes a tenant after confirmation and selects the next one", async () => {
    vi.mocked(fetchTenantNames).mockResolvedValue(["acme", "default"]);
    vi.mocked(fetchTenant).mockImplementation(async (_, name) => tenant(name));
    vi.mocked(deleteTenant).mockResolvedValue();
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<TenantsAdmin />);

    fireEvent.click(await screen.findByRole("button", { name: "Delete tenant" }));
    expect(deleteTenant).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Delete tenant" }));

    await waitFor(() => expect(deleteTenant).toHaveBeenCalledWith("token", "acme"));
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "acme" })).toBeNull();
    // The default tenant is selected then - which can't be deleted
    expect((await screen.findByRole<HTMLButtonElement>("button", { name: "Delete tenant" })).disabled).toBe(true);
    expect(fetchTenant).toHaveBeenLastCalledWith("token", "default");
    confirm.mockRestore();
  });

  it("lets the default tenant be modified but not restricted", async () => {
    await openSpacesTab("default");

    expect(screen.getByText(/always covers all spaces/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Save" })[0].hasAttribute("disabled")).toBe(false);
    expect(fetchSpaceRestriction).not.toHaveBeenCalled();
  });

  it("restricts a tenant to the selected spaces", async () => {
    vi.mocked(fetchSpaceRestriction).mockResolvedValue({ spaces: null, assignableSpaces: ["alpha", "beta"] });
    vi.mocked(setSpaceRestriction).mockResolvedValue();
    await openSpacesTab("acme");

    expect((await screen.findByLabelText<HTMLInputElement>("All spaces")).checked).toBe(true);
    fireEvent.click(screen.getByLabelText("Only the selected spaces"));
    fireEvent.click(screen.getByLabelText("beta"));
    const tabPanel = screen.getByLabelText("beta").closest("form")!;
    fireEvent.click(tabPanel.querySelector("button")!);

    await waitFor(() => expect(setSpaceRestriction).toHaveBeenCalledWith("token", "acme", ["beta"]));
  });

  it("keeps restricted spaces which aren't listed for the user", async () => {
    vi.mocked(fetchSpaceRestriction).mockResolvedValue({ spaces: ["hidden"], assignableSpaces: ["alpha", "beta"] });
    await openSpacesTab("acme");

    expect((await screen.findByLabelText<HTMLInputElement>("hidden")).checked).toBe(true);
    expect(screen.getByText("1 of 3 selected")).toBeTruthy();
  });

  it("configures the identity providers of the login page and keeps the rest of the definition", async () => {
    const visibility = ["g-acme"];
    await openTab("Login", "acme", { title: "ACME", visibility, login: { identityProviders: [{ alias: "github" }] } });

    expect((await screen.findByLabelText<HTMLInputElement>("Only the following, in this order")).checked).toBe(true);
    fireEvent.click(screen.getByLabelText("Offer the login with username and password"));
    fireEvent.click(screen.getByRole("button", { name: "Add identity provider" }));
    const save = saveOf(screen.getByLabelText("Alias of github"));
    expect(screen.getByText("Every identity provider needs an alias.")).toBeTruthy();
    expect(save.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Alias of identity provider 2"), { target: { value: " edugain " } });
    fireEvent.click(screen.getByRole("button", { name: "Move edugain up" }));
    fireEvent.click(save);

    await waitFor(() =>
      expect(defineTenant).toHaveBeenCalledWith("token", "acme", {
        title: "ACME",
        contactEmail: undefined,
        copyright: undefined,
        visibility,
        login: { localLogin: false, identityProviders: [{ alias: "edugain" }, { alias: "github" }] },
      }),
    );
  });

  it("limits who gets the tenant listed to user groups", async () => {
    vi.mocked(fetchUserGroups).mockResolvedValue([
      { id: "g-acme", name: "ACME staff", description: "Everybody at ACME", claims: { groups: ["^/acme$"] } },
      { id: "g-all", name: "All staff", claims: { authenticated: true } },
    ]);
    await openTab("Visibility", "acme", { title: "ACME" });

    expect((await screen.findByLabelText<HTMLInputElement>("Everybody")).checked).toBe(true);
    fireEvent.click(screen.getByLabelText("The users of the selected user groups"));
    const save = saveOf(screen.getByLabelText("Everybody"));
    // At least one user group is required
    expect(save.disabled).toBe(true);
    expect(screen.getByText("Everybody at ACME")).toBeTruthy();

    fireEvent.click(screen.getByLabelText(/ACME staff/));
    fireEvent.click(save);

    await waitFor(() =>
      expect(defineTenant).toHaveBeenCalledWith("token", "acme", expect.objectContaining({ title: "ACME", visibility: ["g-acme"] })),
    );
  });

  it("removes the visibility to list the tenant to everybody", async () => {
    vi.mocked(fetchUserGroups).mockResolvedValue([{ id: "g-acme", name: "ACME staff", claims: { groups: ["^/acme$"] } }]);
    await openTab("Visibility", "acme", { visibility: ["g-acme"] });

    expect((await screen.findByLabelText<HTMLInputElement>("The users of the selected user groups")).checked).toBe(true);
    expect((await screen.findByLabelText<HTMLInputElement>(/ACME staff/)).checked).toBe(true);
    fireEvent.click(screen.getByLabelText("Everybody"));
    fireEvent.click(saveOf(screen.getByLabelText("Everybody")));

    await waitFor(() => expect(defineTenant).toHaveBeenCalledWith("token", "acme", expect.objectContaining({ visibility: undefined })));
  });

  it("overrides theme variables and inherits the ones left empty", async () => {
    vi.mocked(setThemeVariables).mockResolvedValue();
    await openTab("Theme variables", "acme", {
      theme: { font: {}, variables: { colors: { accent: "#3a6b20" } }, customCss: "" },
      resolvedVariables: { colors: { accent: "#3a6b20", link: "#2563eb" }, sizes: { radiusCard: "8px" } },
    });

    const accent = screen.getByLabelText<HTMLInputElement>("Selections, highlights and the active navigation");
    const link = screen.getByLabelText<HTMLInputElement>("Links");
    expect(accent.value).toBe("#3a6b20");
    // Inherited values are shown as placeholder
    expect(link.value).toBe("");
    expect(link.placeholder).toBe("#2563eb");
    expect(screen.getByText("--mg-radius-card")).toBeTruthy();

    fireEvent.change(accent, { target: { value: " " } });
    fireEvent.change(screen.getByLabelText("The corner radius of cards"), { target: { value: " 4px " } });
    fireEvent.click(saveOf(link));

    await waitFor(() => expect(setThemeVariables).toHaveBeenCalledWith("token", "acme", { sizes: { radiusCard: "4px" } }));
  });
});
