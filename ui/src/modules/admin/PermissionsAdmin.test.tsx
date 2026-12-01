import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import PermissionsAdmin from "./PermissionsAdmin";
import { fetchRoleDefinitions, fetchRoles, updateRoleDefinition } from "../../services/permissions";
import { fetchUserGroups } from "../../services/userGroups";

const auth = vi.hoisted(() => ({ getAccessToken: () => Promise.resolve("token") }));

vi.mock("../../contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../../contexts/SubNavActionsContext", () => ({ useSubNavActions: vi.fn() }));
vi.mock("../../hooks/useManagedSpaces", () => ({ useManagedSpaces: () => ({ spaces: [{ identifier: "known" }, { identifier: "another" }] }) }));
vi.mock("../../services/permissions", async (original) => ({
  ...(await original<object>()),
  fetchRoles: vi.fn(),
  fetchRoleDefinitions: vi.fn(),
  updateRoleDefinition: vi.fn(),
}));
vi.mock("../../services/userGroups", async (original) => ({
  ...(await original<object>()),
  fetchUserGroups: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchRoles).mockResolvedValue(["consumer", "admin"]);
  vi.mocked(fetchUserGroups).mockResolvedValue([
    { id: "g-cur", name: "Curators", description: "The curation team", claims: { groups: ["^/curators$"] } },
    { id: "g-own", name: "Owners", claims: { email: "o@example.org" } },
    { id: "g-read", name: "Readers", claims: { authenticated: true } },
  ]);
  vi.mocked(fetchRoleDefinitions).mockResolvedValue([
    { space: "assigned", role: "admin", userGroups: ["g-own", "g-cur"] },
    { space: "another", role: "consumer", userGroups: ["g-read"] },
  ]);
});

describe("PermissionsAdmin", () => {
  it("lists the global roles first and the spaces by name - managed ones even without assignments", async () => {
    render(<PermissionsAdmin />);
    await screen.findByText("assigned");
    const headers = [...document.querySelectorAll(".admin-space-header > span")].map((e) => e.textContent);
    expect(headers).toEqual(["Global", "another", "assigned", "known"]);
    const global = screen.getByText("Global").closest("section") as HTMLElement;
    expect(within(global).getByText("No global roles are assigned.")).toBeInTheDocument();
    const known = screen.getByText("known").closest("section") as HTMLElement;
    expect(within(known).getByText("No roles are assigned in this space.")).toBeInTheDocument();
    expect(screen.getByText("4 groups")).toBeInTheDocument();
  });

  it("shows the user groups of a role by name - sorted by name with their description", async () => {
    render(<PermissionsAdmin />);
    const assigned = (await screen.findByText("assigned")).closest("section") as HTMLElement;
    await within(assigned).findByText("Curators");
    expect([...assigned.querySelectorAll(".admin-user-group-name")].map((e) => e.textContent)).toEqual(["Curators", "Owners"]);
    expect(within(assigned).getByText("The curation team")).toBeInTheDocument();
  });

  it("removes a single user group from a role", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.mocked(updateRoleDefinition).mockResolvedValue({ space: "assigned", role: "admin", userGroups: ["g-cur"] });
    render(<PermissionsAdmin />);
    fireEvent.click(await screen.findByRole("button", { name: "Remove the user group Owners from admin" }));
    expect(window.confirm).toHaveBeenCalledWith('Remove the user group "Owners" from the role "admin" in the space "assigned"?');
    await waitFor(() => expect(updateRoleDefinition).toHaveBeenCalledWith("token", "admin", "assigned", ["g-own"], true));
    await waitFor(() => expect(screen.queryByText("Owners")).not.toBeInTheDocument());
    expect(screen.getByText("Curators")).toBeInTheDocument();
  });

  it("filters by space and user group", async () => {
    render(<PermissionsAdmin />);
    await screen.findByText("Readers");
    fireEvent.change(screen.getByLabelText("Filter by space or user group"), { target: { value: "readers" } });
    expect(screen.queryByText("assigned")).not.toBeInTheDocument();
    expect(screen.getByText("another")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Filter by space or user group"), { target: { value: "nothing" } });
    expect(screen.getByText("No permissions match the filter.")).toBeInTheDocument();
  });

  it("assigns the role of the space of the card to user groups - without offering the ones assigned already", async () => {
    vi.mocked(updateRoleDefinition).mockResolvedValue({ space: "assigned", role: "admin", userGroups: ["g-cur", "g-own", "g-read"] });
    render(<PermissionsAdmin />);
    await screen.findByText("Curators");
    fireEvent.click(screen.getByRole("button", { name: "Assign role (assigned)" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText("Space")).toHaveValue("assigned");
    expect(within(dialog).getByRole("button", { name: "Assign" })).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Role"), { target: { value: "admin" } });
    expect(within(dialog).queryByLabelText(/Owners/)).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByLabelText(/Readers/));
    fireEvent.click(within(dialog).getByRole("button", { name: "Assign" }));
    await waitFor(() => expect(updateRoleDefinition).toHaveBeenCalledWith("token", "admin", "assigned", ["g-read"], false));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("points to the user groups if there are none to assign", async () => {
    vi.mocked(fetchUserGroups).mockResolvedValue([]);
    render(<PermissionsAdmin />);
    await screen.findByText("assigned");
    fireEvent.click(screen.getByRole("button", { name: "Assign role (Global)" }));
    expect(within(screen.getByRole("dialog")).getByText(/No user groups are defined yet/)).toBeInTheDocument();
  });

  it("reports if the permissions can't be loaded", async () => {
    vi.mocked(fetchRoleDefinitions).mockRejectedValue(new Error("Failed to load the permissions"));
    render(<PermissionsAdmin />);
    expect(await screen.findByText("Failed to load the permissions")).toBeInTheDocument();
  });
});
