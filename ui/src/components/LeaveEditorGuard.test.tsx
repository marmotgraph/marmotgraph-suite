import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, Link, RouterProvider, useLocation } from "react-router-dom";
import LeaveEditorGuard from "./LeaveEditorGuard";
import { LeaveConfirmationProvider } from "../contexts/LeaveConfirmationContext";
import {
  UNSAVED_INSTANCES_STORAGE_KEY,
  UnsavedInstanceDraft,
  UnsavedInstancesProvider,
} from "../contexts/UnsavedInstancesContext";

const draft: UnsavedInstanceDraft = {
  instanceId: "inst-1",
  instanceName: "Headquarters",
  type: "Building",
  fieldValues: { name: "HQ" },
  updatedAt: 1,
};

function Page() {
  const { pathname } = useLocation();
  return (
    <>
      <p data-testid="path">{pathname}</p>
      <Link to="/editor/instances/inst-2">Other instance</Link>
      <Link to="/queries">Queries</Link>
    </>
  );
}

function renderGuard(drafts: UnsavedInstanceDraft[]) {
  sessionStorage.setItem(
    UNSAVED_INSTANCES_STORAGE_KEY,
    JSON.stringify(Object.fromEntries(drafts.map((item) => [item.instanceId, item]))),
  );
  const router = createMemoryRouter(
    [
      {
        path: "*",
        element: (
          <LeaveConfirmationProvider>
            <UnsavedInstancesProvider>
              <LeaveEditorGuard />
              <Page />
            </UnsavedInstancesProvider>
          </LeaveConfirmationProvider>
        ),
      },
    ],
    { initialEntries: ["/editor/instances/inst-1"] },
  );
  render(<RouterProvider router={router} />);
}

describe("LeaveEditorGuard", () => {
  afterEach(() => sessionStorage.clear());

  it("lets the user move within the editor", () => {
    renderGuard([draft]);
    fireEvent.click(screen.getByRole("link", { name: "Other instance" }));
    expect(screen.getByTestId("path")).toHaveTextContent("/editor/instances/inst-2");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("leaves the editor without asking if nothing is unsaved", () => {
    renderGuard([]);
    fireEvent.click(screen.getByRole("link", { name: "Queries" }));
    expect(screen.getByTestId("path")).toHaveTextContent("/queries");
  });

  it("asks before leaving the editor with unsaved changes - and stays", async () => {
    renderGuard([draft]);
    fireEvent.click(screen.getByRole("link", { name: "Queries" }));
    expect(await screen.findByText("Leave with unsaved changes?")).toBeInTheDocument();
    expect(screen.getByText("1 instance has unsaved changes.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("path")).toHaveTextContent("/editor/instances/inst-1");
  });

  it("leaves the editor once confirmed", async () => {
    renderGuard([draft]);
    fireEvent.click(screen.getByRole("link", { name: "Queries" }));
    fireEvent.click(await screen.findByRole("button", { name: "Leave editor" }));
    expect(await screen.findByText("/queries")).toBeInTheDocument();
  });

  it("asks the browser before the tab is closed with unsaved changes", () => {
    renderGuard([draft]);
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
});
