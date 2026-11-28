import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TenantProvider, useAvailableTenants } from "./TenantContext";
import { fetchAvailableTenants, switchTenant } from "../services/tenantSelection";

const auth = vi.hoisted(() => ({
  getAccessToken: () => Promise.resolve("token"),
  keycloak: { tokenParsed: { preferred_username: "jdoe" } },
  logout: vi.fn(),
}));
const config = vi.hoisted(() => ({ tenant: "default", coreUrl: "https://core.example.org" }));

vi.mock("./AuthContext", () => ({ useAuth: () => auth }));
vi.mock("./ConfigContext", () => ({ useConfig: () => config }));
vi.mock("../services/tenantSelection", () => ({ fetchAvailableTenants: vi.fn(), switchTenant: vi.fn() }));
vi.mock("../components/composites/Footer", () => ({ default: () => null }));

function Probe() {
  return <span>Suite with {useAvailableTenants().length} portals</span>;
}

beforeEach(() => {
  vi.clearAllMocks();
  config.tenant = "default";
});

describe("TenantProvider", () => {
  it("renders the suite within a tenant listed to the user", async () => {
    vi.mocked(fetchAvailableTenants).mockResolvedValue([{ name: "default" }, { name: "acme" }]);
    render(<TenantProvider><Probe /></TenantProvider>);

    expect(await screen.findByText("Suite with 2 portals")).toBeTruthy();
    expect(fetchAvailableTenants).toHaveBeenCalledWith("token");
    expect(switchTenant).not.toHaveBeenCalled();
  });

  it("shows the no portal page instead of the suite if no tenant is listed to the user", async () => {
    vi.mocked(fetchAvailableTenants).mockResolvedValue([]);
    render(<TenantProvider><Probe /></TenantProvider>);

    expect(await screen.findByRole("heading", { name: "No portal is assigned to you" })).toBeTruthy();
    expect(screen.getByText("jdoe")).toBeTruthy();
    expect(screen.queryByText(/Suite with/)).toBeNull();
    expect(switchTenant).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(auth.logout).toHaveBeenCalled();

    // Once a tenant is assigned, checking again opens the suite
    vi.mocked(fetchAvailableTenants).mockResolvedValue([{ name: "default" }]);
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(await screen.findByText("Suite with 1 portals")).toBeTruthy();
  });

  it("switches to the first listed tenant if the current one isn't listed to the user", async () => {
    config.tenant = "gone";
    vi.mocked(fetchAvailableTenants).mockResolvedValue([{ name: "acme" }, { name: "other" }]);
    render(<TenantProvider><Probe /></TenantProvider>);

    await waitFor(() => expect(switchTenant).toHaveBeenCalledWith("acme"));
    expect(screen.queryByText(/Suite with/)).toBeNull();
  });

  it("doesn't render the suite if the tenants can't be loaded", async () => {
    vi.mocked(fetchAvailableTenants).mockRejectedValueOnce(new Error("Failed to load the tenants (500 )"));
    render(<TenantProvider><Probe /></TenantProvider>);

    expect(await screen.findByText("Failed to load the tenants (500 )")).toBeTruthy();
    vi.mocked(fetchAvailableTenants).mockResolvedValue([{ name: "default" }]);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Suite with 1 portals")).toBeTruthy();
  });
});
