import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ManageIncomingLinks from "./ManageIncomingLinks";
import { UnsavedInstanceDraft, UnsavedInstancesProvider, useUnsavedInstances } from "../contexts/UnsavedInstancesContext";
import { useQuerySpaces } from "../modules/query-builder/useQueryBuilderData";
import { useTypes } from "../hooks/useTypes";
import { fetchAllIncomingLinks, fetchInstance, fetchInstances, InstanceDetail } from "../services/instances";
import { fetchIncomingLinkProperties } from "../services/types";

vi.mock("../contexts/AuthContext", () => {
  const getAccessToken = () => Promise.resolve("token");
  return { useAuth: () => ({ getAccessToken }) };
});
vi.mock("../hooks/useTypes", () => ({ useTypes: vi.fn() }));
vi.mock("../hooks/useSpaces", () => ({ useSpaces: () => [] }));
vi.mock("../services/instances", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchInstances: vi.fn(),
  fetchInstance: vi.fn(),
  fetchAllIncomingLinks: vi.fn(),
}));
vi.mock("../services/types", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchIncomingLinkProperties: vi.fn(),
}));
vi.mock("../modules/query-builder/useQueryBuilderData", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useQuerySpaces: vi.fn(),
}));

const DEVICE = "https://example.org/types/Device";
const CABLE = "https://example.org/types/Cable";
const RACK_PROPERTY = "https://example.org/rack";
const TARGET = { instanceId: "rack-1", instanceName: "Rack 1", type: "Rack", space: "shared" };
const OTHER_RACK = { instanceId: "rack-2", instanceName: "Rack 2", type: "Rack", space: "shared" };
const DEVICE_1 = { instanceId: "device-1", instanceName: "Device 1", type: "Device", space: "shared" };
const DEVICE_2 = { instanceId: "device-2", instanceName: "Device 2", type: "Device", space: "shared" };
const LOCKED = { instanceId: "device-9", instanceName: "Device 9", type: "Device", space: "readonly" };
const BY_RACK = {
  property: RACK_PROPERTY,
  label: "Holds",
  sourceTypes: [{ identifier: DEVICE, name: "Device", fieldLabel: "Rack", multiple: true }],
};

function stored(instance: typeof DEVICE_1, racks: unknown[]): InstanceDetail {
  return {
    ...instance,
    typeIdentifier: DEVICE,
    permissions: "Edit",
    releaseStatus: "in progress",
    fields: [{ identifier: RACK_PROPERTY, label: "Rack", kind: "LINKS", value: racks, required: false, readOnly: false }],
  };
}

let drafts: UnsavedInstanceDraft[] = [];

function DraftProbe() {
  drafts = useUnsavedInstances().drafts;
  return null;
}

// Each test asks for a type of its own - the properties are loaded once per type
let typeCount = 0;

function renderManage() {
  typeCount += 1;
  render(
    <UnsavedInstancesProvider>
      <DraftProbe />
      <ManageIncomingLinks typeIdentifier={`https://example.org/types/Rack${typeCount}`} target={TARGET} parentSpace="shared" />
    </UnsavedInstancesProvider>,
  );
}

const open = async () => fireEvent.click(await screen.findByRole("button", { name: /Manage incoming links/ }));
const apply = () => fireEvent.click(screen.getByRole("button", { name: "Apply", hidden: true }));
const checkbox = (name: RegExp) => screen.findByRole("checkbox", { name, hidden: true });

