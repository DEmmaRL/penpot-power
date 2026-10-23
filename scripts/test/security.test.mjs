import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanSvgMarkup, prepareAsset } from "../prepare-asset.mjs";
import { join } from "node:path";

test("strict SVG rejects namespaces with dangerous entities, CSS, references, handlers, and foreignObject", () => {
  for (const payload of ["<!DOCTYPE svg><svg></svg>", "<svg onload=\"alert(1)\"></svg>", "<svg><foreignObject /></svg>", "<svg><style>.x{fill:url(data:image/png;base64,x)}</style></svg>", "<svg><image href=\"https://example.com/x.png\" /></svg>"]) {
    assert.throws(() => cleanSvgMarkup(payload, { strict: true }), /Invalid SVG/);
  }
});

test("valid local SVG remains editable and does not create remote upload code", () => {
  const result = prepareAsset(join(process.cwd(), "evals/fixtures/icon.svg"), { name: "icon" });
  assert.equal(result.hasExternalImages, false);
  assert.match(result.code, /createShapeFromSvg/);
  assert.doesNotMatch(result.code, /uploadMediaUrl/);
});
