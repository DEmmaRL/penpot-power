// Token contract validation shared by both compilers.
//
// Exit codes are part of the CLI contract: 2 usage, 3 input, 4 semantic,
// 5 collision. Callers map a result through validationExitCode.

const TYPES = new Set([
  "color",
  "dimension",
  "spacing",
  "sizing",
  "borderRadius",
  "borderWidth",
  "fontSizes",
  "fontSize",
  "fontFamily",
  "fontFamilies",
  "fontWeight",
  "fontWeights",
  "opacity",
  "number",
  "rotation",
  "shadow",
  "typography"
]);

const DIMENSION_TYPES = new Set([
  "dimension",
  "spacing",
  "sizing",
  "borderRadius",
  "borderWidth",
  "fontSizes",
  "fontSize",
  "letterSpacing"
]);

const DIMENSION_VALUE = /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|rem|em|%|vh|vw|vmin|vmax|pt|pc|in|cm|mm)?$/i;

export const TOKEN_EXIT_CODES = Object.freeze({ usage: 2, input: 3, semantic: 4, collision: 5 });

function err(code, path, message) {
  return { code, path, message };
}

function validDimension(value) {
  return typeof value === "number" || (typeof value === "string" && DIMENSION_VALUE.test(value.trim()));
}

function aliasTarget(value) {
  return typeof value === "string" && /^\{[^{}]+\}$/.test(value) ? value.slice(1, -1) : null;
}

/**
 * "color.primary" and "color.primary.hover" cannot both exist: one name would
 * have to be a leaf and a branch at once.
 */
function addLeafCollision(names, path, errors) {
  for (const other of names) {
    if (other === path) continue;
    if (other.startsWith(`${path}.`) || path.startsWith(`${other}.`)) {
      errors.push(err("collision", path, `leaf/branch collision with ${other}`));
    }
  }
}

function walkDtcg(node, path = [], inheritedType = null, out = [], leaves = new Map()) {
  if (!node || typeof node !== "object" || Array.isArray(node)) return out;

  const name = path.join(".");
  const type = node.$type || inheritedType;

  if (Object.hasOwn(node, "$value")) {
    if (!name) out.push(err("collision", "$", "root cannot be a token"));
    addLeafCollision(leaves.keys(), name, out);
    leaves.set(name, { type, value: node.$value });

    if (!type || !TYPES.has(type)) out.push(err("semantic", `${name}.$type`, "unknown or missing token type"));

    const badDimension =
      DIMENSION_TYPES.has(type) && !validDimension(node.$value) && aliasTarget(node.$value) === null;
    if (badDimension) {
      out.push(err("semantic", `${name}.$value`, "dimension requires a number or supported unit"));
    }

    const alsoBranch = Object.entries(node).some(
      ([key, value]) => !key.startsWith("$") && value && typeof value === "object"
    );
    if (alsoBranch) out.push(err("collision", name, "token cannot also be a branch"));
    return out;
  }

  for (const [key, value] of Object.entries(node)) {
    if (key.startsWith("$") && key !== "$type") continue;
    walkDtcg(value, [...path, key], type, out, leaves);
  }
  return out;
}

function validateAliases(entries, errors, pathPrefix = "") {
  const byName = new Map(entries.map(entry => [entry.name, entry]));
  const graph = new Map();

  for (const entry of entries) {
    const target = aliasTarget(entry.value);
    if (!target) continue;

    // A reference to a renamed prefix token resolves to its ".base" leaf.
    const targetEntry = byName.get(target) || byName.get(`${target}.base`);
    if (!targetEntry) {
      errors.push(err("semantic", `${pathPrefix}${entry.name}.value`, `missing alias target ${target}`));
    } else if (entry.type && targetEntry.type && entry.type !== targetEntry.type) {
      errors.push(err("semantic", `${pathPrefix}${entry.name}.value`, `alias type mismatch with ${target}`));
    }
    graph.set(entry.name, targetEntry?.name || target);
  }

  for (const start of graph.keys()) {
    const seen = new Set([start]);
    let current = start;
    while (graph.has(current)) {
      current = graph.get(current);
      if (seen.has(current)) {
        errors.push(err("semantic", `${pathPrefix}${start}.value`, "cyclic alias"));
        break;
      }
      seen.add(current);
    }
  }
}

