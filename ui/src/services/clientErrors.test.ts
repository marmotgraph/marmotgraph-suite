import { vi } from "vitest";
import { send } from "./http";
import { ClientError, clientErrorCommit, enableClientErrorReporting, reportClientError } from "./clientErrors";

vi.mock("./http", () => ({ send: vi.fn() }));

const error = (message: string): ClientError => ({ source: "render", message, stack: `${message}\n    at Sye (index.js:600:12)`, url: "/admin/tenants" });

beforeEach(() => {
  vi.mocked(send).mockReset();
});

// The reporting is enabled once for the module - the test of the errors before it has to come first
describe("reportClientError", () => {
  it("doesn't report anything before the user is logged in", async () => {
    expect(await reportClientError(error("Before the login"))).toBeUndefined();
    expect(clientErrorCommit()).toBeUndefined();
    expect(send).not.toHaveBeenCalled();
  });

  it("reports the error with the token of the user and the commit", async () => {
    enableClientErrorReporting({ getAccessToken: () => Promise.resolve("token"), commit: "b0b6cbe" });
    vi.mocked(send).mockResolvedValue({ id: "a54449b1ff1e" });

    expect(await reportClientError(error("First"))).toBe("a54449b1ff1e");
    expect(send).toHaveBeenCalledWith("POST", "/api/client-errors", "report the error", "token", expect.objectContaining({ message: "First", commit: "b0b6cbe" }));
    expect(clientErrorCommit()).toBe("b0b6cbe");
  });

  it("reports the same error only once", async () => {
    vi.mocked(send).mockResolvedValue({ id: "0365da375f6a" });

    const [first, second] = await Promise.all([reportClientError(error("Twice")), reportClientError(error("Twice"))]);

    expect(first).toBe("0365da375f6a");
    expect(second).toBe("0365da375f6a");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("reports an error again if reporting it failed", async () => {
    vi.mocked(send).mockRejectedValueOnce(new Error("Failed to report the error (503)")).mockResolvedValue({ id: "52084f74ea98" });

    expect(await reportClientError(error("Retried"))).toBeUndefined();
    expect(await reportClientError(error("Retried"))).toBe("52084f74ea98");
  });
});