describe("ManageIncomingLinks", () => {
  beforeEach(() => {
    sessionStorage.clear();
    drafts = [];
    vi.mocked(useTypes).mockReturnValue([
      { identifier: DEVICE, name: "Device", labelProperty: "https://example.org/name" },
      { identifier: CABLE, name: "Cable" },
    ]);
    vi.mocked(useQuerySpaces).mockReturnValue({
      data: [
        { identifier: "shared", isPrivate: false, canCreate: true, canWrite: true, canDelete: false },
        { identifier: "readonly", isPrivate: false, canCreate: false, canWrite: false, canDelete: false },
      ],
    });
    vi.mocked(fetchIncomingLinkProperties).mockResolvedValue([BY_RACK]);
    vi.mocked(fetchInstances).mockResolvedValue({ instances: [DEVICE_1, DEVICE_2, LOCKED] } as never);
    vi.mocked(fetchAllIncomingLinks).mockResolvedValue({
      property: RACK_PROPERTY,
      label: "Holds",
      types: [
        {
          typeIdentifier: DEVICE,
          type: "Device",
          links: [
            { instanceId: "device-1", instanceName: "Device 1", space: "shared", linkStatus: "resolved" },
            { instanceId: "device-9", instanceName: "Device 9", space: "readonly", linkStatus: "resolved" },
          ],
        },
      ],
    });
    vi.mocked(fetchInstance).mockReset();
  });

  it("is not shown if no type can link to the type", async () => {
    vi.mocked(fetchIncomingLinkProperties).mockResolvedValue([]);
    renderManage();

    await waitFor(() => expect(fetchIncomingLinkProperties).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /Manage incoming links/ })).toBeNull();
  });

  it("lists all instances linking by the property - those which can't be edited are locked", async () => {
    renderManage();
    await open();

    expect(await screen.findByText("Manage incoming links · Holds")).toBeInTheDocument();
    expect(fetchAllIncomingLinks).toHaveBeenCalledWith("token", "rack-1", RACK_PROPERTY);
    const selected = screen.getByRole("region", { name: "Selected", hidden: true });
    expect(selected).toHaveTextContent("Device 1");
    expect(selected).toHaveTextContent("Device 9");
    expect(await checkbox(/Device 1/)).not.toBeDisabled();
    expect(screen.getAllByRole("checkbox", { name: /Device 9/, hidden: true }).every((box) => box.hasAttribute("disabled"))).toBe(true);
    expect(selected).toHaveTextContent("You can't edit this instance");
    // The order of incoming links doesn't matter
    expect(screen.queryByRole("button", { name: /Move highlighted selected instances/, hidden: true })).toBeNull();
  });

  it("links and unlinks the instances as unsaved changes of them", async () => {
    vi.mocked(fetchInstance).mockImplementation((_, instanceId) =>
      Promise.resolve(instanceId === "device-1" ? stored(DEVICE_1, [OTHER_RACK, TARGET]) : stored(DEVICE_2, [])),
    );
    renderManage();
    await open();

    // Unlink Device 1
    const selected = await screen.findByRole("region", { name: "Selected", hidden: true });
    fireEvent.click(await checkbox(/Device 1/));
    fireEvent.click(screen.getByRole("button", { name: "Remove highlighted instances from selected list", hidden: true }));
    // Link Device 2
    fireEvent.click(await checkbox(/Device 2/));
    fireEvent.click(screen.getByRole("button", { name: "Add highlighted available instances to selected list", hidden: true }));
    expect(selected).toHaveTextContent("Device 2");
    apply();

    await waitFor(() => expect(drafts).toHaveLength(2));
    const byId = Object.fromEntries(drafts.map((draft) => [draft.instanceId, draft]));
    expect(byId["device-1"].fieldValues[RACK_PROPERTY]).toEqual([OTHER_RACK]);
    expect(byId["device-2"].fieldValues[RACK_PROPERTY]).toEqual([expect.objectContaining({ instanceId: "rack-1" })]);
    // The locked instance is left as it is
    expect(fetchInstance).not.toHaveBeenCalledWith("token", "device-9");
  });

  it("links an instance created in the dialog", async () => {
    renderManage();
    await open();
    await checkbox(/Device 2/);

    fireEvent.change(screen.getByPlaceholderText("e.g. Blade-Rack-A1"), { target: { value: "Device 3" } });
    fireEvent.click(screen.getByRole("button", { name: "Create & add", hidden: true }));
    await waitFor(() => expect(drafts).toHaveLength(1));
    apply();

    await waitFor(() => expect(drafts[0].fieldValues[RACK_PROPERTY]).toBeDefined());
    expect(fetchInstance).not.toHaveBeenCalled();
    expect(drafts[0]).toMatchObject({
      instanceName: "Device 3",
      isNew: true,
      fieldValues: { [RACK_PROPERTY]: [expect.objectContaining({ instanceId: "rack-1" })] },
    });
  });

  it("takes back a link added before - the draft is dropped if nothing else changed", async () => {
    vi.mocked(fetchInstance).mockResolvedValue(stored(DEVICE_2, []));
    vi.mocked(fetchAllIncomingLinks).mockResolvedValue(undefined);
    renderManage();
    await open();
    fireEvent.click(await checkbox(/Device 2/));
    fireEvent.click(screen.getByRole("button", { name: "Add highlighted available instances to selected list", hidden: true }));
    apply();
    await waitFor(() => expect(drafts).toHaveLength(1));

    // The unsaved link is listed when the dialog is opened again
    await open();
    const selected = await screen.findByRole("region", { name: "Selected", hidden: true });
    await waitFor(() => expect(selected).toHaveTextContent("Device 2"));
    fireEvent.click(await checkbox(/Device 2/));
    fireEvent.click(screen.getByRole("button", { name: "Remove highlighted instances from selected list", hidden: true }));
    apply();

    await waitFor(() => expect(drafts).toHaveLength(0));
  });

  it("lets the property be chosen if the type can be linked by several", async () => {
    vi.mocked(fetchIncomingLinkProperties).mockResolvedValue([
      BY_RACK,
      {
        property: "https://example.org/connects",
        label: "Connects",
        sourceTypes: [{ identifier: CABLE, name: "Cable", fieldLabel: "Connects", multiple: false }],
      },
    ]);
    vi.mocked(fetchAllIncomingLinks).mockResolvedValue(undefined);
    renderManage();

    await open();
    fireEvent.click(await screen.findByRole("button", { name: /Connects/ }));

    expect(await screen.findByText("Manage incoming links · Connects")).toBeInTheDocument();
    expect(screen.getByText(/Linking replaces the instance linked by their Connects so far/)).toBeInTheDocument();
    expect(fetchAllIncomingLinks).toHaveBeenCalledWith("token", "rack-1", "https://example.org/connects");
  });

  it("tells if an instance can't get the link", async () => {
    vi.mocked(fetchInstance).mockResolvedValue({ ...stored(DEVICE_2, []), fields: [] });
    renderManage();
    await open();

    fireEvent.click(await checkbox(/Device 2/));
    fireEvent.click(screen.getByRole("button", { name: "Add highlighted available instances to selected list", hidden: true }));
    apply();

    expect(await screen.findByRole("alert")).toHaveTextContent("Device 2 can't link by Holds.");
    expect(drafts).toHaveLength(0);
  });
});
