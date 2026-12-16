import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import LinkedInstancesCreatePanel from "./LinkedInstancesCreatePanel";
import { useQuerySpaces } from "../modules/query-builder/useQueryBuilderData";
import type { QuerySpace } from "../services/queries";

vi.mock("../modules/query-builder/useQueryBuilderData", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useQuerySpaces: vi.fn(),
}));

function space(identifier: string, canCreate: boolean, isPrivate = false): QuerySpace {
  // Editing doesn't imply creating - only the latter counts here
  return { identifier, isPrivate, canCreate, canWrite: true, canDelete: false };
}

const SPACES = [space("private-1", true, true), space("creatable", true), space("readonly", false)];

function renderPanel(defaultSpace = "") {
  const onCreate = vi.fn();
  render(<LinkedInstancesCreatePanel allowedTypes={["Device"]} defaultSpace={defaultSpace} onCreate={onCreate} />);
  return onCreate;
}

const spaceToggle = () => screen.getByRole("button", { name: "Space for new instance", hidden: true });

function spaceOptions() {
  fireEvent.click(spaceToggle());
  return within(screen.getByLabelText("Space for new instance options")).queryAllByRole("button", { hidden: true });
}

describe("LinkedInstancesCreatePanel", () => {
  it("offers only the spaces the user can create instances in", () => {
    vi.mocked(useQuerySpaces).mockReturnValue({ data: SPACES });
    renderPanel();

    expect(spaceOptions().map((option) => option.textContent)).toEqual(["My private space", "creatable"]);
  });

  it("starts with the space of the parent if the user can create instances in it", () => {
    vi.mocked(useQuerySpaces).mockReturnValue({ data: SPACES });
    renderPanel("creatable");

    expect(spaceToggle()).toHaveTextContent("creatable");
  });

  it("falls back to the private space if the user can't create instances in the space of the parent", () => {
    vi.mocked(useQuerySpaces).mockReturnValue({ data: SPACES });
    renderPanel("readonly");

    expect(spaceToggle()).toHaveTextContent("My private space");
  });

  it("creates the instances in the chosen space", () => {
    vi.mocked(useQuerySpaces).mockReturnValue({ data: SPACES });
    const onCreate = renderPanel();

    fireEvent.click(spaceOptions()[1]);
    expect(spaceToggle()).toHaveTextContent("creatable");
    fireEvent.change(screen.getByPlaceholderText("e.g. Blade-Rack-A1"), { target: { value: "Blade" } });
    fireEvent.click(screen.getByRole("button", { name: "Create & add", hidden: true }));

    expect(onCreate.mock.calls[0][0][0]).toMatchObject({ instanceName: "Blade", space: "creatable" });
  });

  it("creates exactly one instance without a quantity in single mode and closes the form", () => {
    vi.mocked(useQuerySpaces).mockReturnValue({ data: SPACES });
    const onCreate = vi.fn();
    render(<LinkedInstancesCreatePanel allowedTypes={["Device"]} defaultSpace="" single onCreate={onCreate} />);
    const toggle = screen.getByRole("button", { name: "Create new instance" });
    fireEvent.click(toggle);

    expect(screen.queryByText("Qty")).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("e.g. Blade-Rack-A1"), { target: { value: "Blade" } });
    fireEvent.click(screen.getByRole("button", { name: "Create & select", hidden: true }));

    expect(onCreate.mock.calls[0][0]).toHaveLength(1);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("searches the spaces by the name shown", () => {
    vi.mocked(useQuerySpaces).mockReturnValue({ data: SPACES });
    renderPanel();

    spaceOptions();
    fireEvent.change(screen.getByLabelText("Search space for new instance"), { target: { value: "private" } });

    expect(within(screen.getByLabelText("Space for new instance options")).getAllByRole("button", { hidden: true })
      .map((option) => option.textContent)).toEqual(["My private space"]);
  });

  it("lets the quantity be cleared and retyped without clamping it", () => {
    vi.mocked(useQuerySpaces).mockReturnValue({ data: SPACES });
    const onCreate = renderPanel();
    const quantity = screen.getByRole<HTMLInputElement>("spinbutton", { hidden: true });

    fireEvent.change(quantity, { target: { value: "" } });
    expect(quantity.value).toBe("");
    fireEvent.change(quantity, { target: { value: "120" } });
    expect(quantity.value).toBe("120");
    fireEvent.change(screen.getByPlaceholderText("e.g. Blade-Rack-A"), { target: { value: "Blade" } });
    fireEvent.click(screen.getByRole("button", { name: "Create & add (120)", hidden: true }));

    expect(onCreate.mock.calls[0][0]).toHaveLength(120);
  });

  it("refuses an invalid quantity instead of correcting it", () => {
    vi.mocked(useQuerySpaces).mockReturnValue({ data: SPACES });
    renderPanel();
    const quantity = screen.getByRole<HTMLInputElement>("spinbutton", { hidden: true });

    fireEvent.change(screen.getByPlaceholderText("e.g. Blade-Rack-A1"), { target: { value: "Blade" } });
    fireEvent.change(quantity, { target: { value: "5000" } });

    expect(quantity.value).toBe("5000");
    expect(screen.getByText("The quantity has to be between 1 and 1000")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create & add", hidden: true })).toBeDisabled();
  });

  it("resets an empty quantity to 1 when leaving the field", () => {
    vi.mocked(useQuerySpaces).mockReturnValue({ data: SPACES });
    renderPanel();
    const quantity = screen.getByRole<HTMLInputElement>("spinbutton", { hidden: true });

    fireEvent.change(quantity, { target: { value: "" } });
    fireEvent.blur(quantity);

    expect(quantity.value).toBe("1");
  });

  it.each([
    ["while loading", {}, "Loading spaces..."],
    ["if loading failed", { error: "Failed" }, "Could not load the spaces"],
    ["if there is no space to create in", { data: [space("readonly", false)] }, "No spaces you can create in"],
  ])("can't create %s", (_, loaded, text) => {
    vi.mocked(useQuerySpaces).mockReturnValue(loaded);
    renderPanel();

    expect(spaceToggle()).toBeDisabled();
    expect(spaceToggle()).toHaveTextContent(text);
    fireEvent.change(screen.getByPlaceholderText("e.g. Blade-Rack-A1"), { target: { value: "Blade" } });
    expect(screen.getByRole("button", { name: "Create & add", hidden: true })).toBeDisabled();
  });
});
