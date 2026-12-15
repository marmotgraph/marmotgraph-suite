import {
  applyTenantFavicon,
  applyTenantStylesheet,
  applyTenantTitle,
  fetchTenantCopyright,
  imageUrl,
  stylesheetUrl,
} from "./tenants";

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

describe("applyTenantFavicon", () => {
  const images: HTMLImageElement[] = [];
  const OriginalImage = window.Image;

  beforeEach(() => {
    window.Image = class extends OriginalImage {
      constructor() {
        super();
        images.push(this);
      }
    } as typeof Image;
    document.head.innerHTML = '<link href="/favicon.svg" rel="icon" type="image/svg+xml"/>';
  });

  afterEach(() => {
    window.Image = OriginalImage;
    images.length = 0;
    document.head.innerHTML = "";
  });

  const icon = () => document.head.querySelector<HTMLLinkElement>("link[rel='icon']")!;

  it("uses the favicon of the tenant once it is loaded", () => {
    applyTenantFavicon("acme");

    expect(icon().getAttribute("href")).toBe("/favicon.svg");
    images[0].dispatchEvent(new Event("load"));
    expect(icon().getAttribute("href")).toBe("/api/tenants/acme/theme/favicon");
    expect(icon().hasAttribute("type")).toBe(false);
  });

  it("keeps the favicon of the suite if the tenant has none", () => {
    applyTenantFavicon("acme");

    images[0].dispatchEvent(new Event("error"));
    expect(icon().getAttribute("href")).toBe("/favicon.svg");
  });
});

describe("applyTenantTitle", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    document.title = "";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("names the browser tab after the title of the tenant", async () => {
    fetchMock.mockResolvedValue(new Response("ACME"));

    await applyTenantTitle("default");

    expect(fetchMock).toHaveBeenCalledWith("/api/tenants/default/theme/title");
    expect(document.title).toBe("ACME KG Suite");
  });

  it("doesn't replace the title of the tenant worked within", async () => {
    fetchMock.mockResolvedValue(new Response("ACME"));
    document.title = "Other KG Suite";

    await applyTenantTitle("default");

    expect(document.title).toBe("Other KG Suite");
  });

  it("leaves the tab without title if the tenant has none or it can't be loaded", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 404 }));
    await applyTenantTitle("default");
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    await applyTenantTitle("default");

    expect(document.title).toBe("");
  });
});

describe("fetchTenantCopyright", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("provides the copyright notice of the tenant - undefined if there is none or it can't be loaded", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("© ACME"))
      .mockResolvedValueOnce(new Response("", { status: 404 }))
      .mockRejectedValueOnce(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchTenantCopyright("acme")).resolves.toBe("© ACME");
    expect(fetchMock).toHaveBeenCalledWith("/api/tenants/acme/theme/copyright");
    await expect(fetchTenantCopyright("acme")).resolves.toBeUndefined();
    await expect(fetchTenantCopyright("acme")).resolves.toBeUndefined();
  });
});
