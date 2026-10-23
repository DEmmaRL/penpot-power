const SECRET_KEY = /(?:authorization|userToken|token|api[-_]?key|secret|password|credential|prompt|execute[_-]?code)/i;
const URL_WITH_SECRET = /https?:\/\/[^\s"']+(?:userToken|token|key|secret)=/i;

export function redact(value, options = {}) {
  const seen = options.seen || new WeakSet();
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    if (URL_WITH_SECRET.test(value)) return "[REDACTED_URL]";
    if (/^https?:\/\//i.test(value) && options.redactUrls !== false) return "[REDACTED_URL]";
    if (/<(?:script|svg)[\s>]/i.test(value) || /execute[_-]?code/i.test(value)) return "[REDACTED_CODE]";
    return value.length > (options.maxString ?? 500) ? `${value.slice(0, options.maxString ?? 500)}…` : value;
  }
  if (typeof value !== "object") return value;
  if (seen.has(value)) return "[REDACTED_CYCLE]";
  seen.add(value);
  if (Array.isArray(value)) return value.map(item => redact(item, { ...options, seen }));
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = SECRET_KEY.test(key) ? "[REDACTED]" : redact(item, { ...options, seen });
  }
  return out;
}

export function assertNoSecrets(value, path = "$", errors = []) {
  if (typeof value === "string") {
    if (URL_WITH_SECRET.test(value) || /(?:Bearer\s+|sk-[A-Za-z0-9]|gh[pousr]_[A-Za-z0-9])/i.test(value)) errors.push(path);
    return errors;
  }
  if (!value || typeof value !== "object") return errors;
  for (const [key, item] of Object.entries(value)) {
    if (SECRET_KEY.test(key)) errors.push(`${path}.${key}`);
    else assertNoSecrets(item, `${path}.${key}`, errors);
  }
  return errors;
}

export function safeDiagnostic(error, context = {}) {
  const message = error instanceof Error ? error.message : String(error ?? "Unknown error");
  return redact({
    code: context.code || "validation-error",
    path: context.path || "$",
    message: message.replace(/\b(?:Bearer\s+)?[A-Za-z0-9_=-]{24,}\b/g, "[REDACTED]"),
    ...context
  });
}
