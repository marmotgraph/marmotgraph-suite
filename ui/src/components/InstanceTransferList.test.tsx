import React from "react";
import { vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import InstanceTransferList from "./InstanceTransferList";
import { LinkedInstance } from "../modules/editor/editorMockData";

const instances: LinkedInstance[] = ["A", "B", "C", "D", "E"].map((name) => ({
  instanceId: `id-${name}`,
  instanceName: `Instance ${name}`,
  type: "Building",
  space: "common",
}));

function checkbox(name: string) {
  return screen.getByRole("checkbox", {
    name: new RegExp(`Instance ${name}`),
  }) as HTMLInputElement;
}

/** Clicks the name of the instance (its label) - as users usually do */
function click(name: string, shiftKey = false) {
  const label = screen.getByText(`Instance ${name}`);
  fireEvent.mouseDown(label, { shiftKey });
  fireEvent.click(label, { shiftKey });
}

function renderList() {
  render(
    <InstanceTransferList
      instances={instances}
      availableInstances={instances}
      selectedIds={[]}
      onSelectedIdsChange={() => {}}
    />,
  );
}

describe("InstanceTransferList", () => {
  it("highlights the range between the last clicked and the shift-clicked instance", () => {
    renderList();

    click("B");
    click("D", true);

    expect(["A", "B", "C", "D", "E"].map((name) => checkbox(name).checked)).toEqual([
      false,
      true,
      true,
      true,
      false,
    ]);
  });

  it("removes the highlight from the range if the shift-clicked instance is highlighted", () => {
    renderList();

    click("A");
    click("E", true);
    click("B");
    click("D", true);

    expect(["A", "B", "C", "D", "E"].map((name) => checkbox(name).checked)).toEqual([
      true,
      false,
      false,
      false,
      true,
    ]);
  });

  it("toggles the instance when its checkbox is clicked", () => {
    renderList();

    fireEvent.click(checkbox("C"));
    expect(checkbox("C").checked).toBe(true);

    fireEvent.click(checkbox("C"));
    expect(checkbox("C").checked).toBe(false);
  });

  it("toggles a single instance without the shift key", () => {
    renderList();

    click("B");
    click("D");

    expect(["A", "B", "C", "D", "E"].map((name) => checkbox(name).checked)).toEqual([
      false,
      true,
      false,
      true,
      false,
    ]);
  });

  describe("locked instances", () => {
    const isLocked = (instance: LinkedInstance) => instance.instanceId === "id-B";

    function renderLocked(onSelectedIdsChange = vi.fn()) {
      render(
        <InstanceTransferList
          instances={instances}
          availableInstances={instances}
          selectedIds={["id-A", "id-B"]}
          onSelectedIdsChange={onSelectedIdsChange}
          ordered={false}
          isLocked={isLocked}
          lockedHint="Can't be edited"
        />,
      );
      return onSelectedIdsChange;
    }

    it("can't be highlighted and stay selected when all are removed", () => {
      const onSelectedIdsChange = renderLocked();

      click("B");
      expect(checkbox("B").checked).toBe(false);
      expect(checkbox("B").disabled).toBe(true);
      expect(screen.getByText("Can't be edited")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Remove all visible instances from selected list" }));

      expect(onSelectedIdsChange).toHaveBeenCalledWith(["id-B"]);
    });

    it("has no ordering if the order doesn't matter", () => {
      renderLocked();

      expect(screen.queryByRole("button", { name: "Move highlighted selected instances up" })).toBeNull();
      expect(screen.queryByText("1.")).toBeNull();
    });
  });

  it("moves a double-clicked instance to the other list", () => {
    const onSelectedIdsChange = vi.fn();
    render(
      <InstanceTransferList
        instances={instances}
        availableInstances={instances}
        selectedIds={["id-A"]}
        onSelectedIdsChange={onSelectedIdsChange}
      />,
    );

    fireEvent.doubleClick(screen.getByText("Instance C"));
    expect(onSelectedIdsChange).toHaveBeenLastCalledWith(["id-A", "id-C"]);

    fireEvent.doubleClick(screen.getByText("Instance A"));
    expect(onSelectedIdsChange).toHaveBeenLastCalledWith([]);
  });

  it("doesn't move a locked instance on a double click", () => {
    const onSelectedIdsChange = vi.fn();
    render(
      <InstanceTransferList
        instances={instances}
        availableInstances={instances}
        selectedIds={["id-A"]}
        onSelectedIdsChange={onSelectedIdsChange}
        isLocked={(instance) => instance.instanceId === "id-A"}
      />,
    );

    fireEvent.doubleClick(screen.getByText("Instance A"));
    expect(onSelectedIdsChange).not.toHaveBeenCalled();
  });
});
