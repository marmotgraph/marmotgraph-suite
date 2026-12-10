import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { ConfigurationModeProvider, useConfigurationMode } from "./ConfigurationModeContext";
import { fetchConfigurationMode } from "../services/configuration";
import { send } from "../services/http";

const auth = vi.hoisted(() => ({ getAccessToken: () => Promise.resolve("token") }));

vi.mock("./AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../services/configuration", async (original) => ({
  ...(await original<object>()),
  fetchConfigurationMode: vi.fn(),
}));

function Mode() {
  const { mode, readOnly } = useConfigurationMode();
  return <div data-testid="mode">{mode ? `${mode.mode} ${readOnly}` : "unknown"}</div>;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchConfigurationMode).mockResolvedValue({ mode: "PULL", readOnly: true, branch: "main", unsavedChangesSince: null });
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(null, { status: 200 }))));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ConfigurationModeProvider", () => {
  it("provides the mode of the core", async () => {
    render(<ConfigurationModeProvider><Mode /></ConfigurationModeProvider>);
    expect(await screen.findByText("PULL true")).toBeInTheDocument();
    expect(fetchConfigurationMode).toHaveBeenCalledWith("token");
  });

  it("reloads it after a change of the configuration only", async () => {
    render(<ConfigurationModeProvider><Mode /></ConfigurationModeProvider>);
    await screen.findByText("PULL true");
    expect(fetchConfigurationMode).toHaveBeenCalledTimes(1);

    await send("PUT", "/api/instances/123", "save the instance", "token", {});
    expect(fetchConfigurationMode).toHaveBeenCalledTimes(1);

    await send("PUT", "/api/admin/userGroups/1", "save the user group", "token", {});
    await waitFor(() => expect(fetchConfigurationMode).toHaveBeenCalledTimes(2));
  });
});
