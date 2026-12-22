import { UnsavedInstanceDraft } from "../contexts/UnsavedInstancesContext";
import { LinkedInstance } from "../modules/editor/editorMockData";
import { InstanceDetail } from "../services/instances";
import { outgoingLinksWithDrafts, resolveLinkFromDraft, withClientLinks, withDraftChanges } from "./outgoingDraftLinks";

const NEW_ID = "9f1c2d3e-0000-4000-8000-000000000001";

const newDraft: UnsavedInstanceDraft = {
  instanceId: NEW_ID,
  instanceName: "Jane Doe",
  type: "Person",
  fieldValues: {},
  updatedAt: 1,
  isNew: true,
  typeIdentifier: "https://schema.org/Person",
  space: "myspace",
  typeColor: "#123456",
};

const newLinked: LinkedInstance = {
  instanceId: NEW_ID,
  instanceName: "Jane Doe",
  type: "Person",
  space: "myspace",
  isDraft: true,
  isNew: true,
};

const stored: LinkedInstance = {
  instanceId: "stored-1",
  instanceName: "John Roe",
  type: "Person",
  space: "common",
  fieldLabel: "Authors",
  linkStatus: "resolved",
};

const unresolved = (identifier: string): LinkedInstance => ({
  instanceId: identifier,
  instanceName: identifier,
  type: "",
  space: "",
  fieldLabel: "Authors",
  linkStatus: "unresolved",
});

const drafts = (...list: UnsavedInstanceDraft[]) => (id: string) =>
  list.find((draft) => draft.instanceId === id);

describe("outgoingLinksWithDrafts", () => {
  it("adds a new instance linked in the form - flagged as new", () => {
    const links = outgoingLinksWithDrafts(
      [stored],
      [{ label: "Authors", kind: "LINKS", value: [stored, newLinked] }],
      drafts(newDraft),
    );
    expect(links).toHaveLength(2);
    expect(links[1]).toMatchObject({
      instanceId: NEW_ID,
      instanceName: "Jane Doe",
      type: "Person",
      fieldLabel: "Authors",
      linkStatus: "resolved",
      isDraft: true,
      isNew: true,
    });
  });

  it("resolves an unknown connection to an unsaved instance and keeps it new", () => {
    for (const identifier of [NEW_ID, `https://kg.example.org/instances/${NEW_ID}`]) {
      const links = outgoingLinksWithDrafts(
        [{ instanceId: identifier, instanceName: identifier, type: "", space: "", fieldLabel: "Authors", linkStatus: "unresolved" }],
        [{ label: "Authors", kind: "LINKS", value: [newLinked] }],
        drafts(newDraft),
      );
      expect(links).toHaveLength(1);
      expect(links[0]).toMatchObject({
        instanceId: NEW_ID,
        instanceName: "Jane Doe",
        type: "Person",
        fieldLabel: "Authors",
        linkStatus: "resolved",
        isNew: true,
      });
    }
  });

  it("resolves from the form once the linked instance was saved - without the new flag", () => {
    const links = outgoingLinksWithDrafts(
      [{ instanceId: NEW_ID, instanceName: NEW_ID, type: "", space: "", fieldLabel: "Authors", linkStatus: "unresolved" }],
      [{ label: "Authors", kind: "LINKS", value: [newLinked] }],
      drafts(),
    );
    expect(links[0]).toMatchObject({ instanceName: "Jane Doe", linkStatus: "resolved" });
    expect(links[0].isNew).toBeUndefined();
  });

  it("keeps links unknown on the client as they are", () => {
    const unknown: LinkedInstance = {
      instanceId: "https://example.org/unknown",
      instanceName: "https://example.org/unknown",
      type: "",
      space: "",
      fieldLabel: "Authors",
      linkStatus: "unresolved",
    };
    const links = outgoingLinksWithDrafts(
      [stored, unknown],
      [{ label: "Authors", kind: "LINKS", value: [stored] }],
      drafts(newDraft),
    );
    expect(links).toEqual([stored, unknown]);
  });

  it("adds a saved instance linked in the form but not saved with the instance yet", () => {
    const added: LinkedInstance = { instanceId: "stored-2", instanceName: "Rack 2", type: "Rack", typeColor: "#abcdef", space: "common" };
    const links = outgoingLinksWithDrafts(
      [stored],
      [
        { label: "Authors", kind: "LINKS", value: [stored] },
        { label: "Rack", kind: "LINK", value: added },
      ],
      drafts(),
    );
    expect(links).toHaveLength(2);
    expect(links[1]).toMatchObject({
      instanceId: "stored-2",
      instanceName: "Rack 2",
      type: "Rack",
      typeColor: "#abcdef",
      fieldLabel: "Rack",
      linkStatus: "resolved",
    });
    expect(links[1].isNew).toBeUndefined();
  });

  it("shows the unsaved changes of a saved instance linked in the form", () => {
    const added: LinkedInstance = { instanceId: "stored-2", instanceName: "Rack 2", type: "Rack", space: "common" };
    const edited: UnsavedInstanceDraft = { instanceId: "stored-2", instanceName: "Rack 2b", type: "Rack", fieldValues: {}, updatedAt: 1 };
    const [link] = outgoingLinksWithDrafts([], [{ label: "Rack", kind: "LINK", value: added }], drafts(edited));
    expect(link).toMatchObject({ instanceName: "Rack 2b", isDraft: true, isNew: false });
  });

  it("leaves out the links removed in the form", () => {
    const other: LinkedInstance = { ...stored, instanceId: "stored-3", instanceName: "Max Moe" };
    const links = outgoingLinksWithDrafts(
      [stored, other],
      [{ label: "Authors", kind: "LINKS", value: [other] }],
      drafts(),
    );
    expect(links.map((link) => link.instanceId)).toEqual(["stored-3"]);
  });

  it("keeps the links of fields which are not in the form", () => {
    expect(outgoingLinksWithDrafts([stored], [{ label: "Rack", kind: "LINK", value: null }], drafts())).toEqual([stored]);
  });

  it("ignores unresolved values of the form - the draft names the link", () => {
    const links = outgoingLinksWithDrafts(
      [unresolved(NEW_ID)],
      [{ label: "Authors", kind: "LINKS", value: [unresolved(NEW_ID)] }],
      drafts(newDraft),
    );
    expect(links[0]).toMatchObject({ instanceName: "Jane Doe", typeColor: "#123456", isNew: true });
  });
});

