import { UnsavedInstanceDraft } from "../contexts/UnsavedInstancesContext";
import { IncomingLinks } from "../services/instances";
import {
  ClientIncomingLink,
  clientIncomingLinks,
  clientOutgoingLinks,
  incomingLinksWithDraftChanges,
  mergeIncomingLinks,
  savedDraftLinks,
} from "./clientIncomingLinks";

const TARGET = "target-id";
const AUTHORS = "https://schema.org/author";

const parentDraft: UnsavedInstanceDraft = {
  instanceId: "book-id",
  instanceName: "A book",
  type: "Book",
  typeIdentifier: "https://schema.org/Book",
  typeColor: "#abcdef",
  space: "myspace",
  fieldValues: {
    [AUTHORS]: [{ instanceId: TARGET, instanceName: "Jane", type: "Person", space: "myspace" }],
    "https://schema.org/name": "A book",
  },
  linkFieldLabels: { [AUTHORS]: "Authors" },
  updatedAt: 1,
  isNew: true,
};

const savedParent: ClientIncomingLink = {
  source: { instanceId: "article-id", instanceName: "An article", type: "Article", space: "common" },
  property: AUTHORS,
  label: "Authors",
};

describe("clientOutgoingLinks", () => {
  it("lists the links of the link fields", () => {
    expect(clientOutgoingLinks({ ...savedParent.source }, parentDraft.fieldValues, parentDraft.linkFieldLabels)).toEqual([
      { source: savedParent.source, property: AUTHORS, label: "Authors", targetId: TARGET },
    ]);
  });

  it("falls back to any linking value - labeled by the last segment of the property", () => {
    expect(clientOutgoingLinks(savedParent.source, parentDraft.fieldValues)).toEqual([
      { source: savedParent.source, property: AUTHORS, label: "author", targetId: TARGET },
    ]);
  });
});

describe("clientIncomingLinks", () => {
  it("takes the links of the drafts - flagged as drafts", () => {
    expect(clientIncomingLinks(TARGET, [parentDraft])).toEqual([
      {
        source: {
          instanceId: "book-id",
          instanceName: "A book",
          type: "Book",
          typeIdentifier: "https://schema.org/Book",
          typeColor: "#abcdef",
          space: "myspace",
          isDraft: true,
          isNew: true,
        },
        property: AUTHORS,
        label: "Authors",
      },
    ]);
  });

  it("adds the recorded links of saved instances - unless they have a draft again", () => {
    expect(clientIncomingLinks(TARGET, [], [savedParent])).toEqual([savedParent]);
    const editedAgain = { ...parentDraft, instanceId: "article-id", fieldValues: {} };
    expect(clientIncomingLinks(TARGET, [editedAgain], [savedParent])).toEqual([]);
  });

  it("ignores the instance itself and drafts linking elsewhere", () => {
    expect(clientIncomingLinks("book-id", [parentDraft])).toEqual([]);
    expect(clientIncomingLinks("other-id", [parentDraft])).toEqual([]);
  });
});

