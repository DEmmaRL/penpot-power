import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { validateMcpConfig, MCP_SCHEMA } from "../mcp-config.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

function config(servers) {
  return { $schema: MCP_SCHEMA, mcpServers: servers };
}

function errorsFor(servers) {
  return validateMcpConfig(config(servers)).errors.join(" | ");
}

test("the shipped mcp.json is valid", () => {
  const shipped = JSON.parse(readFileSync(join(root, "mcp.json"), "utf8"));
  const result = validateMcpConfig(shipped);
  assert.deepEqual(result.errors, []);
  assert.equal(result.valid, true);
});

test("an empty server list is valid, per the specification", () => {
  assert.equal(validateMcpConfig(config({})).valid, true);
});

test("the placeholder URLs that Kiro rejected are reported as invalid", () => {
  // The exact shape that shipped through 0.2.0: Kiro skipped both servers.
  const previous = {
    "penpot-local": {
      type: "streamable-http",
      url: "http://${PENPOT_LOCAL_HOST:-penpot.localhost}/mcp/stream?userToken=${PENPOT_LOCAL_KEY}"
    },
    "penpot-remote": {
      type: "streamable-http",
      url: "https://${PENPOT_REMOTE_DOMAIN:-design.penpot.app}/mcp/stream?userToken=${PENPOT_REMOTE_KEY}"
    }
  };
  const result = validateMcpConfig(config(previous));
  assert.equal(result.valid, false);
  assert.match(result.errors.join(" | "), /placeholder/);
  assert.match(result.errors.join(" | "), /penpot-local/);
  assert.match(result.errors.join(" | "), /penpot-remote/);
});

test("credentials in a URL query are rejected even when written literally", () => {
  const errors = errorsFor({ remote: { type: "streamable-http", url: "https://design.penpot.app/mcp/stream?userToken=abc123" } });
  assert.match(errors, /credential/);
});

test("a keyless HTTPS URL is valid", () => {
  assert.equal(validateMcpConfig(config({ remote: { type: "streamable-http", url: "https://design.penpot.app/mcp/stream" } })).valid, true);
});

test("plain HTTP is allowed only for loopback hosts", () => {
  const ok = ["http://localhost:4401/mcp", "http://127.0.0.1/mcp", "http://[::1]:4401/mcp"];
  for (const url of ok) {
    assert.equal(validateMcpConfig(config({ s: { type: "streamable-http", url } })).valid, true, url);
  }
  for (const url of ["http://penpot.localhost/mcp/stream", "http://example.com/mcp"]) {
    assert.match(errorsFor({ s: { type: "streamable-http", url } }), /HTTPS/, url);
  }
});

test("user information and fragments in a URL are rejected", () => {
  assert.match(errorsFor({ s: { type: "streamable-http", url: "https://user:pw@example.com/mcp" } }), /user information/);
  assert.match(errorsFor({ s: { type: "streamable-http", url: "https://example.com/mcp#frag" } }), /fragment/);
});

test("unknown fields and unknown types make a server invalid", () => {
  assert.match(errorsFor({ s: { type: "streamable-http", url: "https://example.com/mcp", disabled: true } }), /unknown field/);
  assert.match(errorsFor({ s: { type: "websocket", url: "wss://example.com" } }), /type/);
  assert.match(errorsFor({ s: { url: "https://example.com/mcp" } }), /type/);
});

test("headers may not carry placeholders or credentials", () => {
  const base = { type: "streamable-http", url: "https://example.com/mcp" };
  assert.match(errorsFor({ s: { ...base, headers: { "X-Tenant": "${TENANT}" } } }), /placeholder/);
  assert.match(errorsFor({ s: { ...base, headers: { Authorization: "Bearer x" } } }), /credential/);
  assert.equal(validateMcpConfig(config({ s: { ...base, headers: { "X-Tenant": "public" } } })).valid, true);
});

test("a stdio command is one token and may not be expanded", () => {
  assert.equal(validateMcpConfig(config({ s: { type: "stdio", command: "./bin/server", args: ["--x"] } })).valid, true);
  assert.match(errorsFor({ s: { type: "stdio", command: "node server.js" } }), /single token/);
  assert.match(errorsFor({ s: { type: "stdio", command: "${HOME}/server" } }), /placeholder/);
  assert.match(errorsFor({ s: { type: "stdio", command: "x", env: { PLUGIN_ROOT: "/tmp" } } }), /reserved/);
});

test("the schema identifier and top-level shape are enforced", () => {
  assert.equal(validateMcpConfig({ mcpServers: {} }).valid, false);
  assert.equal(validateMcpConfig({ $schema: "https://example.com/other.json", mcpServers: {} }).valid, false);
  assert.equal(validateMcpConfig({ $schema: MCP_SCHEMA, mcpServers: {}, extra: 1 }).valid, false);
  assert.equal(validateMcpConfig(null).valid, false);
});
