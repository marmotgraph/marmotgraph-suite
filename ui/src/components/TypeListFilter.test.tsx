import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import TypeListFilter from "./TypeListFilter";

vi.mock("../hooks/useTypes", () => ({
  useTypes: () => [
    { identifier: "https://openminds.om-i.org/types/Person", name: "Person", color: "#123456" },
    { identifier: "https://schema.org/Person", name: "Person" },
    { identifier: "https://openminds.om-i.org/types/Dataset", name: "Dataset" },
  ],
}));

describe("TypeListFilter", () => {
  it("shows each type with its color and its fully qualified identifier", () => {
    const { container } = render(<TypeListFilter onTypeSelect={() => {}} />);

    expect(screen.getByText("https://openminds.om-i.org/types/Person")).toBeInTheDocument();
    expect(screen.getByText("https://schema.org/Person")).toBeInTheDocument();
    const dots = container.querySelectorAll<HTMLElement>(".instance-filter-type-dot");
    expect(dots).toHaveLength(3);
    expect([...dots].map((d) => d.style.color)).toContain("rgb(18, 52, 86)");
  });

  it("finds a type by its identifier and selects it", () => {
    const onTypeSelect = vi.fn();
    render(<TypeListFilter onTypeSelect={onTypeSelect} />);

    fireEvent.change(screen.getByLabelText("Filter types"), { target: { value: "schema.org" } });
    const options = screen.getAllByRole("button");
    expect(options).toHaveLength(1);

    fireEvent.click(options[0]);
    expect(onTypeSelect).toHaveBeenCalledWith("https://schema.org/Person");
    expect(options[0]).toHaveAttribute("aria-pressed", "true");
  });
});
