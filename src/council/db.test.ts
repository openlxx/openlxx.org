import { mkdtempSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import { describe, expect, it } from "vitest";
import {
  councilDbSettings,
  councilPool,
  councilUnavailableHandler,
  LOCAL_CONNECTION_STRING,
  poolConfig,
} from "./db.js";

const CERT = "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n";

describe("councilDbSettings", () => {
  it("uses the local database with no settings", () => {
    expect(councilDbSettings({})).toEqual({ connectionString: LOCAL_CONNECTION_STRING });
  });

  it("takes the certificate as text or as a path", () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "council-db-test-")), "ca.crt");
    writeFileSync(file, CERT);
    const connectionString = "postgres://u:p@db.example:25060/council";
    expect(
      councilDbSettings({ DB_CONNECTION_STRING: connectionString, DB_CA_CERTIFICATE: CERT }).ca
    ).toBe(CERT);
    expect(
      councilDbSettings({ DB_CONNECTION_STRING: connectionString, DB_CA_CERTIFICATE: file }).ca
    ).toBe(CERT);
  });

  it("names the fix when the certificate is missing or unreadable", () => {
    const DB_CONNECTION_STRING = "postgres://u:p@db.example/council";
    expect(() => councilDbSettings({ DB_CONNECTION_STRING })).toThrow(
      /set it to the database's CA certificate/
    );
    expect(() =>
      councilDbSettings({ DB_CONNECTION_STRING, DB_CA_CERTIFICATE: "/nonexistent/ca.crt" })
    ).toThrow(/cannot be read.*readable path/);
  });
});

describe("poolConfig", () => {
  it("verifies TLS against the certificate, whatever sslmode the URL asks for", () => {
    const config = poolConfig({
      connectionString: "postgres://u:p@db.example:25060/council?sslmode=require",
      ca: CERT,
    });
    expect(config.connectionString).toBe("postgres://u:p@db.example:25060/council");
    expect(config.ssl).toEqual({ ca: CERT, rejectUnauthorized: true });
  });

  it("connects to the local database without TLS", () => {
    expect(poolConfig({ connectionString: LOCAL_CONNECTION_STRING }).ssl).toBe(false);
  });
});

describe("councilUnavailableHandler", () => {
  // Port 1 refuses connections: a council route with no database behind it.
  const serve = async (nodeEnv: string) => {
    const pool = councilPool({ connectionString: "postgres://u:p@127.0.0.1:1/council" });
    const app = express();
    app.get("/council", async (_req, res) => {
      await pool.query("SELECT 1");
      res.send("never");
    });
    app.get("/broken", () => {
      throw new Error("a bug");
    });
    app.use(councilUnavailableHandler(nodeEnv));
    const server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return {
      base,
      close: () => Promise.all([pool.end(), new Promise((resolve) => server.close(resolve))]),
    };
  };

  it("answers 503 with how to start the database", async () => {
    const { base, close } = await serve("development");
    try {
      const response = await fetch(`${base}/council`);
      expect(response.status).toBe(503);
      expect(await response.text()).toContain("make db/up && make db/migrate");
      expect((await fetch(`${base}/broken`)).status).toBe(500);
    } finally {
      await close();
    }
  });

  it("does not show commands in production", async () => {
    const { base, close } = await serve("production");
    try {
      const response = await fetch(`${base}/council`);
      expect(response.status).toBe(503);
      expect(await response.text()).not.toContain("make");
    } finally {
      await close();
    }
  });
});