describe("mergeIncomingLinks", () => {
  const loaded: IncomingLinks[] = [
    {
      property: AUTHORS,
      label: "Is author of",
      types: [
        {
          typeIdentifier: "https://schema.org/Article",
          type: "Article",
          links: [{ instanceId: "stored-article", instanceName: "Stored", space: "common" }],
          total: 7,
          nextMarker: "m",
        },
      ],
    },
  ];

  it("returns the loaded links as they are without client links", () => {
    expect(mergeIncomingLinks(loaded, [])).toBe(loaded);
  });

  it("adds to the group of the property and type - counting it", () => {
    const merged = mergeIncomingLinks(loaded, [savedParent]);
    expect(merged[0].label).toBe("Is author of");
    expect(merged[0].types[0].links.map((link) => link.instanceId)).toEqual(["stored-article", "article-id"]);
    expect(merged[0].types[0].total).toBe(8);
    // The loaded links are not changed
    expect(loaded[0].types[0].links).toHaveLength(1);
  });

  it("creates groups for unknown properties and types - and flags drafts", () => {
    const merged = mergeIncomingLinks([], clientIncomingLinks(TARGET, [parentDraft]));
    expect(merged).toEqual([
      {
        property: AUTHORS,
        label: "Authors",
        types: [
          {
            typeIdentifier: "https://schema.org/Book",
            type: "Book",
            typeColor: "#abcdef",
            links: [
              {
                instanceId: "book-id",
                instanceName: "A book",
                space: "myspace",
                linkStatus: "resolved",
                hasDirectLinks: true,
                isDraft: true,
                isNew: true,
              },
            ],
          },
        ],
      },
    ]);
  });

  it("does not repeat a listed link", () => {
    const merged = mergeIncomingLinks(loaded, [savedParent, savedParent]);
    expect(merged[0].types[0].links).toHaveLength(2);
  });
});

describe("savedDraftLinks", () => {
  it("lists the links of the saved draft - no longer as drafts", () => {
    const [link] = savedDraftLinks(parentDraft);
    expect(link.targetId).toBe(TARGET);
    expect(link.source.isDraft).toBeUndefined();
    expect(link.source.isNew).toBeUndefined();
  });

  it("has none for a raw draft", () => {
    expect(savedDraftLinks({ ...parentDraft, rawJson: "{}" })).toEqual([]);
  });
});

describe("incomingLinksWithDraftChanges", () => {
  const loaded: IncomingLinks[] = [
    {
      property: AUTHORS,
      label: "Is author of",
      types: [
        {
          typeIdentifier: "https://schema.org/Article",
          type: "Article",
          links: [
            { instanceId: "a1", instanceName: "First", space: "common" },
            { instanceId: "a2", instanceName: "Second", space: "common" },
          ],
          total: 2,
        },
      ],
    },
  ];
  const draft = (instanceId: string, fieldValues: Record<string, unknown>): UnsavedInstanceDraft => ({
    instanceId,
    instanceName: "First (edited)",
    type: "Article",
    fieldValues,
    updatedAt: 1,
  });
  const linkingTarget = { [AUTHORS]: [{ instanceId: TARGET, instanceName: "Jane", type: "Person", space: "" }] };

  it("shows the unsaved changes of the linking instance - flagged as draft", () => {
    const getDraft = (id: string) => (id === "a1" ? draft("a1", linkingTarget) : undefined);
    const [first, second] = incomingLinksWithDraftChanges(TARGET, loaded, getDraft)[0].types[0].links;
    expect(first).toMatchObject({ instanceName: "First (edited)", isDraft: true, isNew: false });
    expect(second).toBe(loaded[0].types[0].links[1]);
  });

  it("leaves out a link the draft has removed", () => {
    const getDraft = (id: string) => (id === "a1" ? draft("a1", { [AUTHORS]: [] }) : undefined);
    const [type] = incomingLinksWithDraftChanges(TARGET, loaded, getDraft)[0].types;
    expect(type.links.map((link) => link.instanceId)).toEqual(["a2"]);
    expect(type.total).toBe(1);
    const removedAll = (id: string) => draft(id, {});
    expect(incomingLinksWithDraftChanges(TARGET, loaded, (id) => ({ ...removedAll(id), fieldValues: { [AUTHORS]: null } }))).toEqual([]);
  });

  it("keeps the link if the draft doesn't hold the property (e.g. it links by an embedded instance)", () => {
    const getDraft = (id: string) => (id === "a1" ? draft("a1", {}) : undefined);
    expect(incomingLinksWithDraftChanges(TARGET, loaded, getDraft)[0].types[0].links).toHaveLength(2);
  });

  it("returns the loaded links as they are without drafts", () => {
    expect(incomingLinksWithDraftChanges(TARGET, loaded, () => undefined)).toBe(loaded);
  });
});
