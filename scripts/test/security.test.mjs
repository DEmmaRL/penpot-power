import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanSvgMarkup, prepareAsset } from "../prepare-asset.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

test("strict SVG rejects namespaces with dangerous entities, CSS, references, handlers, and foreignObject", () => {
  const payloads = [
    "<!DOCTYPE svg><svg></svg>",
    '<svg onload="alert(1)"></svg>',
    "<svg><foreignObject /></svg>",
    "<svg><style>.x{fill:url(data:image/png;base64,x)}</style></svg>",
    '<svg><image href="https://example.com/x.png" /></svg>'
  ];
  for (const payload of payloads) {
    assert.throws(() => cleanSvgMarkup(payload, { strict: true }), /Invalid SVG/);
  }
});

test("private IPv4 and IPv6 SVG image hosts are rejected without network access", () => {
  for (const host of ["172.20.1.1", "[fd00::1]"]) {
    const payload = `<svg><image href="https://${host}/x.png" /></svg>`;
    assert.throws(
      () => cleanSvgMarkup(payload, { strict: true, allowRemoteImages: true }),
      /Invalid SVG: remote image URL is not an approved HTTPS reference/
    );
  }

  const publicReference = cleanSvgMarkup(
    `<svg><image href="https://example.com/x.png" /></svg>`,
    { strict: true, allowRemoteImages: true }
  );
  assert.equal(publicReference.hasExternalImages, true);
});

test("valid local SVG remains editable and does not create remote upload code", () => {
  const result = prepareAsset(join(root, "evals/fixtures/icon.svg"), { name: "icon" });
  assert.equal(result.hasExternalImages, false);
  assert.match(result.code, /createShapeFromSvg/);
  assert.doesNotMatch(result.code, /uploadMediaUrl/);
});
