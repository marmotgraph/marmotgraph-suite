import { describe, expect, it } from "vitest";
import type { UnsavedInstanceDraft } from "../contexts/UnsavedInstancesContext";
import { LinkedInstance } from "../modules/editor/editorMockData";
import { IDENTIFIER, InstanceDetail } from "../services/instances";
import {
  draftWithLinkTo,
  draftWithoutLinkTo,
  storedInstanceDraftWithLinkTo,
  storedInstanceDraftWithoutLinkTo,
  withLinkTo,
  withoutLinkTo,
} from "./incomingLinkDrafts";

const target: LinkedInstance = { instanceId: "rack-1", instanceName: "Rack 1", type: "Rack", space: "myspace" };
const other: LinkedInstance = { instanceId: "rack-2", instanceName: "Rack 2", type: "Rack", space: "myspace" };

describe("withLinkTo", () => {
  it("adds the target to a field linking to several instances", () => {
    expect(withLinkTo([other], target, true)).toEqual([other, target]);
    expect(withLinkTo(null, target, true)).toEqual([target]);
  });

  it("replaces the instance of a field linking to a single one", () => {
    expect(withLinkTo(other, target, false)).toEqual(target);
    expect(withLinkTo(undefined, target, false)).toEqual(target);
  });

  it("keeps the value if it links to the target already", () => {
    const value = [target, other];
    expect(withLinkTo(value, target, true)).toBe(value);
  });
});

describe("draftWithLinkTo", () => {
  const draft: UnsavedInstanceDraft = {
    instanceId: "device-1",
    instanceName: "Device 1",
    type: "Device",
    fieldValues: { "https://example.org/name": "Device 1", "https://example.org/racks": [other] },
    baseline: { "https://example.org/name": "Device", "https://example.org/racks": [other] },
    updatedAt: 1,
    changedFieldLabels: ["Name"],
    linkFieldLabels: { "https://example.org/racks": "Racks" },
  };

  it("links the field of the draft to the target as an unsaved change", () => {
    const changed = draftWithLinkTo(draft, "https://example.org/racks", "Racks", target, true);
    expect(changed.fieldValues["https://example.org/racks"]).toEqual([other, target]);
    expect(changed.fieldValues["https://example.org/name"]).toBe("Device 1");
    expect(changed.baseline).toBe(draft.baseline);
    expect(changed.changedFieldLabels).toEqual(["Name", "Racks"]);
    expect(changed.linkFieldLabels).toEqual({ "https://example.org/racks": "Racks" });
  });

  it("keeps the draft if it links to the target already", () => {
    const linked = { ...draft, fieldValues: { ...draft.fieldValues, "https://example.org/racks": [target] } };
    expect(draftWithLinkTo(linked, "https://example.org/racks", "Racks", target, true)).toBe(linked);
  });

  it("tells the link field of a new instance", () => {
    const created: UnsavedInstanceDraft = {
      instanceId: "device-2",
      instanceName: "Device 2",
      type: "Device",
      typeIdentifier: "https://example.org/types/Device",
      fieldValues: { "https://example.org/name": "Device 2" },
      updatedAt: 1,
      isNew: true,
    };
    const changed = draftWithLinkTo(created, "https://example.org/rack", "Rack", target, false);
    expect(changed.fieldValues["https://example.org/rack"]).toEqual(target);
    expect(changed.linkFieldLabels).toEqual({ "https://example.org/rack": "Rack" });
    expect(changed.isNew).toBe(true);
  });
});

describe("storedInstanceDraftWithLinkTo", () => {
  const stored: InstanceDetail = {
    instanceId: "device-1",
    type: "Device",
    typeIdentifier: "https://example.org/types/Device",
    typeColor: "#ff9800",
    instanceName: "Device 1",
    space: "myspace",
    permissions: "Edit",
    releaseStatus: "in progress",
    identifiers: ["https://example.org/device-1"],
    fields: [
      { identifier: "https://example.org/name", label: "Name", kind: "TEXT", value: "Device 1", required: true, readOnly: false },
      { identifier: "https://example.org/rack", label: "Rack", kind: "LINK", value: other, required: false, readOnly: false },
      { identifier: "https://example.org/spare", label: "Spare", kind: "LINKS", required: false, readOnly: true },
    ],
  };

  it("is the stored values with the field linking to the target", () => {
    const draft = storedInstanceDraftWithLinkTo(stored, "https://example.org/rack", target);
    expect(draft).toMatchObject({
      instanceId: "device-1",
      instanceName: "Device 1",
      type: "Device",
      typeColor: "#ff9800",
      changedFieldLabels: ["Rack"],
      linkFieldLabels: { "https://example.org/rack": "Rack", "https://example.org/spare": "Spare" },
    });
    expect(draft?.baseline).toEqual({
      "https://example.org/name": "Device 1",
      "https://example.org/rack": other,
      "https://example.org/spare": null,
      [IDENTIFIER]: ["https://example.org/device-1"],
    });
    expect(draft?.fieldValues).toEqual({ ...draft?.baseline, "https://example.org/rack": target });
  });

  it("changes nothing if the instance links to the target already", () => {
    const linked = {
      ...stored,
      fields: stored.fields?.map((field) => (field.kind === "LINK" ? { ...field, value: target } : field)),
    };
    expect(storedInstanceDraftWithLinkTo(linked, "https://example.org/rack", target)?.changedFieldLabels).toEqual([]);
  });

  it("is undefined for a field the instance can't link to the target by", () => {
    expect(storedInstanceDraftWithLinkTo(stored, "https://example.org/name", target)).toBeUndefined();
    expect(storedInstanceDraftWithLinkTo(stored, "https://example.org/spare", target)).toBeUndefined();
    expect(storedInstanceDraftWithLinkTo(stored, "https://example.org/unknown", target)).toBeUndefined();
  });
});

