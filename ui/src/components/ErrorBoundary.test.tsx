import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { vi } from "vitest";
import ErrorBoundary, { RootErrorBoundary } from "./ErrorBoundary";
import { clientErrorCommit, reportClientError } from "../services/clientErrors";

vi.mock("../services/clientErrors", async (original) => ({
  ...(await original<object>()),
  reportClientError: vi.fn(),
  clientErrorCommit: vi.fn(),
}));

function Broken(): React.ReactNode {
  throw new TypeError("can't access property \"endsWith\", t is undefined");
}

function GoElsewhere() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate("/elsewhere")}>
      Elsewhere
    </button>
  );
}

function renderAt(path: string) {
  return render(
    <RootErrorBoundary>
      <MemoryRouter initialEntries={[path]}>
        <GoElsewhere />
        <ErrorBoundary>
          <Routes>
            <Route path="/broken" element={<Broken />} />
            <Route path="/elsewhere" element={<p>Working page</p>} />
          </Routes>
        </ErrorBoundary>
      </MemoryRouter>
    </RootErrorBoundary>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(reportClientError).mockResolvedValue("a54449b1ff1e");
  vi.mocked(clientErrorCommit).mockReturnValue("b0b6cbe");
  // React logs the caught errors - expected here
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ErrorBoundary", () => {
  it("shows the error page instead of the page and reports the error", async () => {
    renderAt("/broken");

    expect(screen.getByRole("heading", { name: "Something went wrong" })).toBeInTheDocument();
    // The layout around (here the navigation) stays
    expect(screen.getByRole("button", { name: "Elsewhere" })).toBeInTheDocument();
    expect(await screen.findByText("a54449b1ff1e")).toBeInTheDocument();
    expect(screen.getByText(/The problem has been reported\. If it happens again, please contact support and mention the reference/)).toBeInTheDocument();
    expect(reportClientError).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "render",
        message: "TypeError: can't access property \"endsWith\", t is undefined",
        commit: "b0b6cbe",
        componentStack: expect.stringContaining("Broken"),
      }),
    );
  });

  it("copies the error details to contact support with", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderAt("/broken");
    await screen.findByText("a54449b1ff1e");

    fireEvent.click(screen.getByRole("button", { name: "Copy error details" }));

    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(writeText.mock.calls[0][0]).toContain("Reference: a54449b1ff1e");
    expect(writeText.mock.calls[0][0]).toContain("Version: b0b6cbe");
  });

  it("shows the error page without an id if the error can't be reported", async () => {
    vi.mocked(reportClientError).mockResolvedValue(undefined);
    renderAt("/broken");

    await waitFor(() => expect(reportClientError).toHaveBeenCalled());
    expect(screen.getByRole("heading", { name: "Something went wrong" })).toBeInTheDocument();
    expect(screen.getByText("If it happens again, please contact support with the error details.")).toBeInTheDocument();
    expect(screen.queryByText(/has been reported/)).not.toBeInTheDocument();
  });

  it("resets when the user navigates elsewhere", async () => {
    renderAt("/broken");
    await screen.findByText("a54449b1ff1e");

    fireEvent.click(screen.getByRole("button", { name: "Elsewhere" }));

    expect(await screen.findByText("Working page")).toBeInTheDocument();
  });
});

describe("RootErrorBoundary", () => {
  it("shows the error page if anything around the pages fails - without depending on the router", async () => {
    render(
      <RootErrorBoundary>
        <Broken />
      </RootErrorBoundary>,
    );

    expect(screen.getByRole("heading", { name: "Something went wrong" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to the suite" })).toHaveAttribute("href", "/");
    expect(await screen.findByText("a54449b1ff1e")).toBeInTheDocument();
  });

  it("reports the rejected promises nobody handles", async () => {
    renderAt("/elsewhere");

    const event = new Event("unhandledrejection") as PromiseRejectionEvent;
    Object.defineProperty(event, "reason", { value: new Error("Failed to save") });
    act(() => {
      window.dispatchEvent(event);
    });

    await waitFor(() =>
      expect(reportClientError).toHaveBeenCalledWith(expect.objectContaining({ source: "unhandledrejection", message: "Error: Failed to save" })),
    );
    expect(screen.getByText("Working page")).toBeInTheDocument();
  });
});
