import React from "react";
import { act, renderHook } from "@testing-library/react";
import { UnsavedInstancesProvider, useUnsavedInstances } from "./UnsavedInstancesContext";

const source = { instanceId: "book-id", instanceName: "A book", type: "Book", space: "myspace" };
const link = (targetId: string) => ({ source, property: "author", label: "Authors", targetId });

describe("UnsavedInstancesContext - links of saved instances", () => {
  beforeEach(() => sessionStorage.clear());

  const setup = () =>
    renderHook(() => useUnsavedInstances(), {
      wrapper: ({ children }) => <UnsavedInstancesProvider>{children}</UnsavedInstancesProvider>,
    });

  it("records links to unsaved new instances only - replacing those recorded before", () => {
    const { result } = setup();
    act(() =>
      result.current.upsertDraft({
        instanceId: "new-id",
        instanceName: "Jane",
        type: "Person",
        fieldValues: {},
        updatedAt: 1,
        isNew: true,
      }),
    );
    act(() => result.current.recordSavedLinks("book-id", [link("new-id"), link("stored-id")]));
    expect(result.current.linkedFrom).toEqual({
      "new-id": [{ source, property: "author", label: "Authors" }],
    });

    act(() => result.current.recordSavedLinks("book-id", []));
    expect(result.current.linkedFrom).toEqual({});
  });

  it("drops the links once the linked instance is saved or discarded", () => {
    const { result } = setup();
    act(() =>
      result.current.upsertDraft({
        instanceId: "new-id",
        instanceName: "Jane",
        type: "Person",
        fieldValues: {},
        updatedAt: 1,
        isNew: true,
      }),
    );
    act(() => result.current.recordSavedLinks("book-id", [link("new-id")]));
    act(() => result.current.removeDraft("new-id"));
    expect(result.current.linkedFrom).toEqual({});
  });
});
