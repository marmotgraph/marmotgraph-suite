import { isEveryAuthenticatedUser, parseClaims, sortByName } from "./userGroups";

describe("parseClaims", () => {
  it("accepts non-empty JSON objects only", () => {
    expect(parseClaims('{"groups": ["^/a$"]}')).toEqual({ claims: { groups: ["^/a$"] } });
    expect(parseClaims("[1]").error).toBe("The claims have to be a JSON object");
    expect(parseClaims("{}").error).toBe("The claims must not be empty");
    expect(parseClaims(" ").error).toBe("The claims are required");
    expect(parseClaims("{").error).toBeDefined();
  });
});

describe("isEveryAuthenticatedUser", () => {
  it("only matches the claims of every authenticated user", () => {
    expect(isEveryAuthenticatedUser({ authenticated: true })).toBe(true);
    expect(isEveryAuthenticatedUser({ authenticated: true, groups: [] })).toBe(false);
    expect(isEveryAuthenticatedUser(undefined)).toBe(false);
  });
});

describe("sortByName", () => {
  it("sorts the ids by the names of their groups with unknown ones last", () => {
    const groups = [
      { id: "1", name: "Owners", claims: {} },
      { id: "2", name: "Curators", claims: {} },
    ];
    expect(sortByName(["x", "1", "2"], groups)).toEqual(["2", "1", "x"]);
  });
});
