import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ToolsAdmin from "./ToolsAdmin";
import { deleteToolCategory, fetchToolCategories, fetchToolDefinitions, saveTool } from "../../services/tools";
import { fetchTenantNames } from "../../services/tenants";
import { fetchUserGroups } from "../../services/userGroups";

const auth = vi.hoisted(() => ({ getAccessToken: () => Promise.resolve("token") }));
const reload = vi.hoisted(() => vi.fn());

vi.mock("../../contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../../contexts/ToolsContext", () => ({ useTools: () => ({ reload }) }));
vi.mock("../../services/tools", async (original) => ({
  ...(await original<object>()),
  fetchToolCategories: vi.fn(),
  fetchToolDefinitions: vi.fn(),
  saveTool: vi.fn(),
  saveToolCategory: vi.fn(),
  deleteTool: vi.fn(),
  deleteToolCategory: vi.fn(),
}));
vi.mock("../../services/tenants", async (original) => ({ ...(await original<object>()), fetchTenantNames: vi.fn() }));
vi.mock("../../services/userGroups", async (original) => ({ ...(await original<object>()), fetchUserGroups: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchToolCategories).mockResolvedValue([
    { id: "search", name: "Search" },
    { id: "empty", name: "Dashboards" },
  ]);
  vi.mocked(fetchToolDefinitions).mockResolvedValue([
    {
      id: "t1",
      name: "Dataset search",
      category: { id: "search", name: "Search" },
      endpoint: "https://search.example.org",
      userGroups: ["g-own", "g-cur"],
      tenants: null,
    },
    {
      id: "t2",
      name: "Lab dashboard",
      category: { id: "search", name: "Search" },
      endpoint: "https://lab.example.org",
      userGroups: ["g-unknown"],
      tenants: ["lab"],
    },
  ]);
  vi.mocked(fetchUserGroups).mockResolvedValue([
    { id: "g-cur", name: "Curators", claims: { groups: ["^/curators$"] } },
    { id: "g-all", name: "Everybody", claims: { authenticated: true } },
    { id: "g-own", name: "Owners", claims: { email: "o@example.org" } },
  ]);
  vi.mocked(fetchTenantNames).mockResolvedValue(["default", "lab"]);
  vi.mocked(saveTool).mockResolvedValue({} as never);
  vi.mocked(deleteToolCategory).mockResolvedValue();
});

describe("ToolsAdmin", () => {
  it("lists the tools by category with who gets them listed", async () => {
    render(<ToolsAdmin />);

    expect(await screen.findByText("Dataset search")).toBeInTheDocument();
    const dataset = screen.getByText("Dataset search").closest(".admin-role") as HTMLElement;
    // The user groups are shown by name (sorted) and the tenants (all if not restricted)
    await waitFor(() => expect([...dataset.querySelectorAll(".admin-space-setting")].map((e) => e.textContent)).toEqual(["Curators", "Owners"]));
    expect(dataset.textContent).toContain("Tenants all");
    const lab = screen.getByText("Lab dashboard").closest(".admin-role") as HTMLElement;
    expect([...lab.querySelectorAll(".admin-space-setting")].map((e) => e.textContent)).toEqual(["g-unknown", "lab"]);
    expect(screen.getByText("No tools are registered in this category.")).toBeInTheDocument();
    expect(screen.getByText("2 tools in 2 categories")).toBeInTheDocument();
  });

  it("only allows to delete categories without tools", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<ToolsAdmin />);
    await screen.findByText("Dataset search");

    expect(screen.getByRole("button", { name: "Delete category (Search)" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Delete category (Dashboards)" }));

    await waitFor(() => expect(deleteToolCategory).toHaveBeenCalledWith("token", "empty"));
    await waitFor(() => expect(reload).toHaveBeenCalled());
  });

  it("adds a tool listed in all tenants to the user group of every authenticated user by default", async () => {
    render(<ToolsAdmin />);
    await screen.findByText("Curators");

    fireEvent.click(screen.getByRole("button", { name: "Add tool (Dashboards)" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Overview" } });
    fireEvent.change(screen.getByLabelText("URL"), { target: { value: "https://dashboard.example.org" } });
    expect(screen.getByLabelText<HTMLInputElement>(/Everybody/).checked).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>("All tenants").checked).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(saveTool).toHaveBeenCalledWith(
        "token",
        {
          name: "Overview",
          description: undefined,
          categoryId: "empty",
          endpoint: "https://dashboard.example.org",
          userGroups: ["g-all"],
          tenants: null,
        },
        undefined,
      ),
    );
  });

  it("lists a tool in the selected tenants to the selected user groups - at least one of each", async () => {
    render(<ToolsAdmin />);
    await screen.findByText("Curators");

    fireEvent.click(screen.getByRole("button", { name: "Edit tool (Dataset search)" }));
    const save = screen.getByRole("button", { name: "Save" });
    fireEvent.click(screen.getByLabelText(/Owners/));
    fireEvent.click(screen.getByLabelText(/Curators/));
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/Curators/));
    fireEvent.click(screen.getByLabelText("Only the selected tenants"));
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByLabelText("lab"));
    fireEvent.click(save);

    await waitFor(() =>
      expect(saveTool).toHaveBeenCalledWith("token", expect.objectContaining({ userGroups: ["g-cur"], tenants: ["lab"] }), "t1"),
    );
  });

  it("requires an http(s) URL", async () => {
    render(<ToolsAdmin />);
    await screen.findByText("Dataset search");

    fireEvent.click(screen.getByRole("button", { name: "Add tool (Search)" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Overview" } });
    fireEvent.change(screen.getByLabelText("URL"), { target: { value: "ftp://example.org" } });

    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});
