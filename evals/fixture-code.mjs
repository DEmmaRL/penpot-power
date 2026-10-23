import { canonicalHash } from "./canonical-json.mjs";

export function generateFixtureResetCodeV2(options = {}) {
  for (const key of ["expectedPageId", "fixtureManifestHash", "recipeVersion", "expectedFingerprint"]) if (!options[key]) throw new Error(`${key} is required`);
  const pageName = options.expectedPageName ? JSON.stringify(options.expectedPageName) : "null";
  const fixtureName = JSON.stringify(options.fixtureName || "EVAL_FIX_Board");
  return [
    `if (!penpot.currentPage) return { status: "unavailable", reason: "no_page" };`,
    `const page = penpot.currentPage;`,
    `if (page.id !== ${JSON.stringify(options.expectedPageId)}) return { status: "unexpected", reason: "wrong_page", pageId: page.id };`,
    `if (${pageName} !== null && page.name !== ${pageName}) return { status: "unexpected", reason: "wrong_page_name", page: page.name };`,
    `const expectedManifestHash = ${JSON.stringify(options.fixtureManifestHash)};`,
    `const recipeVersion = ${JSON.stringify(options.recipeVersion)};`,
    `const expectedFingerprint = ${JSON.stringify(options.expectedFingerprint)};`,
    `const expectedName = ${fixtureName};`,
    `const expectedRectNames = ["EVAL_FIX_Rect_1", "EVAL_FIX_Rect_2", "EVAL_FIX_Rect_3"];`,
    `const descriptor = shape => ({ name: shape.name || null, type: shape.type || null, x: shape.x ?? null, y: shape.y ?? null, width: shape.width ?? null, height: shape.height ?? null, opacity: shape.opacity ?? null, fills: shape.fills || [], children: (shape.children || []).map(descriptor) });`,
    `const fingerprint = value => JSON.stringify(value);`,
    `const stale = penpotUtils.findShapes(s => typeof s.name === "string" && s.name.startsWith("EVAL_"), page.root);`,
    `const actualManifestHash = storage.fixtureManifestHash;`,
    `const actualRecipeVersion = storage.fixtureRecipeVersion;`,
    `const actualStoredFingerprint = storage.fixtureFingerprint;`,
    `const duplicateNames = stale.map(shape => shape.name).filter((name, index, names) => names.indexOf(name) !== index);`,
    `const boardCandidates = stale.filter(shape => shape.name === expectedName && shape.type === "board");`,
    `const board = boardCandidates.length === 1 ? boardCandidates[0] : null;`,
    `const children = board ? (board.children || []) : [];`,
    `const rectangles = expectedRectNames.map(name => children.find(shape => shape.name === name));`,
    `const shapeContract = Boolean(board && board.width === 400 && board.height === 300 && children.length === 3 && rectangles.every(shape => shape && shape.width === 80 && shape.height === 60 && Array.isArray(shape.fills) && shape.fills.some(fill => fill.fillColor === "#FF0000" && fill.fillOpacity === 1)));`,
    `const observedFingerprint = fingerprint({ pageId: page.id, shapes: stale.map(descriptor).sort((a, b) => String(a.name).localeCompare(String(b.name))) });`,
    `const metadataMatch = actualManifestHash === expectedManifestHash && actualRecipeVersion === recipeVersion && actualStoredFingerprint === expectedFingerprint;`,
    `if (stale.length === 0) { let mutations = []; try {`,
    `  const board = penpot.createBoard(); board.name = expectedName; board.resize(400, 300); board.fills = [{ fillColor: "#FFFFFF", fillOpacity: 1 }]; mutations.push("create");`,
    `  for (let i = 0; i < 3; i++) { const rect = penpot.createRectangle(); rect.name = "EVAL_FIX_Rect_" + (i + 1); rect.resize(80, 60); rect.fills = [{ fillColor: "#FF0000", fillOpacity: 1 }]; board.appendChild(rect); mutations.push("append"); }`,
    `  return { status: "ready", mutations, expectedManifestHash, recipeVersion, expectedFingerprint, observedFingerprint };`,
    `} catch (error) { return { status: "partial_failure", mutations, recovery: "restore the untouched fixture", error: String(error?.message || error) }; } }`,
    `const status = duplicateNames.length ? "ambiguous" : "unexpected";`,
    `if (status === "ambiguous") return { status, reason: "duplicate-shapes", observedFingerprint, expectedFingerprint };`,
    `if (!metadataMatch || observedFingerprint !== expectedFingerprint || !shapeContract) return { status, reason: !metadataMatch ? "fixture-contract-mismatch" : observedFingerprint !== expectedFingerprint ? "fingerprint-mismatch" : "geometry-or-children-mismatch", observedFingerprint, expectedFingerprint, expectedManifestHash, recipeVersion };`,
    `return { status: "ready", expectedManifestHash, recipeVersion, expectedFingerprint, observedFingerprint, mutations: [] };`
  ].join("\n");
}

export function fixtureManifestHash(manifest) { return canonicalHash(manifest); }
