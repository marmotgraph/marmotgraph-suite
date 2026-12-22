import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryDetail } from "./QueryDetail";
import { fetchQuery } from "../../services/queries";
import { HttpError } from "../../services/http";
import { LeaveConfirmationProvider } from "../../contexts/LeaveConfirmationContext";

vi.mock("../../contexts/AuthContext", () => {
  const getAccessToken = () => Promise.resolve("token");
  return { useAuth: () => ({ getAccessToken }) };
});
// Stable results - like the shared ones of the real hooks (new objects per render would load the query again and again)
const loaded = vi.hoisted(() => ({ types: { data: {} as unknown }, spaces: { data: [] } }));
vi.mock("./useQueryBuilderData", () => ({
  useQueryTypes: () => loaded.types,
  useQuerySpaces: () => loaded.spaces,
  findSpace: () => undefined,
  spaceLabel: () => "",
}));
vi.mock("../../services/queries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../services/queries")>()),
  fetchQuery: vi.fn(),
}));

function renderDetail(path: string) {
  const router = createMemoryRouter(
    [
      {
        element: (
          <LeaveConfirmationProvider>
            <Outlet />
          </LeaveConfirmationProvider>
        ),
        children: [
          { path: "/queries", element: <p>Query list</p> },
          { path: "/queries/:queryId", element: <QueryDetail /> },
        ],
      },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
}

describe("QueryDetail - a query which can't be shown", () => {
  // In braces: a function returned by beforeEach (mockReset returns the mock) would be run as cleanup after each test
  beforeEach(() => {
    vi.mocked(fetchQuery).mockReset();
  });

  it("is reported as not found with the way back to the queries", async () => {
    vi.mocked(fetchQuery).mockRejectedValue(new HttpError("Failed to load the query (404 Not Found)", 404));
    renderDetail("/queries/missing-1");

    expect(await screen.findByRole("heading", { level: 1, name: "Query not found" })).toBeInTheDocument();
    expect(screen.getByText("missing-1")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to the queries" })).toHaveAttribute("href", "/queries");
    expect(document.querySelector(".layout-not-found-illustration svg")).toBeInTheDocument();
  });

  it("reports other failures with their reason instead of as not found", async () => {
    vi.mocked(fetchQuery).mockRejectedValue(new HttpError("Failed to load the query (403 Forbidden)", 403));
    renderDetail("/queries/secret-1");

    expect(await screen.findByRole("heading", { level: 1, name: "The query could not be loaded" })).toBeInTheDocument();
    expect(screen.getByText("Error 403")).toBeInTheDocument();
    expect(screen.getByText("Failed to load the query (403 Forbidden)")).toBeInTheDocument();
    // A refused request (4xx) shows the eagle - not the outage or the lost marmot
    expect(document.querySelector(".layout-not-found-illustration title")).toHaveTextContent("An eagle snatches a marmot");
  });

  it("explains a link to a new query without type", async () => {
    renderDetail("/queries/new-1?new=1");

    expect(await screen.findByRole("heading", { level: 1, name: "The query can't be created" })).toBeInTheDocument();
    expect(screen.getByText("No type is given to create the query for.")).toBeInTheDocument();
    expect(fetchQuery).not.toHaveBeenCalled();
  });
});

describe("QueryDetail - unsaved changes", () => {
  beforeEach(() => {
    loaded.types.data = new Map([
      [
        "https://example.org/Building",
        {
          identifier: "https://example.org/Building",
          name: "Building",
          properties: [{ identifier: "https://example.org/name", label: "Name", reverse: false, targetTypes: [] }],
        },
      ],
    ]);
  });
  afterEach(() => {
    loaded.types.data = {};
  });

  const newQueryPath = `/queries/new-2?new=1&type=${encodeURIComponent("https://example.org/Building")}`;

  it("leaves an unchanged query without asking", async () => {
    renderDetail(newQueryPath);
    fireEvent.click(await screen.findByRole("button", { name: "Queries" }));
    expect(await screen.findByText("Query list")).toBeInTheDocument();
  });

  it("asks before the query is left with unsaved changes - and stays", async () => {
    renderDetail(newQueryPath);
    fireEvent.click(await screen.findByRole("button", { name: "Add Name" }));
    fireEvent.click(screen.getByRole("button", { name: "Queries" }));

    expect(await screen.findByText("Leave with unsaved changes?")).toBeInTheDocument();
    expect(screen.getByText("The new query is not saved yet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.queryByText("Leave with unsaved changes?")).not.toBeInTheDocument();
    expect(screen.queryByText("Query list")).not.toBeInTheDocument();
  });

  it("discards the changes once confirmed", async () => {
    renderDetail(newQueryPath);
    fireEvent.click(await screen.findByRole("button", { name: "Add Name" }));
    fireEvent.click(screen.getByRole("button", { name: "Queries" }));
    fireEvent.click(await screen.findByRole("button", { name: "Discard and leave" }));
    expect(await screen.findByText("Query list")).toBeInTheDocument();
  });
});
