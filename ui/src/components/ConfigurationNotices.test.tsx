import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ConfigurationLock, ConfigurationSourceNotice, UnsyncedConfigurationBar } from "./ConfigurationNotices";
import { ConfigurationModeContextForTests } from "../contexts/ConfigurationModeContext";
import { useGlobalFunctionalities } from "../hooks/useGlobalFunctionalities";
import { ConfigurationMode, pushConfiguration } from "../services/configuration";

const auth = vi.hoisted(() => ({ getAccessToken: () => Promise.resolve("token") }));

vi.mock("../contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../hooks/useGlobalFunctionalities", () => ({ useGlobalFunctionalities: vi.fn() }));
vi.mock("../services/configuration", async (original) => ({
  ...(await original<object>()),
  pushConfiguration: vi.fn(),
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
  vi.mocked(useGlobalFunctionalities).mockReturnValue(["PUSH_CONFIGURATION"]);
});

describe("ConfigurationSourceNotice", () => {
  it("tells that the configuration comes from the repository in the pull mode", () => {
    renderWith(PULL, <ConfigurationSourceNotice />);
    expect(screen.getByRole("status")).toHaveTextContent("The configuration is read-only.");
    expect(screen.getByText("main")).toBeInTheDocument();
  });

  it.each([SYNCED, UNSYNCED])("tells that the configuration is kept in the repository in the bidirectional mode (%o)", (mode) => {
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

describe("UnsyncedConfigurationBar", () => {
  it("is hidden while the repository is in sync", () => {
    renderWith(SYNCED, <UnsyncedConfigurationBar />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("is hidden for users who can't sync the configuration", () => {
    vi.mocked(useGlobalFunctionalities).mockReturnValue(["DEFINE_USER_GROUPS"]);
    renderWith(UNSYNCED, <UnsyncedConfigurationBar />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("syncs the changes to the repository with the given commit message", async () => {
    vi.mocked(pushConfiguration).mockResolvedValue({ commit: "abc123", changes: [] });
    renderWith(UNSYNCED, <UnsyncedConfigurationBar />);
    expect(screen.getByRole("status")).toHaveTextContent("Configuration not synced to git.");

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
    renderWith(UNSYNCED, <UnsyncedConfigurationBar />);

    fireEvent.click(screen.getByRole("button", { name: "Sync to repository" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Sync to repository" }));

    expect(await within(dialog).findByText(/409 Conflict/)).toBeInTheDocument();
    expect(pushConfiguration).toHaveBeenCalledWith("token", undefined);
    expect(refresh).not.toHaveBeenCalled();
  });
});
