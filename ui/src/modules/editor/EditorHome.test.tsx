import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import EditorHome from "./EditorHome";
import { useInstances } from "../../contexts/InstancesContext";
import { useTypes } from "../../hooks/useTypes";
import { useSpaces } from "../../hooks/useSpaces";
import { InstanceSummary } from "./editorMockData";
import { batchDelete, fetchInstance, moveInstance } from "../../services/instances";
import { QuerySpace } from "../../services/queries";

vi.mock("../../contexts/InstancesContext", () => ({ useInstances: vi.fn() }));
vi.mock("../../hooks/useTypes", () => ({ useTypes: vi.fn() }));
vi.mock("../../hooks/useSpaces", () => ({ useSpaces: vi.fn() }));
vi.mock("../../contexts/AuthContext", () => {
  const getAccessToken = () => Promise.resolve("token");
  return { useAuth: () => ({ getAccessToken }) };
});
vi.mock("../../components/RawInstanceEditor", () => ({
  default: ({ instanceId }: { instanceId: string }) => <div>{`raw json of ${instanceId}`}</div>,
}));
vi.mock("../../services/instances", () => ({
  batchDelete: vi.fn(),
  fetchInstance: vi.fn(),
  moveInstance: vi.fn(),
}));
const querySpaces = vi.hoisted(() => ({
  current: { data: [] as QuerySpace[], error: undefined as string | undefined },
}));
vi.mock("../query-builder/useQueryBuilderData", async () => {
  const actual = await vi.importActual<typeof import("../query-builder/useQueryBuilderData")>(
    "../query-builder/useQueryBuilderData",
  );
  return { ...actual, useQuerySpaces: () => querySpaces.current };
});
const { removeDraft } = vi.hoisted(() => ({ removeDraft: vi.fn() }));
vi.mock("../../contexts/UnsavedInstancesContext", () => ({
  useUnsavedInstances: () => ({
    removeDraft,
    drafts: [],
    getDraft: () => undefined,
    upsertDraft: vi.fn(),
  }),
}));

beforeEach(() => {
  querySpaces.current = { data: [], error: undefined };
});

const instance: InstanceSummary = {
  id: 1,
  instanceId: "inst-1",
  type: "Building",
  typeDescription: "A building",
  typeColor: "#4caf50",
  instanceName: "Headquarters",
  space: "default",
  permissions: "View, Edit",
  favorite: false,
  contributed: false,
  lastModified: "2026-01-01T10:00:00Z",
  releaseStatus: "released",
  validation: [
    { name: "minimal", valid: true, compliance: 100 },
    { name: "complete", valid: false, compliance: 62.5 },
  ],
};

function Location() {
  const location = useLocation();
  return (
    <div data-testid="location">
      {location.pathname}
      {location.search}
    </div>
  );
}

function renderHome(
  instances: InstanceSummary[] = [instance],
  total = instances.length,
  overrides: Partial<ReturnType<typeof useInstances>> = {},
  types: ReturnType<typeof useTypes> = [],
) {
  vi.mocked(useTypes).mockReturnValue(types);
  vi.mocked(useSpaces).mockReturnValue([]);
  vi.mocked(fetchInstance).mockResolvedValue({
    instanceId: instance.instanceId,
    type: instance.type,
    instanceName: instance.instanceName,
    space: instance.space,
    permissions: instance.permissions,
    releaseStatus: instance.releaseStatus,
    fields: [
      {
        identifier: "city",
        label: "City",
        kind: "TEXT",
        value: "Zurich",
        required: false,
        readOnly: false,
      },
    ],
  });
  vi.mocked(useInstances).mockReturnValue({
    instances,
    total,
    loading: false,
    hasMore: false,
    loadingMore: false,
    loadMore: vi.fn(),
    searchTerm: "",
    setSearchTerm: vi.fn(),
    typeFilter: [],
    setTypeFilter: vi.fn(),
    spaceFilter: [],
    setSpaceFilter: vi.fn(),
    favoritesOnly: false,
    setFavoritesOnly: vi.fn(),
    contributedOnly: false,
    setContributedOnly: vi.fn(),
    releaseStatusFilter: [],
    setReleaseStatusFilter: vi.fn(),
    sort: { by: "LAST_MODIFICATION", direction: "DESC" },
    setSort: vi.fn(),
    toggleFavorite: vi.fn().mockResolvedValue(undefined),
    addInstance: vi.fn(),
    updateInstance: vi.fn(),
    deleteInstances: vi.fn(),
    getInstance: vi.fn(),
    requestInstances: vi.fn(),
    reloadInstances: vi.fn(),
    ...overrides,
  });

  render(
    <MemoryRouter initialEntries={["/editor"]}>
      <Routes>
        <Route path="/editor" element={<EditorHome />} />
        <Route
          path="/editor/instances/:instanceId"
          element={<div>instance detail</div>}
        />
      </Routes>
      <Location />
    </MemoryRouter>,
  );
}

