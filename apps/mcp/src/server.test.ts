import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { initializeDatabase } from "../../api/src/initialize-database.ts";
import { createApp } from "../../api/src/app.ts";

const cwd = fileURLToPath(new URL("../", import.meta.url));

test("entrypoint refuses to start without explicit fictional-data approval", () => {
  const child = spawnSync(process.execPath, ["--import", "tsx", "src/server.ts"], {
    cwd, env: { ...process.env, PORT_HOPPER_MCP_ALLOW_FICTIONAL_DATA: "0" }, encoding: "utf8", timeout: 5000,
  });
  assert.equal(child.status, 1);
  assert.equal(child.stdout, "");
  assert.match(child.stderr, /MCP disabled/);
});

test("stdio discovery and read tools use persisted application records", async () => {
  const directory = mkdtempSync(join(tmpdir(), "porthopper-mcp-"));
  const file = join(directory, "test.sqlite");
  const db = new DatabaseSync(file);
  const client = new Client({ name: "porthopper-test", version: "0.0.0" });
  try {
    initializeDatabase(db);
    const response = await createApp(db).request("/api/voyages", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playerId: "CUS-1001", portId: "PRT-1001", vesselId: "VSL-1001" }),
    });
    assert.equal(response.status, 201);
    const voyage = await response.json();
    await client.connect(new StdioClientTransport({ command: process.execPath, cwd, args: [
      "--import", "tsx", "--input-type=module", "-e", `
      import { DatabaseSync } from 'node:sqlite';
      import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
      import { createServer } from './src/tools.ts';
      await createServer(new DatabaseSync(process.argv[1], { readOnly: true })).connect(new StdioServerTransport());
      `, file,
    ] }));
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(({ name }) => name).sort(), [
      "get_porthopper_customer", "list_porthopper_customers", "list_porthopper_voyages",
    ]);
    assert.ok(tools.every(({ annotations }) => annotations?.readOnlyHint));
    const call = (name: string, args: Record<string, unknown>) => client.callTool({ name, arguments: args });
    assert.deepEqual((await call("list_porthopper_customers", { limit: 1 })).structuredContent, {
      customers: [{ id: "CUS-1001", name: "Lena Hoffmann", status: "Active" }],
    });
    assert.deepEqual((await call("get_porthopper_customer", { customerId: "CUS-1001" })).structuredContent, {
      customer: { id: "CUS-1001", name: "Lena Hoffmann", status: "Active", billingCountry: "DE" },
    });
    assert.deepEqual((await call("list_porthopper_voyages", { customerId: "CUS-1001" })).structuredContent, {
      voyages: [{ id: voyage.id, customerId: "CUS-1001", customerName: "Lena Hoffmann", vesselName: "Harbor Wren",
        portName: "Hamburg", performanceCountry: "DE", startedAt: voyage.startedAt, durationSeconds: null, usageSubmissionStatus: null }],
    });
    assert.deepEqual((await call("list_porthopper_voyages", { customerId: "CUS-1002" })).structuredContent, { voyages: [] });
    assert.equal((await call("list_porthopper_customers", { limit: 26 })).isError, true);
    assert.equal((await call("get_porthopper_customer", {})).isError, true);
    assert.equal((await call("get_porthopper_customer", { customerId: "CUS-9999" })).isError, true);
  } finally {
    await client.close();
    db.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
