import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ConfigurationLock, ConfigurationSourceNotice } from "./ConfigurationNotices";
import { ConfigurationModeContextForTests } from "../contexts/ConfigurationModeContext";
import { useGlobalFunctionalities } from "../hooks/useGlobalFunctionalities";
import {
  ConfigurationMode,
  fetchConfigurationChanges,
  pushConfiguration,
  revertConfiguration,
  syncConfiguration,
} from "../services/configuration";

const auth = vi.hoisted(() => ({ getAccessToken: () => Promise.resolve("token") }));

vi.mock("../contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../hooks/useGlobalFunctionalities", () => ({ useGlobalFunctionalities: vi.fn() }));
vi.mock("../services/configuration", async (original) => ({
  ...(await original<object>()),
  fetchConfigurationChanges: vi.fn(),
  pushConfiguration: vi.fn(),
  revertConfiguration: vi.fn(),
  syncConfiguration: vi.fn(),
}));

const PULL: ConfigurationMode = { mode: "PULL", readOnly: true, branch: "main", unsavedChangesSince: null };
const UNSYNCED: ConfigurationMode = { mode: "BIDIRECTIONAL", readOnly: false, branch: "main", unsavedChangesSince: "2026-12-10T08:15:00Z" };
const SYNCED: ConfigurationMode = { ...UNSYNCED, unsavedChangesSince: null };

const refresh = vi.fn();

function renderWith(mode: ConfigurationMode | undefined, children: React.ReactNode) {
  render(
    <ConfigurationModeContextForTests value={{ mode, readOnly: !!mode?.readOnly, refresh }}>{children}</ConfigurationModeContextForTests>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(useGlobalFunctionalities).mockReturnValue(["PUSH_CONFIGURATION", "SYNC_CONFIGURATION"]);
});

