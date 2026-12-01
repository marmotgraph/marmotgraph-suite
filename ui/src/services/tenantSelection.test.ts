import { selectedTenant, switchTenant } from "./tenantSelection";

describe("switchTenant", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal("location", { assign: vi.fn() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("remembers the tenant switched to", () => {
    switchTenant("acme");

    expect(selectedTenant()).toBe("acme");
  });

  it("remembers the default tenant explicitly - so it is sent instead of the tenant of the deployment", () => {
    localStorage.setItem("marmotgraph.selectedTenant", "acme");

    switchTenant("default");

    expect(selectedTenant()).toBe("default");
  });
});