describe("withoutLinkTo", () => {
  it("removes the instance from a field linking to several instances", () => {
    expect(withoutLinkTo([other, target], "rack-1")).toEqual([other]);
  });

  it("clears a field linking to the instance only", () => {
    expect(withoutLinkTo(target, "rack-1")).toBeNull();
  });

  it("removes an unresolved link pointing to the instance by an IRI", () => {
    const unresolved = { ...target, instanceId: "https://kg.example.org/instances/rack-1", linkStatus: "unresolved" as const };
    expect(withoutLinkTo([unresolved, other], "rack-1")).toEqual([other]);
  });

  it("keeps the value if it doesn't link to the instance", () => {
    const value = [other];
    expect(withoutLinkTo(value, "rack-1")).toBe(value);
  });
});

describe("draftWithoutLinkTo", () => {
  const baseline = { "https://example.org/name": "Device 1", "https://example.org/racks": [other, target] };

  it("removes the link as an unsaved change", () => {
    const draft: UnsavedInstanceDraft = {
      instanceId: "device-1",
      instanceName: "Device 1",
      type: "Device",
      fieldValues: { ...baseline, "https://example.org/name": "Device 1b" },
      baseline,
      updatedAt: 1,
      changedFieldLabels: ["Name"],
    };
    const changed = draftWithoutLinkTo(draft, "https://example.org/racks", "Racks", "rack-1");
    expect(changed?.fieldValues["https://example.org/racks"]).toEqual([other]);
    expect(changed?.changedFieldLabels).toEqual(["Name", "Racks"]);
  });

  it("takes back a link added before - the field is unchanged again", () => {
    const draft: UnsavedInstanceDraft = {
      instanceId: "device-1",
      instanceName: "Device 1",
      type: "Device",
      fieldValues: { "https://example.org/name": "Device 1b", "https://example.org/racks": [other, target] },
      baseline: { "https://example.org/name": "Device 1", "https://example.org/racks": [other] },
      updatedAt: 1,
      changedFieldLabels: ["Name", "Racks"],
    };
    expect(draftWithoutLinkTo(draft, "https://example.org/racks", "Racks", "rack-1")?.changedFieldLabels).toEqual(["Name"]);
  });

  it("is null if the draft of a stored instance has no changes left", () => {
    const draft: UnsavedInstanceDraft = {
      instanceId: "device-1",
      instanceName: "Device 1",
      type: "Device",
      fieldValues: { ...baseline, "https://example.org/racks": [other, target] },
      baseline: { ...baseline, "https://example.org/racks": [other] },
      updatedAt: 1,
      changedFieldLabels: ["Racks"],
    };
    expect(draftWithoutLinkTo(draft, "https://example.org/racks", "Racks", "rack-1")).toBeNull();
  });

  it("keeps a new instance without the link", () => {
    const draft: UnsavedInstanceDraft = {
      instanceId: "device-2",
      instanceName: "Device 2",
      type: "Device",
      fieldValues: { "https://example.org/rack": target },
      updatedAt: 1,
      isNew: true,
    };
    expect(draftWithoutLinkTo(draft, "https://example.org/rack", "Rack", "rack-1")?.fieldValues).toEqual({
      "https://example.org/rack": null,
    });
  });
});

describe("storedInstanceDraftWithoutLinkTo", () => {
  const stored: InstanceDetail = {
    instanceId: "device-1",
    type: "Device",
    instanceName: "Device 1",
    space: "myspace",
    permissions: "Edit",
    releaseStatus: "in progress",
    fields: [
      { identifier: "https://example.org/racks", label: "Racks", kind: "LINKS", value: [other, target], required: false, readOnly: false },
      { identifier: "https://example.org/spare", label: "Spare", kind: "LINK", value: target, required: false, readOnly: true },
    ],
  };

  it("is the stored values without the link", () => {
    const draft = storedInstanceDraftWithoutLinkTo(stored, "https://example.org/racks", "rack-1");
    expect(draft?.fieldValues["https://example.org/racks"]).toEqual([other]);
    expect(draft?.baseline?.["https://example.org/racks"]).toEqual([other, target]);
    expect(draft?.changedFieldLabels).toEqual(["Racks"]);
  });

  it("is undefined for a field which can't be edited", () => {
    expect(storedInstanceDraftWithoutLinkTo(stored, "https://example.org/spare", "rack-1")).toBeUndefined();
  });
});
