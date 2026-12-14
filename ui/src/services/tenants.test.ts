import { applyTenantStylesheet, imageUrl, stylesheetUrl } from "./tenants";

describe("stylesheetUrl", () => {
  it("points to the stylesheet of the tenant served by the suite", () => {
    expect(stylesheetUrl("my tenant")).toBe("/api/tenants/my%20tenant/theme/css");
  });
});

describe("imageUrl", () => {
  it("points to the image of the tenant served by the suite", () => {
    expect(imageUrl("acme", "logo", true, 2)).toBe("/api/tenants/acme/theme/logo?v=2&darkMode=true");
    expect(imageUrl("acme", "favicon", true)).toBe("/api/tenants/acme/theme/favicon");
  });
});

describe("applyTenantStylesheet", () => {
  const stylesheets = () => document.head.querySelectorAll<HTMLLinkElement>("link#tenant-stylesheet");

  afterEach(() => {
    stylesheets().forEach((link) => link.remove());
  });

  it("adds the stylesheet after the existing styles of the page and resolves once it is loaded", async () => {
    const appStyles = document.head.appendChild(document.createElement("style"));
    let loaded = false;

    const applied = applyTenantStylesheet("acme").then(() => (loaded = true));

    const [link] = stylesheets();
    expect(link.rel).toBe("stylesheet");
    expect(link.getAttribute("href")).toBe("/api/tenants/acme/theme/css");
    expect(appStyles.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await Promise.resolve();
    expect(loaded).toBe(false);
    link.dispatchEvent(new Event("load"));
    await applied;
    expect(loaded).toBe(true);
    appStyles.remove();
  });

  it("resolves if the stylesheet can't be loaded - the UI is shown anyway", async () => {
    const applied = applyTenantStylesheet("acme");

    stylesheets()[0].dispatchEvent(new Event("error"));

    await expect(applied).resolves.toBeUndefined();
  });

  it("doesn't add the stylesheet twice when applied repeatedly", () => {
    void applyTenantStylesheet("acme");
    void applyTenantStylesheet("other");

    expect(stylesheets()).toHaveLength(1);
    expect(stylesheets()[0].getAttribute("href")).toBe("/api/tenants/other/theme/css");
  });
});
