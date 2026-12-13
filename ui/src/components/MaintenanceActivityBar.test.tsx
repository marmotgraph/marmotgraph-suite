import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { MaintenanceActivityBar } from "./MaintenanceActivityBar";
import { MaintenanceStatusContextForTests } from "../contexts/MaintenanceStatusContext";
import { MaintenanceStatus } from "../services/maintenance";

const IDLE: MaintenanceStatus = {
  validation: { state: "IDLE", total: 0, processed: 0 },
  inference: { state: "DONE", force: false, total: 10, processed: 10, failedBatches: 0 },
  reindex: { state: "IDLE", stages: [], results: [] },
};

function renderAt(path: string, status: MaintenanceStatus | undefined) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <MaintenanceStatusContextForTests value={{ status, refresh: vi.fn() }}>
        <MaintenanceActivityBar />
      </MaintenanceStatusContextForTests>
    </MemoryRouter>,
  );
}

describe("MaintenanceActivityBar", () => {
  it.each([undefined, IDLE])("is hidden while nothing runs (%o)", (status) => {
    renderAt("/editor", status);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("tells which activities run and how far they've got", () => {
    renderAt("/editor", {
      ...IDLE,
      validation: { state: "RUNNING", space: "myspace", total: 4000, processed: 1000 },
      inference: { state: "RUNNING", space: null, force: false, total: 0, processed: 0, failedBatches: 0 },
    });
    const bar = screen.getByRole("status");
    expect(bar).toHaveTextContent("Validating the instances of myspace");
    expect(bar).toHaveTextContent("1,000 of 4,000 instances · 25%");
    expect(bar).toHaveTextContent("Inferring all instances");
    expect(bar).toHaveTextContent("Preparing…");
    expect(bar).toHaveClass("configuration-notice--info");
    expect(screen.getByRole("link", { name: "View maintenance" })).toHaveAttribute("href", "/admin/maintenance");
  });

  it("warns that instances can't be changed while the graph is reindexed", () => {
    renderAt("/editor", { ...IDLE, reindex: { state: "RUNNING", stages: ["IN_PROGRESS", "RELEASED"], results: [] } });
    const bar = screen.getByRole("status");
    expect(bar).toHaveTextContent("Reindexing the graph");
    expect(bar).toHaveTextContent("0 of 2 stages done");
    expect(bar).toHaveTextContent("instances can't be changed");
    expect(bar).toHaveClass("configuration-notice--warning");
  });

  it("is hidden on the maintenance itself", () => {
    renderAt("/admin/maintenance", { ...IDLE, reindex: { state: "RUNNING", stages: [], results: [] } });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
