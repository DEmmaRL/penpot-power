import { canonicalHash } from "./canonical-json.mjs";

export function generateFixtureResetCodeV2(options = {}) {
  for (const key of ["expectedPageId", "fixtureManifestHash", "recipeVersion", "expectedFingerprint"]) if (!options[key]) throw new Error(`${key} is required`);
  const pageName = options.expectedPageName ? JSON.stringify(options.expectedPageName) : "null";
  return [
    `if (!penpot.currentPage) return { status: "unavailable", reason: "no_page" };`,
    `const page = penpot.currentPage;`,
    `if (page.id !== ${JSON.stringify(options.expectedPageId)}) return { status: "unexpected", reason: "wrong_page", pageId: page.id };`,
    `if (${pageName} !== null && page.name !== ${pageName}) return { status: "unexpected", reason: "wrong_page_name", page: page.name };`,
    `const expectedManifestHash = ${JSON.stringify(options.fixtureManifestHash)};`,
    `const recipeVersion = ${JSON.stringify(options.recipeVersion)};`,
    `const expectedFingerprint = ${JSON.stringify(options.expectedFingerprint)};`,
    `const actualManifestHash = storage.fixtureManifestHash;`,
    `const actualRecipeVersion = storage.fixtureRecipeVersion;`,
    `const actualFingerprint = storage.fixtureFingerprint;`,
    `if (actualManifestHash && actualManifestHash !== expectedManifestHash) return { status: "unexpected", reason: "fixture_manifest_hash_mismatch" };`,
    `if (actualRecipeVersion && actualRecipeVersion !== recipeVersion) return { status: "unexpected", reason: "recipe_version_mismatch" };`,
    `if (actualFingerprint && actualFingerprint !== expectedFingerprint) return { status: "unexpected", reason: "fingerprint_mismatch" };`,
    `const stale = penpotUtils.findShapes(s => typeof s.name === "string" && s.name.startsWith("EVAL_"), page.root);`,
    `const expectedName = ${JSON.stringify(options.fixtureName || "EVAL_FIX_Board")};`,
    `const hasExpected = stale.some(shape => shape.name === expectedName);`,
    `const hasUnknown = stale.some(shape => shape.name !== expectedName && !/^EVAL_FIX_Rect_[1-3]$/.test(shape.name));`,
    `const status = stale.length === 0 ? "absent" : hasUnknown ? "ambiguous" : hasExpected ? "ready" : "unexpected";`,
    `if (status === "ambiguous") return { status, expectedManifestHash, recipeVersion, expectedFingerprint };`,
    `if (status === "unexpected") return { status, expectedManifestHash, recipeVersion, expectedFingerprint };`,
    `if (status === "ready") return { status, expectedManifestHash, recipeVersion, expectedFingerprint };`,
    `let mutations = [];`,
    `try {`,
    `  for (const shape of stale) { shape.remove(); mutations.push("remove"); }`,
    `  const board = penpot.createBoard(); board.name = ${JSON.stringify(options.fixtureName || "EVAL_FIX_Board")}; board.resize(400, 300); mutations.push("create");`,
    `  for (let i = 0; i < 3; i++) { const rect = penpot.createRectangle(); rect.name = "EVAL_FIX_Rect_" + (i + 1); rect.resize(80, 60); rect.fills = [{ fillColor: "#FF0000", fillOpacity: 1 }]; board.appendChild(rect); mutations.push("append"); }`,
    `  return { status: "ready", mutations, expectedManifestHash, recipeVersion, expectedFingerprint };`,
    `} catch (error) { return { status: "partial_failure", mutations, recovery: "restore the untouched fixture", error: String(error?.message || error) }; }`
  ].join("\n");
}

export function fixtureManifestHash(manifest) { return canonicalHash(manifest); }
