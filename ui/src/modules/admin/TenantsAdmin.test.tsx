import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import TenantsAdmin from "./TenantsAdmin";
import { fetchSpaceRestriction, fetchTenant, fetchTenantNames, setSpaceRestriction, Tenant } from "../../services/tenants";
import { fetchSpaces } from "../../services/spaces";

const auth = vi.hoisted(() => ({ getAccessToken: () => Promise.resolve("token") }));

vi.mock("../../contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../../contexts/SubNavActionsContext", () => ({ useSubNavActions: vi.fn() }));
vi.mock("../../contexts/ConfigContext", () => ({ useConfig: () => ({ coreUrl: "https://core.example.org" }) }));
vi.mock("../../services/spaces", () => ({ fetchSpaces: vi.fn() }));
vi.mock("../../services/tenants", async (original) => ({
  ...(await original<object>()),
  fetchTenantNames: vi.fn(),
  fetchTenant: vi.fn(),
  fetchSpaceRestriction: vi.fn(),
  setSpaceRestriction: vi.fn(),
}));

const tenant = (name: string): Tenant => ({
  name,
  theme: { font: {}, colors: {}, customCss: "" },
  defaultTenant: name === "default",
});

async function openSpacesTab(name: string) {
  vi.mocked(fetchTenantNames).mockResolvedValue([name]);
  vi.mocked(fetchTenant).mockResolvedValue(tenant(name));
  render(<TenantsAdmin />);
  fireEvent.click(await screen.findByRole("tab", { name: "Spaces" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchSpaces).mockResolvedValue([{ identifier: "alpha" }, { identifier: "beta" }]);
});

describe("TenantsAdmin", () => {
  it("lets the default tenant be modified but not restricted", async () => {
    await openSpacesTab("default");

    expect(screen.getByText(/always covers all spaces/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Save" })[0].hasAttribute("disabled")).toBe(false);
    expect(fetchSpaceRestriction).not.toHaveBeenCalled();
  });

  it("restricts a tenant to the selected spaces", async () => {
    vi.mocked(fetchSpaceRestriction).mockResolvedValue(null);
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
    vi.mocked(fetchSpaceRestriction).mockResolvedValue(["hidden"]);
    await openSpacesTab("acme");

    expect((await screen.findByLabelText<HTMLInputElement>("hidden")).checked).toBe(true);
    expect(screen.getByText("1 of 3 selected")).toBeTruthy();
  });
});