describe("EditorHome", () => {
  it("shows the release status and a tag with the compliance per validation schema", () => {
    renderHome();

    expect(screen.getByRole("columnheader", { name: "Status" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Permissions" })).toBeInTheDocument();
    // The select-all checkbox says what it selects, and the favorites column has no visible header beside it
    expect(screen.getByRole("checkbox", { name: "Select all 1 instances" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Favorite" })).toHaveTextContent("");
    const headers = screen.getAllByRole("columnheader");
    expect(headers.at(-2)).toHaveAccessibleName("Status");
    expect(headers.at(-1)).toHaveAccessibleName("Permissions");
    expect(screen.queryByRole("button", { name: "Show details" })).not.toBeInTheDocument();
    expect(screen.getByText("Select an instance to preview it here.")).toBeInTheDocument();
    const identity = screen.getByText("Headquarters").closest("td") as HTMLElement;
    expect(identity.querySelector(".instance-identity-type")).toHaveTextContent("Building");
    expect(identity.querySelector(".instance-identity-name")).toHaveTextContent("Headquarters");
    expect(identity.querySelector(".instance-space-name")).toHaveTextContent("default");
    expect(screen.getByText("released")).toBeInTheDocument();
    const minimal = screen.getByTitle('Validation "minimal": valid (100% compliant)');
    const complete = screen.getByTitle('Validation "complete": invalid (62% compliant)');
    expect(minimal.querySelector(".instance-validation-badge")).toHaveTextContent("minimal - 100%");
    expect(complete.querySelector(".instance-validation-badge")).toHaveTextContent("complete - 62%");
    expect(minimal.querySelector(".instance-validation-badge-bar")).toBeNull();
    expect(complete.querySelector(".instance-validation-badge-bar")).toBeNull();
  });

  it("filters by the release status on the backend - including instances which have changed since their release", () => {
    const setReleaseStatusFilter = vi.fn();
    renderHome(
      [instance, { ...instance, id: 2, instanceId: "inst-2", instanceName: "Warehouse", releaseStatus: "has changed" }],
      2,
      { releaseStatusFilter: ["released"], setReleaseStatusFilter },
    );

    expect(screen.getByText("has changed")).toHaveClass("instance-card-status--changed");

    fireEvent.click(screen.getByLabelText("Has Changed"));

    expect(setReleaseStatusFilter).toHaveBeenCalledWith(["released", "has changed"]);
  });

  it("shows the release status filter as a removable pill", () => {
    const setReleaseStatusFilter = vi.fn();
    renderHome([instance], 1, { releaseStatusFilter: ["in progress"], setReleaseStatusFilter });

    fireEvent.click(screen.getByRole("button", { name: "Remove Status filter" }));

    expect(setReleaseStatusFilter).toHaveBeenCalledWith([]);
  });

  it("shows the total number of instances reported by the service - not only the loaded ones", () => {
    renderHome([instance], 1234);

    expect(screen.getByText("1234 results")).toBeInTheDocument();
  });

  it("loads the following page from the backend once the end of the list is scrolled into view", () => {
    let intersect: IntersectionObserverCallback = () => undefined;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: IntersectionObserverCallback) {
          intersect = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    const loadMore = vi.fn();
    renderHome([instance], 1234, { hasMore: true, loadMore });

    expect(screen.getByText("Loading more instances...")).toBeInTheDocument();
    intersect([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);

    expect(loadMore).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("doesn't offer to load more if there are no further pages", () => {
    renderHome([instance], 1);

    expect(screen.queryByText("Loading more instances...")).not.toBeInTheDocument();
  });

  it("opens a preview when a row is clicked, and keeps the preview column in place", async () => {
    renderHome();

    expect(screen.getByRole("complementary", { name: "Instance preview" })).toBeInTheDocument();
    expect(screen.getByText("Select an instance to preview it here.")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Headquarters"));

    const preview = screen.getByRole("complementary", { name: "Preview of Headquarters" });
    expect(await within(preview).findByText("Zurich")).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/editor");
    expect(screen.queryByText("instance detail")).not.toBeInTheDocument();
  });

  it("opens the instance page when a row is double-clicked", () => {
    renderHome();

    fireEvent.doubleClick(screen.getByText("Headquarters"));

    expect(screen.getByTestId("location")).toHaveTextContent("/editor/instances/inst-1");
    expect(screen.getByText("instance detail")).toBeInTheDocument();
  });

  it("shows read, write, review, and release as icons, and not as actions", () => {
    renderHome([
      {
        ...instance,
        permissions: "View, Edit, Review, Release",
      },
    ]);

    const permissions = screen.getByRole("list", { name: "Permissions on Headquarters" });
    expect(within(permissions).getByText("Read")).toBeInTheDocument();
    expect(within(permissions).getByText("Write")).toBeInTheDocument();
    expect(within(permissions).getByText("Review")).toBeInTheDocument();
    expect(within(permissions).getByText("Release")).toBeInTheDocument();
    expect(within(permissions).queryByRole("button")).not.toBeInTheDocument();
    expect(within(permissions).getByTitle("Read").querySelector("svg")).toBeInTheDocument();

    fireEvent.click(within(permissions).getByText("Read"));
    expect(screen.getByRole("complementary", { name: "Preview of Headquarters" })).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/editor");
    expect(screen.queryByText("instance detail")).not.toBeInTheDocument();
  });

  it("marks the permissions the user lacks", () => {
    renderHome([{ ...instance, permissions: "View" }]);

    const permissions = screen.getByRole("list", { name: "Permissions on Headquarters" });
    expect(within(permissions).getByTitle("Read")).not.toHaveClass("instance-permission--absent");
    expect(within(permissions).getByTitle("No write permission")).toHaveClass("instance-permission--absent");
    expect(within(permissions).getByTitle("No review permission")).toHaveClass("instance-permission--absent");
    expect(within(permissions).getByTitle("No release permission")).toHaveClass("instance-permission--absent");
    expect(within(permissions).queryByRole("button")).not.toBeInTheDocument();
  });

  it("previews the fields beside the list, and opens the instance page from there", async () => {
    const annex = { ...instance, id: 2, instanceId: "inst-2", instanceName: "Annex" };
    renderHome([instance, annex], 2);

    fireEvent.click(screen.getByText("Headquarters"));
    const preview = screen.getByRole("complementary", { name: "Preview of Headquarters" });
    expect(await within(preview).findByText("Zurich")).toBeInTheDocument();
    expect(within(preview).queryByRole("button", { name: "Read" })).not.toBeInTheDocument();
    const raw = within(preview).getByRole("button", { name: "Raw" });
    expect(raw).toHaveAttribute("aria-expanded", "false");
    expect(within(preview).queryByText("raw json of inst-1")).not.toBeInTheDocument();

    fireEvent.click(raw);
    expect(within(preview).getByText("raw json of inst-1")).toBeInTheDocument();
    expect(within(preview).getByText("Zurich")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Annex"));
    expect(screen.getByRole("complementary", { name: "Preview of Annex" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Open instance" }));
    expect(screen.getByTestId("location")).toHaveTextContent("/editor/instances/inst-2");
  });

  it("copies the instance id from the row without leaving the list", () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    renderHome();

    fireEvent.click(screen.getByRole("button", { name: "Copy instance ID" }));

    expect(writeText).toHaveBeenCalledWith("inst-1");
    expect(screen.getByText("ID copied!")).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/editor");
    expect(screen.queryByText("instance detail")).not.toBeInTheDocument();
  });

  it("uses a card on a narrow screen and keeps secondary fields collapsed", async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === "(max-width: 768px)",
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;

    try {
      renderHome();

      const card = screen.getByRole("article", { name: "Headquarters" });
      expect(card).toHaveTextContent("Building");
      expect(card).toHaveTextContent("inst-1");
      expect(card).not.toHaveTextContent("released");
      expect(card).not.toHaveTextContent("default");

      fireEvent.click(screen.getByRole("button", { name: "Details" }));

      expect(card).toHaveTextContent("released");
      expect(card).toHaveTextContent("default");
      expect(card).toHaveTextContent("Read");
      expect(card).toHaveTextContent("Write");
      expect(within(card).queryByRole("button", { name: /mode/ })).not.toBeInTheDocument();
      expect(card).toHaveTextContent("Last modified");
      expect(screen.getByTestId("location")).toHaveTextContent("/editor");

      fireEvent.click(screen.getByRole("heading", { name: "Headquarters" }));

      expect(screen.getByRole("complementary", { name: "Preview of Headquarters" })).toBeInTheDocument();
      expect(screen.getByTestId("location")).toHaveTextContent("/editor");
      expect(screen.queryByText("instance detail")).not.toBeInTheDocument();

      fireEvent.doubleClick(card);
      expect(screen.getByTestId("location")).toHaveTextContent("/editor");
      expect(screen.queryByText("instance detail")).not.toBeInTheDocument();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("moves filters into a dialog when the list becomes cards", () => {
    const width = vi
      .spyOn(HTMLElement.prototype, "clientWidth", "get")
      .mockReturnValue(480);
    try {
      const setSort = vi.fn();
      renderHome([instance], 1, { setSort });

      const card = screen.getByRole("article", { name: "Headquarters" });
      expect(card).toHaveTextContent("released");
      expect(card).toHaveTextContent("default");
      expect(card).toHaveTextContent("Last modified");
      expect(within(card).getByRole("list", { name: "Permissions on Headquarters" })).toBeInTheDocument();
      expect(within(card).queryByRole("button", { name: /mode/ })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Details" })).not.toBeInTheDocument();
      expect(
        screen.queryByRole("columnheader", { name: "Instance" }),
      ).not.toBeInTheDocument();
      expect(screen.queryByRole("complementary", { name: "Filters" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Filters" })).toBeInTheDocument();

      fireEvent.change(screen.getByRole("combobox", { name: "Sort instances" }), {
        target: { value: "TYPE" },
      });
      expect(setSort).toHaveBeenCalledWith({ by: "TYPE", direction: "ASC" });

      fireEvent.click(screen.getByRole("heading", { name: "Headquarters" }));
      expect(card).toHaveClass("instance-card-selected");
      expect(screen.getByRole("complementary", { name: "Preview of Headquarters" })).toBeInTheDocument();
      expect(screen.getByTestId("location")).toHaveTextContent("/editor");

      fireEvent.doubleClick(card);
      expect(screen.getByTestId("location")).toHaveTextContent("/editor/instances/inst-1");
      expect(screen.getByText("instance detail")).toBeInTheDocument();
    } finally {
      width.mockRestore();
    }
  });

  it("keeps the table beside the preview when the list column is a desktop width", () => {
    const width = vi
      .spyOn(HTMLElement.prototype, "clientWidth", "get")
      .mockReturnValue(640);
    try {
      renderHome();

      expect(screen.getByRole("columnheader", { name: "Instance" })).toBeInTheDocument();
      expect(screen.queryByRole("article", { name: "Headquarters" })).not.toBeInTheDocument();
      expect(screen.getByRole("complementary", { name: "Instance preview" })).toBeInTheDocument();
    } finally {
      width.mockRestore();
    }
  });

  it("keeps the table when the list column is wide enough", () => {
    const width = vi
      .spyOn(HTMLElement.prototype, "clientWidth", "get")
      .mockReturnValue(1200);
    try {
      renderHome();

      expect(
        screen.getByRole("columnheader", { name: "Instance" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("article", { name: "Headquarters" }),
      ).not.toBeInTheDocument();
    } finally {
      width.mockRestore();
    }
  });

  it("keeps filters in a column beside the list on a wide screen", () => {
    renderHome();

    const filters = screen.getByRole("complementary", { name: "Filters" });
    expect(within(filters).getByLabelText("Show favorites only")).toBeInTheDocument();
    expect(within(filters).getByRole("heading", { name: "Type" })).toBeInTheDocument();
    expect(within(filters).getByRole("heading", { name: "Space" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Filters" }),
    ).not.toBeInTheDocument();
  });

  it("shows each type of the filter with its color, name and semantic name", () => {
    renderHome([instance], 1, {}, [
      { identifier: "https://example.org/types/Building", name: "Building", color: "#4caf50" },
    ]);

    const filters = screen.getByRole("complementary", { name: "Filters" });
    const label = within(filters).getByText("Building").closest("label") as HTMLElement;
    const typeId = label.querySelector(".instance-filter-type-id");
    expect(typeId).toHaveTextContent("https://example.org/types/Building");
    expect(typeId).toHaveAttribute("title", "https://example.org/types/Building");
    expect(label.querySelector(".type-color-icon")).toHaveStyle({ color: "#4caf50" });
  });

  it("groups filters behind one button on a narrow screen", () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === "(max-width: 768px)",
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;

    try {
      const setReleaseStatusFilter = vi.fn();
      renderHome([instance], 1, { releaseStatusFilter: ["released"], setReleaseStatusFilter });

      expect(
        screen.queryByLabelText("Show favorites only"),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Type (0)" }),
      ).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Filters (1)" }));

      fireEvent.click(screen.getByLabelText("In Progress"));

      expect(setReleaseStatusFilter).toHaveBeenCalledWith(["released", "in progress"]);
      expect(screen.getByRole("heading", { name: "Type" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Space" })).toBeInTheDocument();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it("loads the instances again every time the search is run - also with the same term", () => {
    const setSearchTerm = vi.fn();
    const reloadInstances = vi.fn();
    renderHome([instance], 1, { searchTerm: "brain", setSearchTerm, reloadInstances });

    fireEvent.click(screen.getByRole("button", { name: "Search button" }));
    fireEvent.click(screen.getByRole("button", { name: "Search button" }));
    fireEvent.keyDown(screen.getByLabelText("Search instances"), { key: "Enter" });

    expect(setSearchTerm).toHaveBeenCalledTimes(3);
    expect(setSearchTerm).toHaveBeenCalledWith("brain");
    expect(reloadInstances).toHaveBeenCalledTimes(3);
  });

  it("flags an instance as favorite without leaving the list", () => {
    const toggleFavorite = vi.fn().mockResolvedValue(undefined);
    renderHome([instance], 1, { toggleFavorite });

    fireEvent.click(
      screen.getByRole("button", { name: "Add Headquarters to favorites" }),
    );

    expect(toggleFavorite).toHaveBeenCalledWith("inst-1");
    expect(screen.getByTestId("location")).toHaveTextContent("/editor");
    expect(screen.queryByText("instance detail")).not.toBeInTheDocument();
  });

  it("shows a favorite as a pressed star", () => {
    const toggleFavorite = vi.fn().mockResolvedValue(undefined);
    renderHome([{ ...instance, favorite: true }], 1, { toggleFavorite });

    const star = screen.getByRole("button", {
      name: "Remove Headquarters from favorites",
    });
    expect(star).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(star);
    expect(toggleFavorite).toHaveBeenCalledWith("inst-1");
    expect(screen.getByTestId("location")).toHaveTextContent("/editor");
  });

  it("restricts the list to the favorites by the backend", () => {
    const setFavoritesOnly = vi.fn();
    renderHome([instance], 1, { setFavoritesOnly });

    fireEvent.click(screen.getByLabelText("Show favorites only"));

    expect(setFavoritesOnly).toHaveBeenCalledWith(true);
    // the total of the backend is still reported since the filter is not applied on the client
    expect(screen.getByText("1 result")).toBeInTheDocument();
  });

  it("marks the instances the user has contributed to", () => {
    renderHome([
      { ...instance, contributed: true },
      { ...instance, instanceId: "inst-2", instanceName: "Branch office" },
    ]);

    expect(screen.getAllByText("my contribution")).toHaveLength(1);
  });

  it("restricts the list to the contributions of the user by the backend", () => {
    const setContributedOnly = vi.fn();
    renderHome([instance], 1, { setContributedOnly });

    fireEvent.click(screen.getByLabelText("Show my contributions only"));

    expect(setContributedOnly).toHaveBeenCalledWith(true);
    expect(screen.getByText("1 result")).toBeInTheDocument();
  });

  it("shows the last modification of the instances - most recent first by default", () => {
    renderHome();

    expect(screen.getByRole("combobox", { name: "Sort instances" })).toHaveValue("LAST_MODIFICATION");
    expect(screen.getByRole("button", { name: /Newest first/ })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Last modified" })).not.toHaveAttribute("aria-sort");
    const stamp = screen.getByTitle("2026-01-01T10:00:00Z");
    const when = new Date("2026-01-01T10:00:00Z");
    expect(stamp).toHaveAttribute("dateTime", "2026-01-01T10:00:00Z");
    expect(stamp.querySelector(".timestamp-date")).toHaveTextContent(
      new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(when),
    );
    expect(stamp.querySelector(".timestamp-time")).toHaveTextContent(
      new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(when),
    );
  });

  it("sorts by the chosen field, A to Z for a name", () => {
    const setSort = vi.fn();
    renderHome([instance], 1, { sort: null, setSort });

    fireEvent.change(screen.getByRole("combobox", { name: "Sort instances" }), {
      target: { value: "NAME" },
    });
    expect(setSort).toHaveBeenLastCalledWith({ by: "NAME", direction: "ASC" });
  });

  it("reverses the current order", () => {
    const setSort = vi.fn();
    renderHome([instance], 1, { sort: { by: "NAME", direction: "ASC" }, setSort });
    fireEvent.click(screen.getByRole("button", { name: /A to Z/ }));
    expect(setSort).toHaveBeenLastCalledWith({ by: "NAME", direction: "DESC" });
  });

  it("starts a date at the newest", () => {
    const setSort = vi.fn();
    renderHome([instance], 1, { sort: { by: "NAME", direction: "ASC" }, setSort });
    fireEvent.change(screen.getByRole("combobox", { name: "Sort instances" }), {
      target: { value: "LAST_MODIFICATION" },
    });
    expect(setSort).toHaveBeenLastCalledWith({ by: "LAST_MODIFICATION", direction: "DESC" });
  });

  it("clears a partial selection without selecting the rest first", () => {
    const annex: InstanceSummary = { ...instance, id: 2, instanceId: "inst-2", instanceName: "Annex" };
    renderHome([instance, annex], 2);

    fireEvent.click(screen.getByRole("checkbox", { name: "Select Headquarters" }));
    expect(screen.getByText("1 instance selected")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));

    expect(screen.queryByText(/selected/)).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Select Headquarters" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Select Annex" })).not.toBeChecked();
  });

  describe("deleting the selection", () => {
    const headquarters: InstanceSummary = { ...instance, releaseStatus: "in progress" };
    const annex: InstanceSummary = { ...headquarters, id: 2, instanceId: "inst-2", instanceName: "Annex" };
    const releasedAnnex: InstanceSummary = { ...annex, releaseStatus: "released", permissions: "View, Edit, Release" };
    const RELEASED_OPTION = /Also delete released instances/;

    /** The outcome of the batch - the instances given with an error have failed */
    const outcome = (ids: string[], errors: Record<string, string> = {}) => {
      const items = ids.map((instanceId) =>
        errors[instanceId] ? { instanceId, succeeded: false, error: errors[instanceId] } : { instanceId, succeeded: true },
      );
      const succeeded = items.filter((item) => item.succeeded).length;
      return { succeeded, failed: items.length - succeeded, items };
    };

    const openDeleteDialog = () => {
      fireEvent.click(screen.getByRole("checkbox", { name: "Select Headquarters" }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Select Annex" }));
      fireEvent.click(screen.getByRole("button", { name: "Delete Selected" }));
      return screen.getByRole("dialog");
    };

    beforeEach(() => {
      vi.mocked(batchDelete).mockReset().mockImplementation((_, ids) => Promise.resolve(outcome(ids)));
      removeDraft.mockClear();
    });

    it("deletes the instances on the backend and closes the dialog", async () => {
      const deleteInstances = vi.fn();
      renderHome([headquarters, annex], 2, { deleteInstances });

      const dialog = openDeleteDialog();
      expect(batchDelete).not.toHaveBeenCalled();
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(batchDelete).toHaveBeenCalledTimes(1);
      expect(batchDelete).toHaveBeenCalledWith("token", ["inst-1", "inst-2"]);
      expect(deleteInstances).toHaveBeenCalledWith(["inst-1", "inst-2"]);
      expect(removeDraft).toHaveBeenCalledWith("inst-1");
      expect(removeDraft).toHaveBeenCalledWith("inst-2");
      expect(screen.queryByRole("button", { name: "Delete Selected" })).not.toBeInTheDocument();
    });

    it("only deletes what is left on the list of the dialog", async () => {
      const deleteInstances = vi.fn();
      renderHome([headquarters, annex], 2, { deleteInstances });

      const dialog = openDeleteDialog();
      fireEvent.click(within(dialog).getByText("Annex"));
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

      await waitFor(() => expect(deleteInstances).toHaveBeenCalledWith(["inst-1"]));
      expect(batchDelete).toHaveBeenCalledWith("token", ["inst-1"]);
    });

    it("keeps what the backend rejected selected and reports the failure", async () => {
      vi.mocked(batchDelete).mockImplementation((_, ids) =>
        Promise.resolve(outcome(ids, { "inst-2": "Not allowed to delete the instance" })),
      );
      const deleteInstances = vi.fn();
      renderHome([headquarters, annex], 2, { deleteInstances });

      const dialog = openDeleteDialog();
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "1 of 2 could not be deleted: Not allowed to delete the instance",
      );
      expect(deleteInstances).toHaveBeenCalledWith(["inst-1"]);
      expect(removeDraft).toHaveBeenCalledTimes(1);
      expect(removeDraft).toHaveBeenCalledWith("inst-1");
      expect(within(dialog).getByText("Annex")).toBeInTheDocument();
      expect(within(dialog).queryByText("Headquarters")).not.toBeInTheDocument();
    });

    it("keeps everything selected if the backend rejects the whole batch", async () => {
      vi.mocked(batchDelete).mockRejectedValue(new Error("Failed to delete the instances (401 Unauthorized)"));
      const deleteInstances = vi.fn();
      renderHome([headquarters, annex], 2, { deleteInstances });

      const dialog = openDeleteDialog();
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

      expect(await within(dialog).findByRole("alert")).toHaveTextContent("Failed to delete the instances (401 Unauthorized)");
      expect(deleteInstances).not.toHaveBeenCalled();
      expect(within(dialog).getByText("Annex")).toBeInTheDocument();
      expect(within(dialog).getByText("Headquarters")).toBeInTheDocument();
    });

    it("leaves the released instances out unless the user opts in", async () => {
      const deleteInstances = vi.fn();
      renderHome([headquarters, releasedAnnex], 2, { deleteInstances });

      const dialog = openDeleteDialog();
      expect(within(dialog).getByRole("checkbox", { name: RELEASED_OPTION })).not.toBeChecked();
      expect(within(dialog).getByText("Will not be deleted")).toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

      await waitFor(() => expect(deleteInstances).toHaveBeenCalledWith(["inst-1"]));
      expect(batchDelete).toHaveBeenCalledWith("token", ["inst-1"]);
      expect(screen.queryByRole("button", { name: "Delete Selected" })).not.toBeInTheDocument();
    });

    it("also deletes the released instances if the user opts in", async () => {
      const deleteInstances = vi.fn();
      renderHome([headquarters, releasedAnnex], 2, { deleteInstances });

      const dialog = openDeleteDialog();
      fireEvent.click(within(dialog).getByRole("checkbox", { name: RELEASED_OPTION }));
      expect(within(dialog).queryByText("Will not be deleted")).not.toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

      await waitFor(() => expect(deleteInstances).toHaveBeenCalledWith(["inst-1", "inst-2"]));
    });

    it("treats an instance changed since its release as released", () => {
      renderHome([headquarters, { ...releasedAnnex, releaseStatus: "has changed" }], 2);

      const dialog = openDeleteDialog();

      expect(within(dialog).getByRole("checkbox", { name: RELEASED_OPTION })).toBeInTheDocument();
    });

    it("starts unselected again when reopened", () => {
      renderHome([headquarters, releasedAnnex], 2);

      const dialog = openDeleteDialog();
      fireEvent.click(within(dialog).getByRole("checkbox", { name: RELEASED_OPTION }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
      fireEvent.click(screen.getByRole("button", { name: "Delete Selected" }));

      expect(screen.getByRole("checkbox", { name: RELEASED_OPTION })).not.toBeChecked();
    });

    it("only deletes the remaining ones without the Release permission", async () => {
      const deleteInstances = vi.fn();
      renderHome([headquarters, { ...annex, releaseStatus: "released" }], 2, { deleteInstances });

      const dialog = openDeleteDialog();
      expect(within(dialog).queryByRole("checkbox", { name: RELEASED_OPTION })).not.toBeInTheDocument();
      expect(dialog).toHaveTextContent(
        "1 selected instance is released and can't be deleted without the Release permission. Only the remaining ones are deleted.",
      );
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

      await waitFor(() => expect(deleteInstances).toHaveBeenCalledWith(["inst-1"]));
      expect(batchDelete).toHaveBeenCalledWith("token", ["inst-1"]);
    });

    it("has nothing to confirm if only released instances are selected without the Release permission", () => {
      renderHome([instance, { ...annex, releaseStatus: "released" }], 2);

      const dialog = openDeleteDialog();

      expect(dialog).toHaveTextContent(
        "2 selected instances are released and can't be deleted without the Release permission.",
      );
      expect(dialog).not.toHaveTextContent("Only the remaining ones");
      expect(within(dialog).getByRole("button", { name: "Delete" })).toBeDisabled();
    });

    it("cannot be confirmed with an empty list", () => {
      renderHome([headquarters, annex], 2);

      const dialog = openDeleteDialog();
      fireEvent.click(within(dialog).getByText("Annex"));
      fireEvent.click(within(dialog).getByText("Headquarters"));

      expect(within(dialog).getByRole("button", { name: "Delete" })).toBeDisabled();
    });
  });

  describe("moving the selection to another space", () => {
    const spaces: QuerySpace[] = [
      { identifier: "private-1", isPrivate: true, canCreate: true, canWrite: true, canDelete: true },
      { identifier: "shared", name: "Shared project", isPrivate: false, canCreate: true, canWrite: true, canDelete: false },
      { identifier: "locked", name: "Locked", isPrivate: false, canCreate: false, canWrite: false, canDelete: false },
    ];
    const headquarters: InstanceSummary = {
      ...instance,
      releaseStatus: "in progress",
      space: "private-1",
    };
    const annex: InstanceSummary = { ...headquarters, id: 2, instanceId: "inst-2", instanceName: "Annex" };

    const openMoveDialog = () => {
      fireEvent.click(screen.getByRole("checkbox", { name: "Select Headquarters" }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Select Annex" }));
      fireEvent.click(screen.getByRole("button", { name: "Move to space" }));
      return screen.getByRole("dialog", { name: "Move to another space" });
    };

    beforeEach(() => {
      querySpaces.current = { data: spaces };
      vi.mocked(moveInstance).mockReset().mockImplementation(async (_token, id, space) => ({
        instanceId: id,
        type: "Building",
        instanceName: id,
        space,
        permissions: "View, Edit",
        releaseStatus: "in progress",
        fields: [],
      }));
    });

    it("offers the spaces the user can create in and waits for confirmation", () => {
      renderHome([headquarters, annex], 2);

      const dialog = openMoveDialog();

      expect(within(dialog).getByRole("radio", { name: "My private space" })).toBeInTheDocument();
      expect(within(dialog).getByRole("radio", { name: "Shared project" })).toBeInTheDocument();
      expect(within(dialog).queryByRole("radio", { name: "Locked" })).not.toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: "Move" })).toBeDisabled();
      expect(moveInstance).not.toHaveBeenCalled();
    });

    it("moves the selection and updates the space on the list", async () => {
      const updateInstance = vi.fn();
      renderHome([headquarters, annex], 2, { updateInstance });

      const dialog = openMoveDialog();
      fireEvent.click(within(dialog).getByRole("radio", { name: "Shared project" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Move" }));

      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(moveInstance).toHaveBeenCalledTimes(2);
      expect(moveInstance).toHaveBeenCalledWith("token", "inst-1", "shared");
      expect(moveInstance).toHaveBeenCalledWith("token", "inst-2", "shared");
      expect(updateInstance).toHaveBeenCalledWith("inst-1", { space: "shared" });
      expect(updateInstance).toHaveBeenCalledWith("inst-2", { space: "shared" });
      expect(screen.queryByRole("button", { name: "Move to space" })).not.toBeInTheDocument();
    });

    it("moves only the instances left on the list", async () => {
      renderHome([headquarters, annex], 2);

      const dialog = openMoveDialog();
      fireEvent.click(within(dialog).getByText("Annex"));
      fireEvent.click(within(dialog).getByRole("radio", { name: "Shared project" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Move" }));

      await waitFor(() => expect(moveInstance).toHaveBeenCalledTimes(1));
      expect(moveInstance).toHaveBeenCalledWith("token", "inst-1", "shared");
    });

    it("leaves released instances where they are", async () => {
      renderHome([headquarters, { ...annex, releaseStatus: "released" }], 2);

      const dialog = openMoveDialog();
      expect(dialog).toHaveTextContent(
        "1 selected instance is released and can't be moved. Unrelease it before changing its space. Only the remaining ones are moved.",
      );
      fireEvent.click(within(dialog).getByRole("radio", { name: "Shared project" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Move" }));

      await waitFor(() => expect(moveInstance).toHaveBeenCalledTimes(1));
      expect(moveInstance).toHaveBeenCalledWith("token", "inst-1", "shared");
    });

    it("leaves instances the user may not edit", async () => {
      renderHome([headquarters, { ...annex, permissions: "View" }], 2);

      const dialog = openMoveDialog();
      expect(dialog).toHaveTextContent(
        "1 selected instance can't be moved without the Edit permission. Only the remaining ones are moved.",
      );
      fireEvent.click(within(dialog).getByRole("radio", { name: "Shared project" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Move" }));

      await waitFor(() => expect(moveInstance).toHaveBeenCalledWith("token", "inst-1", "shared"));
      expect(moveInstance).toHaveBeenCalledTimes(1);
    });

    it("skips an instance that is already in the chosen space", async () => {
      renderHome([headquarters, { ...annex, space: "shared" }], 2);

      const dialog = openMoveDialog();
      fireEvent.click(within(dialog).getByRole("radio", { name: "Shared project" }));
      expect(dialog).toHaveTextContent("1 selected instance is already in Shared project and stays there.");
      fireEvent.click(within(dialog).getByRole("button", { name: "Move" }));

      await waitFor(() => expect(moveInstance).toHaveBeenCalledTimes(1));
      expect(moveInstance).toHaveBeenCalledWith("token", "inst-1", "shared");
    });

    it("keeps an instance the backend rejected selected", async () => {
      vi.mocked(moveInstance).mockImplementation(async (_token, id, space) => {
        if (id === "inst-2") {
          throw new Error("Not allowed to move the instance");
        }
        return {
          instanceId: id,
          type: "Building",
          instanceName: id,
          space,
          permissions: "View, Edit",
          releaseStatus: "in progress",
          fields: [],
        };
      });
      const updateInstance = vi.fn();
      renderHome([headquarters, annex], 2, { updateInstance });

      const dialog = openMoveDialog();
      fireEvent.click(within(dialog).getByRole("radio", { name: "Shared project" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Move" }));

      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "1 of 2 could not be moved: Not allowed to move the instance",
      );
      expect(updateInstance).toHaveBeenCalledWith("inst-1", { space: "shared" });
      expect(within(dialog).getByText("Annex")).toBeInTheDocument();
      expect(within(dialog).queryByText("Headquarters")).not.toBeInTheDocument();
    });

    it("drops an instance that leaves the active space filter", async () => {
      const deleteInstances = vi.fn();
      const updateInstance = vi.fn();
      renderHome([headquarters, annex], 2, { spaceFilter: ["private-1"], deleteInstances, updateInstance });

      const dialog = openMoveDialog();
      fireEvent.click(within(dialog).getByRole("radio", { name: "Shared project" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Move" }));

      await waitFor(() => expect(deleteInstances).toHaveBeenCalledWith(["inst-1", "inst-2"]));
      expect(updateInstance).not.toHaveBeenCalled();
    });

    it("says which instances stay behind when the others can still be moved", () => {
      renderHome([headquarters, { ...annex, releaseStatus: "released" }, { ...annex, id: 3, instanceId: "inst-3", instanceName: "Store", permissions: "View" }], 3);

      fireEvent.click(screen.getByRole("checkbox", { name: "Select Headquarters" }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Select Annex" }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Select Store" }));

      expect(screen.getByRole("button", { name: "Move to space" })).toBeEnabled();
      expect(screen.getByText("2 instances can't be moved: 1 released, 1 without the Edit permission. The others can.")).toBeInTheDocument();
    });

    it("stays disabled when every selected instance is released", () => {
      renderHome([instance, { ...annex, releaseStatus: "released" }], 2);

      fireEvent.click(screen.getByRole("checkbox", { name: "Select Headquarters" }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Select Annex" }));

      expect(screen.getByRole("button", { name: "Move to space" })).toBeDisabled();
      expect(
        screen.getByText("Unrelease the selected instances before changing their space."),
      ).toBeInTheDocument();
    });

    it("stays disabled when the user can create in no space", () => {
      querySpaces.current = { data: [spaces[2]] };
      renderHome([headquarters], 1);

      fireEvent.click(screen.getByRole("checkbox", { name: "Select Headquarters" }));

      expect(screen.getByRole("button", { name: "Move to space" })).toBeDisabled();
      expect(screen.getByText("No spaces you can create in")).toBeInTheDocument();
    });
  });

  it("reflects the list in the URL so it can be opened again as it is", () => {
    renderHome([instance], 1, { searchTerm: "brain", typeFilter: ["Dataset"], sort: { by: "NAME", direction: "ASC" } });

    expect(screen.getByTestId("location")).toHaveTextContent("/editor?q=brain&type=Dataset&sort=NAME%3AASC");
  });
});
