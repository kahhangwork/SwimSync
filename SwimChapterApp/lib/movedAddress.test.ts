const TOKEN = "0123456789abcdef0123456789abcdef";
const SECRET = `#access_token=${TOKEN}&refresh_token=${TOKEN}&type=recovery`;
const mockStart = jest.fn();
jest.mock("expo-router/entry", () => mockStart(), { virtual: true });

function open(address: string) {
  const { hostname, pathname, hash } = new URL(address);
  const location = { hostname, pathname, hash, replace: jest.fn() };
  const history = { state: { kept: true }, replaceState: jest.fn() };
  Object.assign(window, { location, history });
  return { location, history };
}
function start(address: string) {
  const page = open(address);
  mockStart.mockClear();
  jest.isolateModules(() => require("../entry"));
  return { to: page.location.replace.mock.calls[0]?.[0] ?? null, started: mockStart.mock.calls.length === 1 };
}

describe("opening the old address", () => {
  it.each(["swimsync.sg", "www.swimsync.sg"])("sends %s to the new sign-in page, and nothing else starts", (host) => {
    for (const path of ["/", "/login", "/home", "/billing/invoice/1", "/classes", "/invoices", "/registered"]) {
      expect(start(`https://${host}${path}`)).toEqual({ to: "https://app.swimchapter.com/login#moved", started: false });
    }
  });

  it("keeps the page for links people were sent", () => {
    for (const path of ["/register", "/welcome", "/privacy", "/forgot-password"]) {
      expect(start(`https://swimsync.sg${path}`).to).toBe(`https://app.swimchapter.com${path}`);
      expect(start(`https://swimsync.sg${path}/`).to).toBe(`https://app.swimchapter.com${path}`);
    }
  });

  it("never passes on a query or a sign-in token", () => {
    for (const path of ["/", "/login", "/welcome", "/register"]) {
      const { to, started } = start(`https://swimsync.sg${path}?token=${TOKEN}${SECRET}`);
      expect(to).not.toContain(TOKEN);
      expect(to).not.toContain("?");
      expect(started).toBe(false);
    }
  });

  it("leaves payment, invitation and password links where they are", () => {
    for (const path of [`/invoice/${TOKEN}`, `/package/${TOKEN}`, `/reset-password${SECRET}`, `/accept-invite${SECRET}`]) {
      expect(start(`https://swimsync.sg${path}`)).toEqual({ to: null, started: true });
    }
  });

  it("does nothing on the new address, on a test computer or on a phone", () => {
    for (const host of ["https://app.swimchapter.com", "http://localhost:8081", "https://swimsync.sg.example.com"]) {
      expect(start(`${host}/login`)).toEqual({ to: null, started: true });
    }
    Object.assign(window, { location: undefined });
    mockStart.mockClear();
    jest.isolateModules(() => require("../entry"));
    expect(mockStart).toHaveBeenCalledTimes(1);
  });
});

describe("arriving at the new sign-in page", () => {
  function arrive(address: string) {
    const page = open(address);
    let came = null;
    jest.isolateModules(() => {
      came = require("./movedAddress").cameFromOldAddress;
    });
    return { came, cleaned: page.history.replaceState.mock.calls };
  }

  it("knows they came from the old address, and clears the mark so the bookmark is clean", () => {
    expect(arrive("https://app.swimchapter.com/login#moved")).toEqual({ came: true, cleaned: [[{ kept: true }, "", "/login"]] });
  });

  it("does nothing on any other visit, and leaves a sign-in link's own details alone", () => {
    expect(arrive("https://app.swimchapter.com/login")).toEqual({ came: false, cleaned: [] });
    expect(arrive(`https://app.swimchapter.com/reset-password${SECRET}`)).toEqual({ came: false, cleaned: [] });
  });
});
