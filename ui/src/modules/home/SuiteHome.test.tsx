import React from "react";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SuiteHome from "./SuiteHome";
import { useGlobalFunctionalities } from "../../hooks/useGlobalFunctionalities";
import { useConfig } from "../../contexts/ConfigContext";
import { useAvailableTenants } from "../../contexts/TenantContext";
import { DEFINE_TYPES } from "../../services/modeler";

vi.mock("../../contexts/ConfigContext", () => ({ useConfig: vi.fn() }));
vi.mock("../../contexts/TenantContext", () => ({ useAvailableTenants: vi.fn() }));
vi.mock("../../hooks/useGlobalFunctionalities", () => ({ useGlobalFunctionalities: vi.fn() }));

const renderHome = () =>
  render(
    <MemoryRouter>
      <SuiteHome />
    </MemoryRouter>,
  );

const moduleNames = () => within(screen.getByRole("navigation", { name: "Modules" })).getAllByRole("link").map((l) => l.textContent);

describe("SuiteHome", () => {
  beforeEach(() => {
    vi.mocked(useGlobalFunctionalities).mockReturnValue([]);
    vi.mocked(useConfig).mockReturnValue({ tenant: "CSCS" } as never);
    vi.mocked(useAvailableTenants).mockReturnValue([{ name: "default" }, { name: "CSCS" }]);
  });

  it("shows a title and a box linking to each module", () => {
    renderHome();

    expect(screen.getByRole("heading", { name: "CSCS Knowledge Graph Suite" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Editor/ })).toHaveAttribute("href", "/editor");
    expect(screen.getByRole("link", { name: /^Query Builder/ })).toHaveAttribute("href", "/queries");
    expect(screen.getByRole("link", { name: /^Statistics/ })).toHaveAttribute("href", "/statistics");
    expect(screen.getByRole("link", { name: /^APIs/ })).toHaveAttribute("href", "/core-api");
  });

  it("names the suite after the title of the tenant", () => {
    vi.mocked(useAvailableTenants).mockReturnValue([{ name: "CSCS", title: "Swiss National Supercomputing Centre" }]);
    renderHome();

    expect(screen.getByRole("heading", { name: "Swiss National Supercomputing Centre Knowledge Graph Suite" })).toBeInTheDocument();
  });

  it("falls back to the name of the suite within the default tenant", () => {
    vi.mocked(useConfig).mockReturnValue({ tenant: "default" } as never);
    renderHome();

    expect(screen.getByRole("heading", { name: "Knowledge Graph Suite" })).toBeInTheDocument();
  });

  it("points to the overview of the documentation", () => {
    renderHome();

    const link = screen.getByRole("link", { name: "Browse documentation" });
    expect(link).toHaveAttribute("href", "/documentation");
    expect(link).not.toHaveAttribute("target");
  });

  it("only offers the modeler to users who may modify the model", () => {
    renderHome();
    expect(moduleNames().some((name) => name?.startsWith("Modeler"))).toBe(false);
  });

  it("offers the modeler to users who may define types", () => {
    vi.mocked(useGlobalFunctionalities).mockReturnValue([DEFINE_TYPES]);
    renderHome();
    expect(screen.getByRole("link", { name: /^Modeler/ })).toHaveAttribute("href", "/modeler");
  });
});