describe("resolveLinkFromDraft", () => {
  it("shows an unknown connection to an unsaved instance by its draft", () => {
    expect(resolveLinkFromDraft(unresolved(`https://kg.example.org/instances/${NEW_ID}`), drafts(newDraft))).toMatchObject({
      instanceId: NEW_ID,
      instanceName: "Jane Doe",
      type: "Person",
      typeColor: "#123456",
      linkStatus: "resolved",
      isNew: true,
    });
  });

  it("keeps other links as they are", () => {
    expect(resolveLinkFromDraft(stored, drafts(newDraft))).toBe(stored);
    const unknown = unresolved("https://example.org/unknown");
    expect(resolveLinkFromDraft(unknown, drafts(newDraft))).toBe(unknown);
  });
});

describe("withClientLinks", () => {
  const instance = (value: unknown, kind: "LINK" | "LINKS" = "LINKS"): InstanceDetail => ({
    instanceId: "parent",
    type: "Book",
    instanceName: "A book",
    space: "myspace",
    permissions: "",
    releaseStatus: "in progress",
    fields: [{ identifier: "authors", label: "Authors", kind, value, required: false, readOnly: false }],
  });

  it("takes the saved values for links the backend could not resolve - without the draft flags", () => {
    const patched = withClientLinks(instance([stored, unresolved(NEW_ID)]), {
      authors: [stored, { ...newLinked, typeColor: "#123456" }],
    });
    const value = patched.fields![0].value as LinkedInstance[];
    expect(value[0]).toBe(stored);
    expect(value[1]).toMatchObject({ instanceId: NEW_ID, instanceName: "Jane Doe", typeColor: "#123456", linkStatus: "resolved" });
    expect(value[1].isNew).toBeUndefined();
    expect(value[1].isDraft).toBeUndefined();
  });

  it("patches a single link", () => {
    const patched = withClientLinks(instance(unresolved(NEW_ID), "LINK"), { authors: newLinked });
    expect(patched.fields![0].value).toMatchObject({ instanceName: "Jane Doe", linkStatus: "resolved" });
  });

  it("returns the stored instance if there is nothing to resolve", () => {
    const stored_ = instance([stored]);
    expect(withClientLinks(stored_, { authors: [stored] })).toBe(stored_);
  });
});

describe("withDraftChanges", () => {
  const changedDraft: UnsavedInstanceDraft = {
    instanceId: "stored-1",
    instanceName: "John Roe (edited)",
    type: "Person",
    fieldValues: {},
    updatedAt: 1,
    moveToSpace: "otherspace",
  };

  it("shows the unsaved changes of a saved instance - flagged as draft", () => {
    expect(withDraftChanges(stored, changedDraft)).toEqual({
      ...stored,
      instanceName: "John Roe (edited)",
      space: "otherspace",
      isDraft: true,
      isNew: false,
    });
  });

  it("applies to the outgoing links and the field values", () => {
    const getDraft = drafts(changedDraft);
    expect(outgoingLinksWithDrafts([stored], [], getDraft)[0]).toMatchObject({ instanceName: "John Roe (edited)", isDraft: true });
    expect(resolveLinkFromDraft(stored, getDraft)).toMatchObject({ instanceName: "John Roe (edited)", isDraft: true });
  });

  it("shows the edited name of a new instance - still flagged as new", () => {
    expect(withDraftChanges(newLinked, { ...newDraft, instanceName: "Jane Smith" })).toMatchObject({
      instanceName: "Jane Smith",
      space: "myspace",
      isDraft: true,
      isNew: true,
    });
    expect(resolveLinkFromDraft(newLinked, drafts({ ...newDraft, instanceName: "Jane Smith" })).instanceName).toBe("Jane Smith");
  });

  it("leaves links without changes and restricted ones as they are", () => {
    expect(withDraftChanges(stored, undefined)).toBe(stored);
    const restricted: LinkedInstance = { ...stored, linkStatus: "restricted" };
    expect(withDraftChanges(restricted, changedDraft)).toBe(restricted);
  });
});
