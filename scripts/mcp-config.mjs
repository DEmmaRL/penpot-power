// Validates mcp.json against the Agent Plugins 1.0.0 rules that the JSON schema leaves to
// the specification text (section 7.2). Clients such as Kiro enforce these and skip the
// whole server entry when one fails, so a violation silently removes the server.
//
//   - url, headers and command are never placeholder-expanded, so a "${VAR}" stays literal
//   - a package must not embed credentials, in the URL or in headers
//   - non-loopback endpoints must use HTTPS
//   - server entries are closed: an unknown field or type invalidates the entry
export const MCP_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json";

const PLACEHOLDER = /\$\{[^}]*\}/;
const SECRET_QUERY = /^(?:user_?token|token|access_?token|api_?key|key|secret|password|auth)$/i;
const SECRET_HEADER = /^(?:authorization|proxy-authorization|cookie|x-api-key|x-auth-token)$/i;
const RESERVED_ENV = new Set(["PLUGIN_ROOT", "PLUGIN_DATA"]);

const FIELDS = {
  stdio: new Set(["type", "command", "args", "env", "cwd"]),
  "streamable-http": new Set(["type", "url", "headers"]),
  sse: new Set(["type", "url", "headers"])
};

function isLoopbackHost(hostname) {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  return host === "localhost" || host === "::1" || /^127(?:\.\d{1,3}){3}$/.test(host);
}

function checkUrl(name, value, errors) {
  if (typeof value !== "string" || !value) {
    errors.push(`${name}: url must be a non-empty string`);
    return;
  }
  if (PLACEHOLDER.test(value)) {
    errors.push(`${name}: url contains a placeholder; clients do not expand placeholders in url`);
    return;
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    errors.push(`${name}: url is not an absolute URL`);
    return;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") errors.push(`${name}: url must be HTTP or HTTPS`);
  if (url.username || url.password) errors.push(`${name}: url must not contain user information`);
  if (url.hash) errors.push(`${name}: url must not contain a fragment`);
  if (url.protocol === "http:" && !isLoopbackHost(url.hostname)) {
    errors.push(`${name}: non-loopback endpoints must use HTTPS (HTTP only for localhost or a loopback IP)`);
  }
  for (const key of url.searchParams.keys()) {
    if (SECRET_QUERY.test(key)) errors.push(`${name}: url carries a credential in "${key}"; a package must not embed secrets`);
  }
}

function checkHeaders(name, headers, errors) {
  if (headers === undefined) return;
  if (!headers || typeof headers !== "object" || Array.isArray(headers)) {
    errors.push(`${name}: headers must be an object of strings`);
    return;
  }
  const seen = new Set();
  for (const [key, value] of Object.entries(headers)) {
    if (typeof value !== "string") errors.push(`${name}: header "${key}" must be a string`);
    if (seen.has(key.toLowerCase())) errors.push(`${name}: header "${key}" is repeated under different casing`);
    seen.add(key.toLowerCase());
    if (PLACEHOLDER.test(key) || PLACEHOLDER.test(String(value))) {
      errors.push(`${name}: header "${key}" contains a placeholder; clients do not expand them`);
    }
    if (SECRET_HEADER.test(key)) errors.push(`${name}: header "${key}" would embed a credential in the package`);
  }
}

function checkStdio(name, server, errors) {
  if (typeof server.command !== "string" || !server.command) {
    errors.push(`${name}: command is required`);
    return;
  }
  if (PLACEHOLDER.test(server.command)) errors.push(`${name}: command contains a placeholder; it is never expanded`);
  if (/\s/.test(server.command)) errors.push(`${name}: command must be a single token, not a shell string`);
  if (server.args !== undefined && !(Array.isArray(server.args) && server.args.every(a => typeof a === "string"))) {
    errors.push(`${name}: args must be an array of strings`);
  }
  for (const key of Object.keys(server.env || {})) {
    if (RESERVED_ENV.has(key)) errors.push(`${name}: env must not set the reserved variable ${key}`);
  }
}

export function validateMcpConfig(config) {
  const errors = [];
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    return { valid: false, errors: ["mcp.json must be a JSON object"] };
  }
  for (const key of Object.keys(config)) {
    if (key !== "$schema" && key !== "mcpServers") errors.push(`top-level field "${key}" is not allowed`);
  }
  if (config.$schema !== MCP_SCHEMA) errors.push(`$schema must be ${MCP_SCHEMA}`);
  const servers = config.mcpServers;
  if (!servers || typeof servers !== "object" || Array.isArray(servers)) {
    errors.push("mcpServers must be an object");
    return { valid: false, errors };
  }

  for (const [name, server] of Object.entries(servers)) {
    if (!server || typeof server !== "object" || Array.isArray(server)) {
      errors.push(`${name}: server entry must be an object`);
      continue;
    }
    const allowed = FIELDS[server.type];
    if (!allowed) {
      errors.push(`${name}: type must be one of ${Object.keys(FIELDS).join(", ")}`);
      continue;
    }
    for (const key of Object.keys(server)) {
      if (!allowed.has(key)) errors.push(`${name}: unknown field "${key}" for type ${server.type}`);
    }
    if (server.type === "stdio") {
      checkStdio(name, server, errors);
    } else {
      checkUrl(name, server.url, errors);
      checkHeaders(name, server.headers, errors);
    }
  }
  return { valid: errors.length === 0, errors };
}
