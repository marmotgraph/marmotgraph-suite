import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import InstanceFieldControl from "./InstanceFieldControl";
import { InstanceField } from "../services/instances";

const field = { identifier: "https://example.org/unknown", label: "Unknown", kind: "UNSUPPORTED" } as InstanceField;

describe("InstanceFieldControl - unsupported fields", () => {
  it("removes the value by setting it to null", () => {
    const onChange = vi.fn();
    render(
      <InstanceFieldControl field={field} value={{ a: 1 }} onChange={onChange} isEditMode onInstanceClick={() => {}} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove value" }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("offers no removal without a value or outside of edit mode", () => {
    const { rerender } = render(
      <InstanceFieldControl field={field} value={null} onChange={() => {}} isEditMode onInstanceClick={() => {}} />,
    );
    expect(screen.queryByRole("button", { name: "Remove value" })).not.toBeInTheDocument();
    rerender(
      <InstanceFieldControl field={field} value={{ a: 1 }} onChange={() => {}} isEditMode={false} onInstanceClick={() => {}} />,
    );
    expect(screen.queryByRole("button", { name: "Remove value" })).not.toBeInTheDocument();
  });
});