function flattenSets(data) {
  const out = [];
  for (const [setIndex, set] of (data.sets || []).entries()) {
    for (const group of set.tokensByType || []) {
      const type = Array.isArray(group) ? group[0] : group.type;
      const tokens = (Array.isArray(group) ? group[1] : group.tokens) || [];
      for (const token of tokens) {
        out.push({ ...token, type, setIndex, active: set.active });
      }
    }
  }
  return out;
}

function validateSets(data, errors) {
  if (!data.sets.length) errors.push(err("input", "sets", "sets must be non-empty"));

  for (const [index, set] of (data.sets || []).entries()) {
    if (!set || typeof set.name !== "string" || !set.name) {
      errors.push(err("semantic", `sets[${index}].name`, "set name is required"));
    }
    if (typeof set?.active !== "boolean") {
      errors.push(err("semantic", `sets[${index}].active`, "active must be boolean"));
    }
  }

  const tokens = flattenSets(data);
  const bySet = new Map();

  for (const token of tokens) {
    const names = bySet.get(token.setIndex) || new Set();
    const path = `sets[${token.setIndex}].${token.name || "<missing>"}`;

    if (!token.name || typeof token.name !== "string") {
      errors.push(err("semantic", `${path}.name`, "token name is required"));
    } else {
      addLeafCollision(names, token.name, errors);
      if (names.has(token.name)) errors.push(err("collision", path, "duplicate token name"));
      names.add(token.name);
    }
    bySet.set(token.setIndex, names);

    if (!TYPES.has(token.type)) errors.push(err("semantic", `${path}.type`, "unknown token type"));
    if (token.value == null && token.resolvedValue == null) {
      errors.push(err("semantic", `${path}.value`, "token value is required"));
    }

    const value = token.value ?? token.resolvedValue;
    if (DIMENSION_TYPES.has(token.type) && aliasTarget(value) === null && !validDimension(value)) {
      errors.push(err("semantic", `${path}.value`, "dimension requires a number or supported unit"));
    }
  }

  // Active-set precedence is deterministic: a later active set may override an
  // exact name, but a leaf/branch collision within one set remains an error.
  const active = tokens.filter(token => token.active && typeof token.name === "string");
  validateAliases(active, errors, "");
  return tokens;
}

export function validateTokens(data, options = {}) {
  const errors = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { valid: false, errors: [err("input", "$", "token input must be an object")] };
  }

  let tokens = null;
  if (Array.isArray(data.sets)) {
    tokens = validateSets(data, errors);
  } else {
    const leaves = new Map();
    walkDtcg(data, [], null, errors, leaves);
    validateAliases([...leaves.entries()].map(([name, value]) => ({ name, ...value })), errors);
  }

  const unroundTrippable =
    options.requireRoundTrip && tokens?.some(token => !/^[a-zA-Z0-9._-]+$/.test(token.name));
  if (unroundTrippable) errors.push(err("semantic", "tokens", "token names are not round-trippable"));

  return { valid: errors.length === 0, errors };
}

export function validationExitCode(result) {
  if (result.valid) return 0;
  const codes = new Set(result.errors.map(error => error.code));
  if (codes.has("collision")) return TOKEN_EXIT_CODES.collision;
  if (codes.has("semantic")) return TOKEN_EXIT_CODES.semantic;
  return TOKEN_EXIT_CODES.input;
}

export function validationMessage(result) {
  return result.errors.map(error => `${error.path}: ${error.message}`).join("\n");
}
