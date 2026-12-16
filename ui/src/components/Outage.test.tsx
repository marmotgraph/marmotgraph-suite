import React from "react";
import { render, screen } from "@testing-library/react";
import { vi } from "vitest";
import Outage from "./Outage";
import { ServiceUnavailableError } from "../services/config";
import { fetchTenantTitle } from "../services/tenants";

vi.mock("../services/tenants", async (original) => ({
  ...(await original<object>()),
  fetchTenantTitle: vi.fn(),
  fetchTenantCopyright: vi.fn(() => Promise.resolve(undefined)),
}));

function renderOutage(tenant?: string) {
  const outage = new ServiceUnavailableError("core", "The MarmotGraph core is not reachable", 10, tenant);
  return render(<Outage outage={outage} checking={false} onRetry={() => {}} />);
}

describe("Outage", () => {
  beforeEach(() => {
    vi.mocked(fetchTenantTitle).mockReset();
  });

  it("names the suite after the title of the tenant", async () => {
    vi.mocked(fetchTenantTitle).mockResolvedValue("Swiss National Supercomputing Centre");
    renderOutage("CSCS");

    expect(await screen.findByRole("heading", { name: "Swiss National Supercomputing Centre Knowledge Graph Suite" })).toBeInTheDocument();
    expect(fetchTenantTitle).toHaveBeenCalledWith("CSCS");
  });

  it("doesn't name the suite after the tenant without a title", async () => {
    vi.mocked(fetchTenantTitle).mockResolvedValue(undefined);
    renderOutage("CSCS");

    await vi.waitFor(() => expect(fetchTenantTitle).toHaveBeenCalled());
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Knowledge Graph Suite$/);
  });

  it("doesn't fall back to the default tenant if the tenant isn't known", () => {
    renderOutage(undefined);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Knowledge Graph Suite$/);
    expect(fetchTenantTitle).not.toHaveBeenCalled();
  });

  it("doesn't name the suite after the default tenant", () => {
    renderOutage("default");

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Knowledge Graph Suite$/);
    expect(fetchTenantTitle).not.toHaveBeenCalled();
  });
});
