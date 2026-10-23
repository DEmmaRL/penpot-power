function fail(message, details = {}) { return { pass: false, message, details }; }
function ok(details = {}) { return { pass: true, details }; }

export function parseCssDeclarations(css) {
  if (typeof css !== "string") return new Map();
  const declarations = new Map();
  for (const match of css.matchAll(/([\w-]+)\s*:\s*([^;{}]+)\s*;?/g)) declarations.set(match[1].toLowerCase(), match[2].trim());
  return declarations;
}

export function assertCssSemantic(css, required = {}) {
  const declarations = parseCssDeclarations(css);
  for (const [property, expected] of Object.entries(required)) {
    if (!declarations.has(property)) return fail(`missing semantic property ${property}`);
    if (expected instanceof RegExp ? !expected.test(declarations.get(property)) : expected != null && declarations.get(property) !== String(expected)) return fail(`unexpected ${property}`, { expected, actual: declarations.get(property) });
  }
  const semantic = [...declarations.keys()].filter(key => !["width", "height"].includes(key));
  return semantic.length ? ok({ declarations: Object.fromEntries(declarations) }) : fail("CSS contains only width and height");
}

export function assertTokenExport(value) {
  if (!value || !Array.isArray(value.sets) || value.sets.length === 0) return fail("sets must be a non-empty array");
  for (const set of value.sets) {
    if (typeof set.name !== "string" || typeof set.active !== "boolean" || !Array.isArray(set.tokensByType) || !set.tokensByType.length) return fail("token set lacks semantic metadata", { set: set.name });
    if (set.tokensByType.some(group => !group || typeof group.type !== "string" || !Array.isArray(group.tokens) || !group.tokens.length)) return fail("token group is empty or malformed", { set: set.name });
  }
  return ok({ sets: value.sets.length });
}

export function assertSnapshotComplete(snapshot) { return snapshot?.complete && snapshot.fingerprint ? ok() : fail("complete snapshot with fingerprint required"); }
export function runAssertion(assertionId, artifact) {
  if (assertionId.endsWith(".semantic")) return assertionId === "t10.semantic" ? assertTokenExport(artifact) : assertCssSemantic(artifact, { width: /.+/, height: /.+/ });
  const assertion = artifact?.assertions?.[assertionId] ?? artifact?.assertions?.[assertionId.split(".").pop()];
  if (!assertion || assertion.pass !== true || !assertion.observed) return fail("closed assertion evidence is incomplete", { assertionId });
  return ok({ assertionId, observed: assertion.observed });
}
