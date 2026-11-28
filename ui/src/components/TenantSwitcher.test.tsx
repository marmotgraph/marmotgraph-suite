import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import TenantSwitcher from "./TenantSwitcher";
import { useAvailableTenants } from "../contexts/TenantContext";
import { switchTenant } from "../services/tenantSelection";

const config = vi.hoisted(() => ({ tenant: "acme", coreUrl: "https://core.example.org" }));

vi.mock("../contexts/ConfigContext", () => ({ useConfig: () => config }));
vi.mock("../contexts/TenantContext", () => ({ useAvailableTenants: vi.fn() }));
vi.mock("../services/tenantSelection", () => ({ DEFAULT_TENANT: "default", switchTenant: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  config.tenant = "acme";
});

describe("TenantSwitcher", () => {
  it("isn't shown if only one tenant is listed to the user", () => {
    vi.mocked(useAvailableTenants).mockReturnValue([{ name: "acme", title: "ACME" }]);
    const { container } = render(<TenantSwitcher isCollapsed={false} />);

    expect(container.innerHTML).toBe("");
  });

  it("switches to another tenant listed to the user - shown by its title and logo", async () => {
    vi.mocked(useAvailableTenants).mockReturnValue([
      { name: "default", title: "MarmotGraph" },
      { name: "acme", title: "ACME Knowledge Graph" },
      { name: "other" },
    ]);
    render(<TenantSwitcher isCollapsed={false} />);

    fireEvent.click(await screen.findByRole("button", { name: "Switch portal (current: ACME Knowledge Graph)" }));
    const current = screen.getByRole("button", { name: "ACME Knowledge Graph acme" });
    expect(current.getAttribute("aria-current")).toBe("true");
    expect(current.querySelector(".tenant-switcher-item-id")?.textContent).toBe("acme");
    // The name of the default tenant isn't shown - only its title
    expect(screen.getByRole("button", { name: "MarmotGraph" }).querySelector(".tenant-switcher-item-id")).toBeNull();
    expect(current.querySelector("img")?.getAttribute("src")).toBe("https://core.example.org/v4/tenants/acme/theme/logo?darkMode=false");
    // Without a title, the name is shown
    fireEvent.click(screen.getByRole("button", { name: "other" }));

    expect(switchTenant).toHaveBeenCalledWith("other");
  });

  it("shows a generic icon if the logo can't be loaded", async () => {
    vi.mocked(useAvailableTenants).mockReturnValue([{ name: "default" }, { name: "acme" }]);
    render(<TenantSwitcher isCollapsed={false} />);

    fireEvent.click(await screen.findByRole("button", { name: "Switch portal (current: acme)" }));
    const item = screen.getByRole("button", { name: "default" });
    fireEvent.error(item.querySelector("img")!);

    expect(item.querySelector("img")).toBeNull();
    expect(item.querySelector(".tenant-switcher-logo--fallback svg")).toBeTruthy();
  });
});
