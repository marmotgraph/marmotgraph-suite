import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import UserGroupsAdmin from "./UserGroupsAdmin";
import { deleteUserGroup, fetchUserGroups, saveUserGroup } from "../../services/userGroups";

const auth = vi.hoisted(() => ({ getAccessToken: () => Promise.resolve("token") }));

vi.mock("../../contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../../contexts/SubNavActionsContext", () => ({ useSubNavActions: vi.fn() }));
vi.mock("../../services/userGroups", async (original) => ({
  ...(await original<object>()),
  fetchUserGroups: vi.fn(),
  saveUserGroup: vi.fn(),
  deleteUserGroup: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchUserGroups).mockResolvedValue([
    { id: "g-cur", name: "Curators", description: "The curation team", claims: { groups: ["^/curators$"] } },
    { id: "g-all", name: "Everybody", claims: { authenticated: true } },
  ]);
  vi.mocked(saveUserGroup).mockResolvedValue({} as never);
});

describe("UserGroupsAdmin", () => {
  it("lists the user groups with who is part of them", async () => {
    render(<UserGroupsAdmin />);
    expect(await screen.findByText("Curators")).toBeInTheDocument();
    expect(screen.getByText("The curation team")).toBeInTheDocument();
    expect(screen.getByText('{"groups":["^/curators$"]}')).toBeInTheDocument();
    expect(screen.getByText("every authenticated user")).toBeInTheDocument();
    expect(screen.getByText("2 user groups")).toBeInTheDocument();
  });

  it("filters by name, description and claims", async () => {
    render(<UserGroupsAdmin />);
    await screen.findByText("Curators");
    fireEvent.change(screen.getByLabelText("Filter by name or claims"), { target: { value: "curation" } });
    expect(screen.queryByText("Everybody")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Filter by name or claims"), { target: { value: "nothing" } });
    expect(screen.getByText("No user groups match the filter.")).toBeInTheDocument();
  });

  it("edits the claims of a user group - they have to be a JSON object", async () => {
    render(<UserGroupsAdmin />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit user group (Curators)" }));
    const dialog = screen.getByRole("dialog");
    const json = within(dialog).getByLabelText("Claims (JSON)");
    expect(json).toHaveValue('{\n  "groups": [\n    "^/curators$"\n  ]\n}');
    fireEvent.change(json, { target: { value: "[1]" } });
    expect(within(dialog).getByText("The claims have to be a JSON object")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.change(json, { target: { value: '{"groups": ["^/curation$"]}' } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(saveUserGroup).toHaveBeenCalledWith(
        "token",
        { name: "Curators", description: "The curation team", claims: { groups: ["^/curation$"] } },
        "g-cur",
      ),
    );
    await waitFor(() => expect(fetchUserGroups).toHaveBeenCalledTimes(2));
  });

  it("reports why a user group can't be deleted", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.mocked(deleteUserGroup).mockRejectedValue(new Error("The user group is still assigned"));
    render(<UserGroupsAdmin />);
    fireEvent.click(await screen.findByRole("button", { name: "Delete user group (Everybody)" }));
    await waitFor(() => expect(deleteUserGroup).toHaveBeenCalledWith("token", "g-all"));
    expect(await screen.findByText("The user group is still assigned")).toBeInTheDocument();
  });
});

describe("UserGroupsAdmin with a read-only configuration", () => {
  it("shows the user groups but doesn't offer to change them", async () => {
    const { ConfigurationModeContextForTests } = await import("../../contexts/ConfigurationModeContext");
    const { useSubNavActions } = await import("../../contexts/SubNavActionsContext");
    render(
      <ConfigurationModeContextForTests value={{ readOnly: true, refresh: () => undefined }}>
        <UserGroupsAdmin />
      </ConfigurationModeContextForTests>,
    );
    expect(await screen.findByText("Curators")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit user group (Curators)" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Delete user group (Everybody)" })).toBeDisabled();
    expect(screen.getByLabelText("Filter by name or claims")).toBeEnabled();
    expect(useSubNavActions).toHaveBeenLastCalledWith([]);
  });
});
