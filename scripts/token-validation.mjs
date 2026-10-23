const TYPES = new Set(["color", "dimension", "spacing", "sizing", "borderRadius", "borderWidth", "fontSizes", "fontSize", "fontFamily", "fontFamilies", "fontWeight", "fontWeights", "opacity", "number", "rotation", "shadow", "typography"]);
const DIMENSION_TYPES = new Set(["dimension", "spacing", "sizing", "borderRadius", "borderWidth", "fontSizes", "fontSize", "letterSpacing"]);
export const TOKEN_EXIT_CODES = Object.freeze({ usage: 2, input: 3, semantic: 4, collision: 5 });

function err(code, path, message) { return { code, path, message }; }
function walkDtcg(node, path = [], out = [], names = new Set()) {
  if (!node || typeof node !== "object" || Array.isArray(node)) return out;
  if (Object.hasOwn(node, "$value")) {
    const name = path.join(".");
    if (!name || names.has(name)) out.push(err("collision", `$${path.join(".")}`, "duplicate or empty token name"));
    names.add(name);
    const type = node.$type;
    if (!type || !TYPES.has(type)) out.push(err("semantic", `${name}.$type`, "unknown token type"));
    const value = node.$value;
    if (DIMENSION_TYPES.has(type) && typeof value === "string" && /^-?\d+(?:\.\d+)?$/.test(value) === false && !/^-?\d+(?:\.\d+)?(?:px|rem|em|%)$/.test(value)) out.push(err("semantic", `${name}.$value`, "dimension requires a number or supported unit"));
    if (typeof value === "string" && /\{([^}]+)\}/.test(value)) { const target = value.match(/^\{([^}]+)\}$/)?.[1]; if (!target) out.push(err("semantic", `${name}.$value`, "alias must contain one reference")); }
    return out;
  }
  for (const [key, value] of Object.entries(node)) { if (key.startsWith("$") && key !== "$type") continue; walkDtcg(value, [...path, key], out, names); }
  return out;
}
function flattenSets(data) { const out = []; for (const [setIndex, set] of (data.sets || []).entries()) for (const group of set.tokensByType || []) for (const token of (Array.isArray(group) ? group[1] : group.tokens) || []) out.push({ ...token, type: Array.isArray(group) ? group[0] : group.type, setIndex }); return out; }
export function validateTokens(data, options = {}) {
  const errors = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) return { valid: false, errors: [err("input", "$", "token input must be an object")] };
  const tokens = Array.isArray(data.sets) ? flattenSets(data) : null;
  if (tokens) {
    const namesBySet = new Map();
    for (const token of tokens) {
      const names = namesBySet.get(token.setIndex) || new Set();
      if (!token.name || typeof token.name !== "string") errors.push(err("semantic", `sets[${token.setIndex}].token.name`, "token name is required"));
      if (names.has(token.name)) errors.push(err("collision", `sets[${token.setIndex}].${token.name}`, "duplicate token name"));
      names.add(token.name);
      namesBySet.set(token.setIndex, names);
      if (!TYPES.has(token.type)) errors.push(err("semantic", `${token.name}.type`, "unknown token type"));
      if (token.value == null && token.resolvedValue == null) errors.push(err("semantic", `${token.name}.value`, "token value is required"));
    }
  } else {
    walkDtcg(data, [], errors);
    const aliases = [];
    const collect = (node, path = []) => { if (!node || typeof node !== "object") return; if (Object.hasOwn(node, "$value")) { if (typeof node.$value === "string" && /^\{[^}]+\}$/.test(node.$value)) aliases.push([path.join("."), node.$value.slice(1, -1)]); return; } for (const [key, value] of Object.entries(node)) collect(value, [...path, key]); };
    collect(data);
    const names = new Set(); const collectNames = (node, path = []) => { if (!node || typeof node !== "object") return; if (Object.hasOwn(node, "$value")) names.add(path.join(".")); else for (const [key, value] of Object.entries(node)) collectNames(value, [...path, key]); }; collectNames(data);
    for (const [name, target] of aliases) { if (!names.has(target)) errors.push(err("semantic", `${name}.$value`, `missing alias target ${target}`)); }
    for (const [name] of aliases) { const seen = new Set([name]); let current = name; while (aliases.find(([from]) => from === current)) { current = aliases.find(([from]) => from === current)[1]; if (seen.has(current)) { errors.push(err("semantic", `${name}.$value`, "cyclic alias")); break; } seen.add(current); } }
  }
  if (options.requireRoundTrip && tokens?.some(t => !/^[a-zA-Z0-9._-]+$/.test(t.name))) errors.push(err("semantic", "tokens", "token names are not round-trippable"));
  return { valid: errors.length === 0, errors };
}
export function validationExitCode(result) { if (result.valid) return 0; const codes = new Set(result.errors.map(e => e.code)); return codes.has("collision") ? 5 : codes.has("semantic") ? 4 : 3; }
export function validationMessage(result) { return result.errors.map(e => `${e.path}: ${e.message}`).join("\n"); }
