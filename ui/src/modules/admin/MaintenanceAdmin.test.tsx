import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import MaintenanceAdmin from "./MaintenanceAdmin";
import { MaintenanceStatusContextForTests } from "../../contexts/MaintenanceStatusContext";
import { useGlobalFunctionalities } from "../../hooks/useGlobalFunctionalities";
import {
  MaintenanceStatus,
  resolveRelations,
  runnableActivities,
  startInference,
  startReindex,
  startValidation,
} from "../../services/maintenance";

const auth = vi.hoisted(() => ({ getAccessToken: () => Promise.resolve("token") }));

vi.mock("../../contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../../hooks/useGlobalFunctionalities", () => ({ useGlobalFunctionalities: vi.fn() }));
vi.mock("../../hooks/useManagedSpaces", () => ({
  useManagedSpaces: () => ({ spaces: [{ identifier: "myspace", name: "My space" }], reload: vi.fn() }),
}));
vi.mock("../../services/maintenance", async (original) => ({
  ...(await original<object>()),
  startValidation: vi.fn(),
  startInference: vi.fn(),
  startReindex: vi.fn(),
  resolveRelations: vi.fn(),
}));

const ALL = ["VALIDATE_INSTANCES", "INFER_SPACE", "REINDEX_GRAPH", "RESOLVE_RELATIONS"];

const STATUS: MaintenanceStatus = {
  validation: {
    state: "DONE",
    space: null,
    startedAt: "2026-12-10T08:00:00Z",
    finishedAt: "2026-12-10T08:05:00Z",
    total: 1000,
    processed: 1000,
    result: { instances: 1000, validated: 800, failed: 12 },
  },
  inference: { state: "RUNNING", space: "myspace", force: true, startedAt: "2026-12-10T09:00:00Z", total: 400, processed: 100, failedBatches: 0 },
  reindex: { state: "FAILED", stages: ["RELEASED"], startedAt: "2026-12-10T07:00:00Z", finishedAt: "2026-12-10T07:01:00Z", results: [], error: "Out of memory" },
};

const refresh = vi.fn();

function renderWith(status: MaintenanceStatus | undefined, functionalities = ALL) {
  vi.mocked(useGlobalFunctionalities).mockReturnValue(functionalities);
  render(
    <MaintenanceStatusContextForTests value={{ status, runnable: runnableActivities(functionalities), refresh }}>
      <MaintenanceAdmin />
    </MaintenanceStatusContextForTests>,
  );
}

function card(name: string) {
  return screen.getByRole("region", { name });
}

beforeEach(() => vi.clearAllMocks());

describe("MaintenanceAdmin", () => {
  it("shows the outcome of the last run", () => {
    renderWith(STATUS);
    const validation = card("Validation");
    expect(within(validation).getByText("Completed")).toBeInTheDocument();
    expect(validation).toHaveTextContent("800 of 1,000 instances validated, 12 violate a schema");
    const reindex = card("Graph reindexing");
    expect(within(reindex).getByText("Failed")).toBeInTheDocument();
    expect(reindex).toHaveTextContent("Out of memory");
  });

  it("shows the progress of a running activity and doesn't start it again", () => {
    renderWith(STATUS);
    const inference = card("Inference");
    expect(within(inference).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "25");
    expect(inference).toHaveTextContent("100 of 400 instances · 25%");
    expect(within(inference).getByRole("button", { name: "Start inference" })).toBeDisabled();
  });

  it("starts the validation of a space and reloads the status", async () => {
    vi.mocked(startValidation).mockResolvedValue({ state: "RUNNING", total: 0, processed: 0 });
    renderWith(STATUS);
    const validation = card("Validation");
    fireEvent.change(within(validation).getByLabelText("Space"), { target: { value: "myspace" } });
    fireEvent.click(within(validation).getByRole("button", { name: "Start validation" }));
    await waitFor(() => expect(startValidation).toHaveBeenCalledWith("token", "myspace"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("starts the inference of all spaces with force", async () => {
    vi.mocked(startInference).mockResolvedValue({ state: "RUNNING", force: true, total: 0, processed: 0, failedBatches: 0 });
    renderWith({ ...STATUS, inference: { ...STATUS.inference!, state: "DONE" } });
    const inference = card("Inference");
    fireEvent.click(within(inference).getByLabelText("Also the unchanged instances"));
    fireEvent.click(within(inference).getByRole("button", { name: "Start inference" }));
    await waitFor(() => expect(startInference).toHaveBeenCalledWith("token", undefined, true));
  });

  it("confirms the reindexing first", async () => {
    vi.mocked(startReindex).mockResolvedValue({ state: "RUNNING", stages: ["IN_PROGRESS"], results: [] });
    renderWith(STATUS);
    const reindex = card("Graph reindexing");
    fireEvent.change(within(reindex).getByLabelText("Stage"), { target: { value: "IN_PROGRESS" } });
    fireEvent.click(within(reindex).getByRole("button", { name: "Start reindexing" }));
    expect(startReindex).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("nobody can create, change or release instances");
    fireEvent.click(within(dialog).getByRole("button", { name: "Start reindexing" }));
    await waitFor(() => expect(startReindex).toHaveBeenCalledWith("token", "IN_PROGRESS"));
  });

  it("reports why an activity couldn't be started", async () => {
    vi.mocked(startValidation).mockRejectedValue(new Error("Failed to start the validation (409 Conflict)"));
    renderWith(STATUS);
    fireEvent.click(within(card("Validation")).getByRole("button", { name: "Start validation" }));
    expect(await screen.findByText("Failed to start the validation (409 Conflict)")).toBeInTheDocument();
  });

  it("resolves the links", async () => {
    vi.mocked(resolveRelations).mockResolvedValue();
    renderWith(STATUS);
    fireEvent.click(within(card("Link resolution")).getByRole("button", { name: "Resolve links" }));
    expect(await screen.findByText("Resolved")).toBeInTheDocument();
  });

  it("only shows the activities the user may run", () => {
    renderWith({ validation: null, inference: null, reindex: STATUS.reindex }, ["REINDEX_GRAPH"]);
    expect(card("Graph reindexing")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Validation" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Link resolution" })).not.toBeInTheDocument();
  });

  it("hides the reindexing from the users who get its status but may not run it", () => {
    renderWith({ ...STATUS, inference: null, reindex: { ...STATUS.reindex!, results: [], error: null } }, ["VALIDATE_INSTANCES"]);
    expect(card("Validation")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Graph reindexing" })).not.toBeInTheDocument();
  });

  it("waits for the status", () => {
    renderWith(undefined, ["VALIDATE_INSTANCES"]);
    expect(screen.getByText(/Loading status/)).toBeInTheDocument();
  });
});
