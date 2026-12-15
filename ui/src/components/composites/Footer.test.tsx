import React from "react";
import { render, screen } from "@testing-library/react";
import Footer from "./Footer";
import { fetchTenantCopyright } from "../../services/tenants";
import { selectedTenant } from "../../services/tenantSelection";

vi.mock("../../services/tenants", () => ({ fetchTenantCopyright: vi.fn() }));
vi.mock("../../services/tenantSelection", () => ({ DEFAULT_TENANT: "default", selectedTenant: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Footer", () => {
  it("shows the copyright notice of the tenant the user works within - with the current year", async () => {
    vi.mocked(selectedTenant).mockReturnValue("acme");
    vi.mocked(fetchTenantCopyright).mockResolvedValue("ACME");

    render(<Footer />);

    expect(await screen.findByText(`©${new Date().getFullYear()} ACME`)).toBeTruthy();
    expect(fetchTenantCopyright).toHaveBeenCalledWith("acme");
    expect(screen.getByRole("link", { name: "MarmotGraph" }).getAttribute("href")).toBe("https://marmotgraph.org");
  });

  it("shows the one of the default tenant without a selection - and nothing if there is none", async () => {
    vi.mocked(selectedTenant).mockReturnValue(undefined);
    vi.mocked(fetchTenantCopyright).mockResolvedValue(undefined);

    const { container } = render(<Footer />);

    await screen.findByRole("link", { name: "MarmotGraph" });
    expect(fetchTenantCopyright).toHaveBeenCalledWith("default");
    expect(container.querySelector(".tenant-copyright")).toBeNull();
  });
});
