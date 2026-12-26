// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("dotenv", () => ({
  default: { config: () => ({}) },
  config: () => ({}),
}));

// Keep a real libSQL file client backing mocked Turso credentials so we test the
// exact @libsql/client adapter, transactions, executeMultiple, and row mapping.
const mockLibsqlTarget = { url: "" };

vi.mock("@libsql/client", async () => {
  const actual = await vi.importActual<typeof import("@libsql/client")>("@libsql/client");
  return {
    ...actual,
    createClient: (config: { url: string; authToken?: string }) => {
      if (config.url === "libsql://test-turso.example.turso.io" && mockLibsqlTarget.url) {
        return actual.createClient({ url: mockLibsqlTarget.url });
      }
      return actual.createClient(config);
    },
  };
});

async function startTestServer(app: ReturnType<typeof import("../../server/index.js").createApp>) {
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  return {
    server,
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe("hosting readiness (Turso, production mode, proxy rate limits, Ollama availability)", () => {
  const originalEnv = { ...process.env };
  let tmpDir = "";

  beforeEach(() => {
    vi.clearAllMocks();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "studymate-hosting-"));
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    delete process.env.RENDER;
    delete process.env.OLLAMA_URL;
    delete process.env.TRUST_PROXY;
    process.env.NODE_ENV = "test";
    process.env.JWT_SECRET = "hosting-test-jwt-secret-that-is-plenty-long";
    process.env.DATABASE_PATH = path.join(tmpDir, "local.db");
    mockLibsqlTarget.url = "";
  });

  afterEach(async () => {
    const { closeDb } = await import("../../server/db.js");
    try {
      closeDb();
    } catch {
      // Ignore cleanup errors
    }
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Windows may hold file handle briefly
    }
  });

  it("uses Turso when both TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are set and creates tables automatically", async () => {
    const libsqlFile = path.join(tmpDir, "turso-sim.db");
    mockLibsqlTarget.url = `file:${libsqlFile.replace(/\\/g, "/")}`;
    process.env.TURSO_DATABASE_URL = "libsql://test-turso.example.turso.io";
    process.env.TURSO_AUTH_TOKEN = "super-secret-turso-token-value-123456";
    // Point local DATABASE_PATH to a non-existent folder to prove local SQLite is never created
    process.env.DATABASE_PATH = path.join(tmpDir, "should-not-exist", "local.db");

    const { closeDb, getDbMode, getDbPath, initDb } = await import("../../server/db.js");
    const { createApp } = await import("../../server/index.js");

    closeDb();
    await initDb();
    expect(getDbMode()).toBe("turso");
    expect(getDbPath()).toBe("Turso");
    expect(fs.existsSync(path.join(tmpDir, "should-not-exist"))).toBe(false);

    const app = createApp();
    const srv = await startTestServer(app);
    try {
      const signup = await fetch(`${srv.base}/api/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "turso@example.com", password: "Password123" }),
      });
      expect(signup.status).toBe(201);
      const cookie = (signup.headers.get("set-cookie") ?? "").split(";")[0];

      const createSub = await fetch(`${srv.base}/api/subjects`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ name: "Networks", kind: "college", isGenerated: false }),
      });
      expect(createSub.status).toBe(201);

      // Reconnect and verify persistence across restarts
      closeDb();
      await initDb();

      const boot = await fetch(`${srv.base}/api/bootstrap`, {
        headers: { Cookie: cookie },
      });
      expect(boot.status).toBe(200);
      const bootBody = await boot.json();
      expect(bootBody.subjects).toHaveLength(1);
      expect(bootBody.subjects[0].name).toBe("Networks");
    } finally {
      await srv.close();
    }
  });

  it("falls back to local SQLite and never leaks secrets when only one Turso variable is set", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    process.env.TURSO_DATABASE_URL = "libsql://partial-only.example.turso.io";
    delete process.env.TURSO_AUTH_TOKEN;

    const { closeDb, getDbMode, initDb } = await import("../../server/db.js");
    const { sanitizeSecretValues } = await import("../../server/auth.js");

    closeDb();
    await initDb();
    expect(getDbMode()).toBe("sqlite");
    expect(warnSpy.mock.calls.flat().join(" ")).not.toContain("partial-only.example.turso.io");

    process.env.TURSO_AUTH_TOKEN = "secret-turso-token-abc123";
    const cleaned = sanitizeSecretValues(
      `boom ${process.env.TURSO_AUTH_TOKEN} ${process.env.TURSO_DATABASE_URL} ${process.env.JWT_SECRET}`,
    );
    expect(cleaned).not.toContain(process.env.TURSO_AUTH_TOKEN);
    expect(cleaned).not.toContain(process.env.TURSO_DATABASE_URL);
    expect(cleaned).not.toContain(process.env.JWT_SECRET!);
  });

  it("sets Secure cookies, applies proxy-aware rate limits, and serves the built frontend in production", async () => {
    process.env.NODE_ENV = "production";
    const { closeDb, initDb } = await import("../../server/db.js");
    const { createApp } = await import("../../server/index.js");

    closeDb();
    await initDb();
    const app = createApp();
    expect(app.get("trust proxy")).toBe(1);

    const srv = await startTestServer(app);
    try {
      // 1. Serves built SPA index.html on / and client-side deep links
      const home = await fetch(`${srv.base}/`);
      expect(home.status).toBe(200);
      expect(home.headers.get("content-type")).toContain("text/html");
      expect(home.headers.get("cache-control")).toContain("no-cache");
      const html = await home.text();
      expect(html).toContain("<!DOCTYPE html>");

      const deepLink = await fetch(`${srv.base}/subjects/sub-example`);
      expect(deepLink.status).toBe(200);
      expect(deepLink.headers.get("content-type")).toContain("text/html");

      // 2. Unknown /api route never falls back to index.html (401 unauthenticated JSON, 404 authenticated JSON)
      const missingApiUnauth = await fetch(`${srv.base}/api/does-not-exist`);
      expect(missingApiUnauth.status).toBe(401);
      expect(missingApiUnauth.headers.get("content-type")).toContain("application/json");

      // 3. Auth cookie includes Secure, HttpOnly, SameSite=Lax in production
      const signup = await fetch(`${srv.base}/api/auth/signup`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Forwarded-For": "203.0.113.10",
        },
        body: JSON.stringify({ email: "prod@example.com", password: "Password123" }),
      });
      expect(signup.status).toBe(201);
      const setCookie = signup.headers.get("set-cookie") ?? "";
      expect(setCookie).toMatch(/HttpOnly/i);
      expect(setCookie).toMatch(/SameSite=Lax/i);
      expect(setCookie).toMatch(/Secure/i);
      const cookieHeader = setCookie.split(";")[0];

      const missingApiAuth = await fetch(`${srv.base}/api/does-not-exist`, {
        headers: { Cookie: cookieHeader },
      });
      expect(missingApiAuth.status).toBe(404);
      expect(missingApiAuth.headers.get("content-type")).toContain("application/json");

      // 4. Proxy-aware rate limiting: 19 more attempts from same IP hit 429 on 21st request,
      // while a different X-Forwarded-For IP still succeeds.
      for (let i = 0; i < 19; i += 1) {
        const res = await fetch(`${srv.base}/api/auth/login`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Forwarded-For": "203.0.113.10",
          },
          body: JSON.stringify({ email: "nobody@example.com", password: "wrong" }),
        });
        expect(res.status).toBe(401);
      }
      const blocked = await fetch(`${srv.base}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Forwarded-For": "203.0.113.10",
        },
        body: JSON.stringify({ email: "nobody@example.com", password: "wrong" }),
      });
      expect(blocked.status).toBe(429);

      const otherUser = await fetch(`${srv.base}/api/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Forwarded-For": "203.0.113.99",
        },
        body: JSON.stringify({ email: "nobody@example.com", password: "wrong" }),
      });
      expect(otherUser.status).toBe(401);
    } finally {
      await srv.close();
    }
  });

  it("exposes Ollama in /api/chat/providers only when it is reachable (never on Render without OLLAMA_URL)", async () => {
    const { closeDb, initDb } = await import("../../server/db.js");
    const { isOllamaAvailable } = await import("../../server/chat-providers.js");
    const { createApp } = await import("../../server/index.js");

    closeDb();
    await initDb();
    const app = createApp();
    const srv = await startTestServer(app);

    try {
      const signup = await fetch(`${srv.base}/api/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "ollama@example.com", password: "Password123" }),
      });
      const cookie = (signup.headers.get("set-cookie") ?? "").split(";")[0];

      // On Render without OLLAMA_URL -> always false without probing
      process.env.RENDER = "true";
      delete process.env.OLLAMA_URL;
      expect(await isOllamaAvailable({ force: true })).toBe(false);

      const renderRes = await fetch(`${srv.base}/api/chat/providers`, {
        headers: { Cookie: cookie },
      });
      expect(renderRes.status).toBe(200);
      const renderBody = await renderRes.json();
      expect(renderBody.ollamaAvailable).toBe(false);
      expect(renderBody.providers).toEqual(["gemini", "groq"]);

      // When a local Ollama /api/tags endpoint responds 200 -> ollamaAvailable is true
      delete process.env.RENDER;
      const realFetch = globalThis.fetch;
      vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith("/api/tags")) {
          return new Response(JSON.stringify({ models: [{ name: "llama3.2" }] }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return realFetch(input, init);
      });

      expect(await isOllamaAvailable({ force: true })).toBe(true);
      const localRes = await realFetch(`${srv.base}/api/chat/providers`, {
        headers: { Cookie: cookie },
      });
      const localBody = await localRes.json();
      expect(localBody.ollamaAvailable).toBe(true);
      expect(localBody.providers).toEqual(["gemini", "groq", "ollama"]);
    } finally {
      await srv.close();
    }
  });
});
