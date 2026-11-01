// Closed assertion set. Every task names one of these; none of them execute
// task-supplied code.

function fail(message, details = {}) {
  return { pass: false, message, details };
}

function ok(details = {}) {
  return { pass: true, details };
}

export function parseCssDeclarations(css) {
  if (typeof css !== "string") return new Map();
  const declarations = new Map();
  for (const match of css.matchAll(/([\w-]+)\s*:\s*([^;{}]+)\s*;?/g)) {
    declarations.set(match[1].toLowerCase(), match[2].trim());
  }
  return declarations;
}

function declarationMatches(expected, actual) {
  if (expected instanceof RegExp) return expected.test(actual);
  if (expected == null) return true;
  return actual === String(expected);
}

/**
 * Requires the declarations the task asked for, and at least one declaration
 * beyond width/height. CSS containing only a box size proves nothing about a
 * design-to-code extraction.
 */
export function assertCssSemantic(css, required = {}) {
  const declarations = parseCssDeclarations(css);

  for (const [property, expected] of Object.entries(required)) {
    if (!declarations.has(property)) return fail(`missing semantic property ${property}`);
    const actual = declarations.get(property);
    if (!declarationMatches(expected, actual)) {
      return fail(`unexpected ${property}`, { expected, actual });
    }
  }

  const semantic = [...declarations.keys()].filter(key => !["width", "height"].includes(key));
  if (!semantic.length) return fail("CSS contains only width and height");
  return ok({ declarations: Object.fromEntries(declarations) });
}

export function assertTokenExport(value) {
  if (!value || !Array.isArray(value.sets) || value.sets.length === 0) {
    return fail("sets must be a non-empty array");
  }

  for (const set of value.sets) {
    const described =
      typeof set.name === "string" &&
      typeof set.active === "boolean" &&
      Array.isArray(set.tokensByType) &&
      set.tokensByType.length;
    if (!described) return fail("token set lacks semantic metadata", { set: set.name });

    const malformed = set.tokensByType.some(
      group => !group || typeof group.type !== "string" || !Array.isArray(group.tokens) || !group.tokens.length
    );
    if (malformed) return fail("token group is empty or malformed", { set: set.name });
  }

  return ok({ sets: value.sets.length });
}

export function assertSnapshotComplete(snapshot) {
  if (snapshot?.complete && snapshot.fingerprint) return ok();
  return fail("complete snapshot with fingerprint required");
}

export function runAssertion(assertionId, artifact) {
  if (assertionId.endsWith(".semantic")) {
    if (assertionId === "t10.semantic") return assertTokenExport(artifact);
    return assertCssSemantic(artifact, { width: /.+/, height: /.+/ });
  }

  const assertion =
    artifact?.assertions?.[assertionId] ?? artifact?.assertions?.[assertionId.split(".").pop()];
  if (!assertion || assertion.pass !== true || !assertion.observed) {
    return fail("closed assertion evidence is incomplete", { assertionId });
  }
  return ok({ assertionId, observed: assertion.observed });
}