describe("ConfigurationSourceNotice", () => {
  it("tells that the configuration comes from the repository in the pull mode", () => {
    renderWith(PULL, <ConfigurationSourceNotice />);
    expect(screen.getByRole("status")).toHaveTextContent("The configuration is read-only.");
    expect(screen.getByText("main")).toBeInTheDocument();
  });

  it.each([SYNCED, UNSYNCED])("tells that the configuration is kept in the repository in the bidirectional mode (%o)", (mode) => {
    vi.mocked(useGlobalFunctionalities).mockReturnValue(["SYNC_CONFIGURATION"]);
    renderWith(mode, <ConfigurationSourceNotice />);
    expect(screen.getByRole("status")).toHaveTextContent("The configuration is kept in a git repository.");
    expect(screen.getByRole("status")).toHaveTextContent("can be synced back to it");
    expect(screen.getByText("main")).toBeInTheDocument();
  });

  it.each([undefined, { ...SYNCED, mode: "DATABASE" as const, branch: null }])("is hidden otherwise (%o)", (mode) => {
    renderWith(mode, <ConfigurationSourceNotice />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("ConfigurationSourceNotice - sync now", () => {
  it("applies the repository right away", async () => {
    vi.mocked(syncConfiguration).mockResolvedValue({ commit: "def4567890", applied: true, error: null });
    renderWith(PULL, <ConfigurationSourceNotice />);

    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));

    expect(await screen.findByText(/Applied commit/)).toBeInTheDocument();
    expect(screen.getByText("def4567")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload to see the changes" })).toBeInTheDocument();
    expect(syncConfiguration).toHaveBeenCalledWith("token");
    expect(refresh).toHaveBeenCalled();
  });

  it("applies the latest state of the repository also if it has been applied already in the bidirectional mode", async () => {
    vi.mocked(revertConfiguration).mockResolvedValue({ commit: "def4567890", applied: false, error: null });
    renderWith(SYNCED, <ConfigurationSourceNotice />);

    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));

    expect(await screen.findByText(/Applied commit/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload to see the changes" })).toBeInTheDocument();
    expect(revertConfiguration).toHaveBeenCalledWith("token");
    expect(syncConfiguration).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it("tells if the configuration is up to date already", async () => {
    vi.mocked(syncConfiguration).mockResolvedValue({ commit: "abc1234567", applied: false, error: null });
    renderWith(PULL, <ConfigurationSourceNotice />);

    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));

    expect(await screen.findByText(/Up to date with the repository/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reload to see the changes" })).not.toBeInTheDocument();
  });

  it("reports why the repository couldn't be applied", async () => {
    vi.mocked(syncConfiguration).mockResolvedValue({ commit: "abc1234567", applied: false, error: "Unknown user group 'curators'" });
    renderWith(PULL, <ConfigurationSourceNotice />);

    fireEvent.click(screen.getByRole("button", { name: "Sync now" }));

    expect(await screen.findByText(/Unknown user group 'curators'/)).toBeInTheDocument();
  });

  it("is replaced by the revert while there are unsynced changes the user can't sync", () => {
    vi.mocked(useGlobalFunctionalities).mockReturnValue(["SYNC_CONFIGURATION"]);
    renderWith(UNSYNCED, <ConfigurationSourceNotice />);
    expect(screen.queryByRole("button", { name: "Sync now" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Revert" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("The changes made here which aren't synced are lost");
  });

  it("is hidden for users who can't sync the configuration", () => {
    vi.mocked(useGlobalFunctionalities).mockReturnValue(["PUSH_CONFIGURATION"]);
    renderWith(PULL, <ConfigurationSourceNotice />);
    expect(screen.queryByRole("button", { name: "Sync now" })).not.toBeInTheDocument();
  });
});

describe("ConfigurationLock", () => {
  it("disables the controls in the pull mode only", () => {
    renderWith(PULL, <ConfigurationLock><button type="button">Save</button></ConfigurationLock>);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("keeps them enabled otherwise", () => {
    renderWith(UNSYNCED, <ConfigurationLock><button type="button">Save</button></ConfigurationLock>);
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });
});

describe("ConfigurationSourceNotice - unsynced changes", () => {
  it("is not shown while the repository is in sync", () => {
    renderWith(SYNCED, <ConfigurationSourceNotice />);
    expect(screen.queryByRole("button", { name: "Sync to repository" })).not.toBeInTheDocument();
  });

  it("is not shown to users who can't sync the configuration - they see the standard notice", () => {
    vi.mocked(useGlobalFunctionalities).mockReturnValue(["DEFINE_USER_GROUPS"]);
    renderWith(UNSYNCED, <ConfigurationSourceNotice />);
    expect(screen.getByRole("status")).toHaveTextContent("The configuration is kept in a git repository.");
    expect(screen.queryByRole("button", { name: "Sync to repository" })).not.toBeInTheDocument();
  });

  it("syncs the changes to the repository with the given commit message", async () => {
    vi.mocked(pushConfiguration).mockResolvedValue({ commit: "abc123", changes: [] });
    renderWith(UNSYNCED, <ConfigurationSourceNotice />);
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("Configuration not synced to git.");
    expect(screen.getByText("main")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sync to repository" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Commit message"), { target: { value: "Add the curators" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Sync to repository" }));

    await waitFor(() => expect(pushConfiguration).toHaveBeenCalledWith("token", "Add the curators"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(refresh).toHaveBeenCalled();
  });

  it("reports why the changes couldn't be synced", async () => {
    vi.mocked(pushConfiguration).mockRejectedValue(new Error("Failed to sync the configuration to the repository (409 Conflict)"));
    renderWith(UNSYNCED, <ConfigurationSourceNotice />);

    fireEvent.click(screen.getByRole("button", { name: "Sync to repository" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Sync to repository" }));

    expect(await within(dialog).findByText(/409 Conflict/)).toBeInTheDocument();
    expect(pushConfiguration).toHaveBeenCalledWith("token", undefined);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("ConfigurationSourceNotice - review the unsynced changes", () => {
  it("lists the changed files with their diff", async () => {
    vi.mocked(fetchConfigurationChanges).mockResolvedValue([
      { path: "userGroups.json", change: "MODIFIED", diff: '@@ -2,3 +2,4 @@\n   {\n+    "description": "Curators",\n-    "old": true,\n' },
      { path: "icons/star.png", change: "ADDED", diff: null },
    ]);
    renderWith(UNSYNCED, <ConfigurationSourceNotice />);
    expect(fetchConfigurationChanges).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Show changes" }));

    const changes = await screen.findByRole("list", { name: "Changes which aren't synced" });
    expect(fetchConfigurationChanges).toHaveBeenCalledWith("token");
    expect(within(changes).getByText("userGroups.json")).toBeInTheDocument();
    expect(within(changes).getByText("Modified")).toBeInTheDocument();
    expect(changes.querySelector(".configuration-diff-line--added")?.textContent).toBe('+    "description": "Curators",\n');
    expect(changes.querySelector(".configuration-diff-line--removed")?.textContent).toBe('-    "old": true,\n');
    expect(within(changes).getByText("icons/star.png")).toBeInTheDocument();
    expect(within(changes).getByText("A binary file - no preview.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide changes" })).toHaveAttribute("aria-expanded", "true");
  });

  it("tells if there is nothing to sync after all", async () => {
    vi.mocked(fetchConfigurationChanges).mockResolvedValue([]);
    renderWith(UNSYNCED, <ConfigurationSourceNotice />);

    fireEvent.click(screen.getByRole("button", { name: "Show changes" }));

    expect(await screen.findByText(/there is nothing to sync/)).toBeInTheDocument();
  });

  it("reports why the changes couldn't be loaded", async () => {
    vi.mocked(fetchConfigurationChanges).mockRejectedValue(new Error("Failed to load the changes of the configuration (503)"));
    renderWith(UNSYNCED, <ConfigurationSourceNotice />);

    fireEvent.click(screen.getByRole("button", { name: "Show changes" }));

    expect(await screen.findByText(/503/)).toBeInTheDocument();
  });
});

describe("ConfigurationSourceNotice - revert the unsynced changes", () => {
  const reload = vi.fn();

  beforeEach(() => {
    vi.spyOn(window, "location", "get").mockReturnValue({ ...window.location, reload });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("applies the repository again after a confirmation", async () => {
    vi.mocked(revertConfiguration).mockResolvedValue({ commit: "abc1234", applied: false, error: null });
    renderWith(UNSYNCED, <ConfigurationSourceNotice />);

    fireEvent.click(screen.getByRole("button", { name: "Revert" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("The changes made here which aren't synced are lost");
    expect(revertConfiguration).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Revert changes" }));

    await waitFor(() => expect(reload).toHaveBeenCalled());
    expect(revertConfiguration).toHaveBeenCalledWith("token");
    expect(refresh).toHaveBeenCalled();
  });

  it("reports why the repository couldn't be applied", async () => {
    vi.mocked(revertConfiguration).mockResolvedValue({ commit: "abc1234", applied: false, error: "Unknown user group 'curators'" });
    renderWith(UNSYNCED, <ConfigurationSourceNotice />);

    fireEvent.click(screen.getByRole("button", { name: "Revert" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Revert changes" }));

    expect(await within(dialog).findByText(/Unknown user group 'curators'/)).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });

  it("is only offered to users who may apply the repository", () => {
    vi.mocked(useGlobalFunctionalities).mockReturnValue(["PUSH_CONFIGURATION"]);
    renderWith(UNSYNCED, <ConfigurationSourceNotice />);
    expect(screen.queryByRole("button", { name: "Revert" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sync to repository" })).toBeInTheDocument();
  });
});
