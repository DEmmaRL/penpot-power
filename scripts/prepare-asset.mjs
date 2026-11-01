// Cross-platform SVG & Raster Asset Bridge for Penpot Remote MCP.
// Replaces platform-specific shell pipelines (macOS sips / BSD base64 -i vs GNU base64 -w 0)
// with a deterministic, zero-dependency Node.js tool.
//
// Usage:
//   node scripts/prepare-asset.mjs <file> [--js | --json] [--name="My Asset"] [--x=100] [--y=100] [--width=64] [--height=64] [--downscale]
import { readFileSync, unlinkSync, existsSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { isIP } from "node:net";

export const MAX_INLINE_BYTES = 15 * 1024; // 15 KB safe ceiling for remote MCP execute_code

// Strict SVG allowlists. Anything outside them is rejected rather than stripped,
// so a caller never silently sends markup it did not intend.
const ALLOWED_SVG_ELEMENTS = new Set([
  "svg",
  "g",
  "path",
  "circle",
  "ellipse",
  "rect",
  "line",
  "polyline",
  "polygon",
  "defs",
  "lineargradient",
  "radialgradient",
  "stop",
  "title",
  "desc",
  "image"
]);

const ALLOWED_SVG_ATTRIBUTES = new Set([
  "xmlns",
  "xmlns:xlink",
  "width",
  "height",
  "viewbox",
  "fill",
  "stroke",
  "stroke-width",
  "fill-opacity",
  "stroke-opacity",
  "opacity",
  "d",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "points",
  "transform",
  "id",
  "class",
  "offset",
  "stop-color",
  "stop-opacity",
  "version",
  "preserveaspectratio",
  "href",
  "xlink:href"
]);

const HREF_ATTRIBUTES = new Set(["href", "xlink:href"]);

const REMOTE_REVIEW_MESSAGE =
  "External SVG image references require explicit approval and live review; local URL " +
  "validation is syntactic-only and does not guarantee SSRF safety, DNS, redirects, or " +
  "runtime behavior.";

const CLI_USAGE =
  "Usage: node scripts/prepare-asset.mjs <file> [--js | --json] [--name=NAME] [--x=N] [--y=N] " +
  "[--width=N] [--height=N] [--downscale] [--allow-remote-images] [--approve-remote-images]";

export function parseImageHeader(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 10) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A + IHDR
  if (
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return {
      mimeType: "image/png",
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20)
    };
  }

  // GIF: "GIF87a" or "GIF89a"
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) {
    return {
      mimeType: "image/gif",
      width: buf.readUInt16LE(6),
      height: buf.readUInt16LE(8)
    };
  }

  // JPEG: FF D8 ...
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 8 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = buf[offset + 1];
      if (marker === 0xff) {
        offset++;
        continue;
      }
      // SOF markers that contain dimensions
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        return {
          mimeType: "image/jpeg",
          height: buf.readUInt16BE(offset + 5),
          width: buf.readUInt16BE(offset + 7)
        };
      }
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
      } else {
        const segLen = buf.readUInt16BE(offset + 2);
        if (segLen < 2) break;
        offset += 2 + segLen;
      }
    }
    return { mimeType: "image/jpeg", width: null, height: null };
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buf.length >= 30 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
  ) {
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8X" && buf.length >= 30) {
      const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return { mimeType: "image/webp", width, height };
    }
    if (chunk === "VP8 " && buf.length >= 30) {
      return {
        mimeType: "image/webp",
        width: buf.readUInt16LE(26) & 0x3fff,
        height: buf.readUInt16LE(28) & 0x3fff
      };
    }
    if (chunk === "VP8L" && buf.length >= 25) {
      const bits = buf.readUInt32LE(21);
      return {
        mimeType: "image/webp",
        width: (bits & 0x3fff) + 1,
        height: ((bits >> 14) & 0x3fff) + 1
      };
    }
    return { mimeType: "image/webp", width: null, height: null };
  }

  return null;
}

function parseIPv4(hostname) {
  if (isIP(hostname) !== 4) return null;
  const octets = hostname.split(".").map(Number);
  return octets.length === 4 && octets.every(octet => Number.isInteger(octet) && octet >= 0 && octet <= 255)
    ? octets
    : null;
}

function parseIPv6(hostname) {
  if (isIP(hostname) !== 6) return null;
  const sections = hostname.toLowerCase().split("::");
  if (sections.length > 2) return null;

  const parseSection = section => {
    if (!section) return [];
    const parts = section.split(":");
    const words = [];
    for (const [index, part] of parts.entries()) {
      if (part.includes(".")) {
        if (index !== parts.length - 1) return null;
        const ipv4 = parseIPv4(part);
        if (!ipv4) return null;
        words.push((ipv4[0] << 8) | ipv4[1], (ipv4[2] << 8) | ipv4[3]);
      } else if (/^[0-9a-f]{1,4}$/.test(part)) {
        words.push(Number.parseInt(part, 16));
      } else {
        return null;
      }
    }
    return words;
  };

  const left = parseSection(sections[0]);
  const right = sections.length === 2 ? parseSection(sections[1]) : [];
  if (!left || !right) return null;
  if (sections.length === 1) return left.length === 8 ? left : null;
  const missing = 8 - left.length - right.length;
  return missing > 0 ? [...left, ...Array(missing).fill(0), ...right] : null;
}

function privateIPv4(octets) {
  const [first, second] = octets;
  return first === 0 || first === 10 || first === 127 ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168) ||
    (first >= 224 && first <= 239);
}

function privateIPv6(words) {
  const allZero = words.every(word => word === 0);
  const loopback = allZero === false && words.slice(0, 7).every(word => word === 0) && words[7] === 1;
  const first = words[0];
  const uniqueLocal = (first & 0xfe00) === 0xfc00;
  const linkLocal = (first & 0xffc0) === 0xfe80;
  const multicast = (first & 0xff00) === 0xff00;
  const mappedIPv4 = words.slice(0, 5).every(word => word === 0) && words[5] === 0xffff;
  const compatibleIPv4 = words.slice(0, 6).every(word => word === 0) && !loopback;
  const embeddedIPv4 = [...words.slice(6), ...words.slice(6)].length === 4
    ? [words[6] >> 8, words[6] & 0xff, words[7] >> 8, words[7] & 0xff]
    : null;
  return allZero || loopback || uniqueLocal || linkLocal || multicast ||
    ((mappedIPv4 || compatibleIPv4) && embeddedIPv4 && privateIPv4(embeddedIPv4));
}

function validRemoteImage(value) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    const ipv4 = parseIPv4(hostname);
    const ipv6 = parseIPv6(hostname);
    if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443") || url.search || url.hash) return false;
    if (hostname === "localhost" || hostname.endsWith(".local") || hostname.endsWith(".internal")) return false;
    if ((ipv4 && privateIPv4(ipv4)) || (ipv6 && privateIPv6(ipv6))) return false;
    return true;
  } catch { return false; }
}

function parseSvgAttributes(source) {
  const attrs = [];
  let offset = 0;
  while (offset < source.length) {
    while (/\s/.test(source[offset] || "")) offset++;
    if (offset >= source.length || source[offset] === "/") {
      if (source.slice(offset).replace(/\s/g, "")) throw new Error("Invalid SVG: malformed tag.");
      break;
    }
    const name = source.slice(offset).match(/^([:\w.-]+)/)?.[1];
    if (!name) throw new Error("Invalid SVG: malformed attribute.");
    offset += name.length;
    while (/\s/.test(source[offset] || "")) offset++;
    if (source[offset] !== "=") throw new Error(`Invalid SVG: attribute "${name}" must have a value.`);
    offset++;
    while (/\s/.test(source[offset] || "")) offset++;
    const quote = source[offset] === '"' || source[offset] === "'" ? source[offset++] : null;
    const pattern = quote ? new RegExp(`^([^${quote}]*)${quote}`) : /^([^\s"'`=<>]+)/;
    const match = source.slice(offset).match(pattern);
    if (!match) throw new Error(`Invalid SVG: malformed value for "${name}".`);
    attrs.push([name, match[1]]);
    offset += match[0].length;
  }
  return attrs;
}

export function cleanSvgMarkup(svgText, options = {}) {
  if (typeof svgText !== "string") throw new Error("Invalid SVG: input must be text.");
  const strict = options.strict === true;
  const allowRemoteImages = options.allowRemoteImages === true;
  if (strict && /<!DOCTYPE|<!ENTITY|<\!|<\?|&(?:[a-z]+|#\d+);/i.test(svgText)) throw new Error("Invalid SVG: DOCTYPE and entities are not allowed.");
  const cleaned = svgText.replace(/^\uFEFF/, "").replace(/<\?xml[\s\S]*?\?>/gi, "").replace(/<!--[\s\S]*?-->/g, "").trim();
  if (!/<svg(?:\s|>)/i.test(cleaned)) throw new Error("Invalid SVG: missing <svg> root element.");
  let hasExternalImages = false;
  if (strict) {
    const allowed = ALLOWED_SVG_ELEMENTS;
    const allowedAttributes = ALLOWED_SVG_ATTRIBUTES;
    const stack = [];
    const tags = [...cleaned.matchAll(/<([^>]*)>/g)];
    if (!tags.length || tags[0][1].trim().match(/^\/?\s*svg\b/i) === null) throw new Error("Invalid SVG: root must be <svg>.");
    let cursor = 0;
    for (const match of tags) {
      if (cleaned.slice(cursor, match.index).trim()) throw new Error("Invalid SVG: text outside SVG elements is not allowed.");
      cursor = match.index + match[0].length;
      const body = match[1].trim();
      if (!body || body.startsWith("!") || body.startsWith("?")) throw new Error("Invalid SVG: malformed declaration.");
      const closing = body.startsWith("/");
      const selfClosing = /\/\s*$/.test(body);
      const tagBody = body.replace(/^\/\s*/, "").replace(/\/\s*$/, "").trim();
      const name = tagBody.match(/^([A-Za-z][\w:.-]*)/)?.[1];
      if (!name) throw new Error("Invalid SVG: malformed element.");
      const element = name.split(":").pop().toLowerCase();
      if (!allowed.has(element) || (element === "image" && !allowRemoteImages)) throw new Error(`Invalid SVG: element "${name}" is not allowed.`);
      if (closing) { if (selfClosing || stack.pop() !== element) throw new Error("Invalid SVG: mismatched closing element."); continue; }
      const attrs = parseSvgAttributes(tagBody.slice(name.length));
      for (const [rawName, value] of attrs) {
        const attr = rawName.toLowerCase();
        const isHref = HREF_ATTRIBUTES.has(attr);
        const disallowed =
          !allowedAttributes.has(attr) ||
          attr.startsWith("on") ||
          ["src", "style"].includes(attr) ||
          (isHref && element !== "image");
        if (disallowed) throw new Error(`Invalid SVG: attribute "${rawName}" is not allowed.`);

        if (/url\(|javascript:|data:|file:/i.test(value)) {
          throw new Error("Invalid SVG: unsafe CSS or URI reference.");
        }
        if (isHref && !validRemoteImage(value)) {
          throw new Error("Invalid SVG: remote image URL is not an approved HTTPS reference.");
        }
        if (isHref && element === "image") hasExternalImages = true;
      }

      const imageWithoutHref =
        element === "image" && !attrs.some(([attr]) => HREF_ATTRIBUTES.has(attr.toLowerCase()));
      if (imageWithoutHref) throw new Error("Invalid SVG: image requires an HTTPS reference.");
      if (!selfClosing) stack.push(element);
    }
    if (cleaned.slice(cursor).trim() || stack.length) throw new Error("Invalid SVG: incomplete SVG element tree.");
  }
  if (!strict) hasExternalImages = /<image\b[^>]*(?:href|xlink:href)\s*=\s*["']https?:\/\//i.test(cleaned);
  const svgOpenTag = cleaned.match(/<svg[^>]*>/i)?.[0] || "";
  const widthMatch = svgOpenTag.match(/\bwidth=["']([0-9.]+)(?:px)?["']/i);
  const heightMatch = svgOpenTag.match(/\bheight=["']([0-9.]+)(?:px)?["']/i);
  const viewBoxMatch = svgOpenTag.match(/\bviewBox=["']\s*[-0-9.]+\s+[-0-9.]+\s+([0-9.]+)\s+([0-9.]+)\s*["']/i);
  const width = widthMatch ? Number(widthMatch[1]) : viewBoxMatch ? Number(viewBoxMatch[1]) : null;
  const height = heightMatch ? Number(heightMatch[1]) : viewBoxMatch ? Number(viewBoxMatch[2]) : null;
  return { svg: cleaned, width, height, hasExternalImages };
}

export function prepareAsset(filePath, options = {}) {
  const ext = extname(filePath).toLowerCase();
  const assetName = options.name || basename(filePath);
  const x = options.x !== undefined ? Number(options.x) : undefined;
  const y = options.y !== undefined ? Number(options.y) : undefined;
  const targetW = options.width !== undefined ? Number(options.width) : undefined;
  const targetH = options.height !== undefined ? Number(options.height) : undefined;

  if (ext === ".svg") {
    const rawSvg = readFileSync(filePath, "utf8");
    const { svg, width, height, hasExternalImages } = cleanSvgMarkup(rawSvg, { strict: true, allowRemoteImages: options.allowRemoteImages === true });
    const svgBytes = Buffer.byteLength(svg, "utf8");
    if (svgBytes > MAX_INLINE_BYTES) throw new Error(`Asset "${assetName}" exceeds the 15 KB remote MCP base64 ceiling.`);
    if (hasExternalImages && options.approveRemoteImages !== true) {
      const reviewMessage = REMOTE_REVIEW_MESSAGE;
      return {
        kind: "svg",
        name: assetName,
        bytes: svgBytes,
        width: targetW ?? width,
        height: targetH ?? height,
        hasExternalImages,
        status: "remote_reference_requires_live_review",
        review: "live-required",
        remoteValidation: "syntactic-only",
        svg,
        code: `return ${JSON.stringify({ status: "remote_reference_requires_live_review", reason: reviewMessage, liveReview: true })};`
      };
    }
    const createCall = hasExternalImages
      ? `await penpot.createShapeFromSvgWithImages(${JSON.stringify(svg)})`
      : `penpot.createShapeFromSvg(${JSON.stringify(svg)})`;

    const lines = [
      `if (!penpot.currentPage) return { status: "no_page", error: "No Penpot page is focused." };`,
      `const group = ${createCall};`,
      `if (!group) return { status: "error", error: "Failed to parse SVG." };`,
      `group.name = ${JSON.stringify(assetName)};`
    ];
    if (x !== undefined) lines.push(`group.x = ${x};`);
    if (y !== undefined) lines.push(`group.y = ${y};`);
    if (targetW !== undefined || targetH !== undefined) {
      const wExpr = targetW !== undefined ? targetW : `group.width`;
      const hExpr = targetH !== undefined ? targetH : `group.height`;
      lines.push(`group.resize(${wExpr}, ${hExpr});`);
    }
    lines.push(`return { id: group.id, name: group.name, width: group.width, height: group.height };`);

    return {
      kind: "svg",
      name: assetName,
      bytes: Buffer.byteLength(svg, "utf8"),
      width: targetW ?? width,
      height: targetH ?? height,
      hasExternalImages,
      svg,
      code: lines.join("\n")
    };
  }

  let buf = readFileSync(filePath);
  let downscaled = false;

  if (buf.length > MAX_INLINE_BYTES && options.downscale && process.platform !== "darwin") {
    throw new Error("unsupported-platform: --downscale is macOS-only (darwin).");
  }

  if (buf.length > MAX_INLINE_BYTES && options.downscale && process.platform === "darwin") {
    const tmpFile = join(tmpdir(), `penpot-asset-${ process.pid }-${ Date.now() }.jpg`);
    try {
      execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "75", "-Z", "512", filePath, "--out", tmpFile], {
        stdio: "ignore"
      });
      if (existsSync(tmpFile)) {
        buf = readFileSync(tmpFile);
        downscaled = true;
      }
    } finally {
      if (existsSync(tmpFile)) {
        try { unlinkSync(tmpFile); } catch {}
      }
    }
  }

  if (buf.length > MAX_INLINE_BYTES) {
    const kb = (buf.length / 1024).toFixed(1);
    throw new Error(
      `Asset "${assetName}" is ${kb} KB, exceeding the 15 KB remote MCP base64 ceiling. ` +
      `Do NOT chunk base64. Use Path A: penpot.uploadMediaUrl(name, publicHttpsUrl), ` +
      `Path B: Local MCP (@penpot/mcp) import_image, or pass --downscale for a low-res preview.`
    );
  }

  const info = parseImageHeader(buf);
  const mimeByExt = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif"
  };
  const mimeType = info?.mimeType || mimeByExt[ext];
  if (!mimeType) {
    throw new Error(`Unsupported asset extension "${ext}". Supported: .svg, .png, .jpg, .jpeg, .webp, .gif`);
  }

  const base64 = buf.toString("base64");
  const code = [
    `if (!penpot.currentPage) return { status: "no_page", error: "No Penpot page is focused." };`,
    `const shape = await penpotUtils.importImage(`,
    `  ${JSON.stringify(base64)},`,
    `  ${JSON.stringify(mimeType)},`,
    `  ${JSON.stringify(assetName)},`,
    `  ${x !== undefined ? x : "undefined"},`,
    `  ${y !== undefined ? y : "undefined"},`,
    `  ${targetW !== undefined ? targetW : "undefined"},`,
    `  ${targetH !== undefined ? targetH : "undefined"}`,
    `);`,
    `return { id: shape.id, name: shape.name, x: shape.x, y: shape.y, width: shape.width, height: shape.height };`
  ].join("\n");

  return {
    kind: "raster",
    name: assetName,
    mimeType,
    bytes: buf.length,
    width: info?.width ?? null,
    height: info?.height ?? null,
    downscaled,
    base64,
    code
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const flags = args.filter(a => a.startsWith("--"));
  const nonFlags = args.filter(a => !a.startsWith("--"));
  const [filePath] = nonFlags;

  if (!filePath) {
    console.error(CLI_USAGE);
    process.exit(2);
  }

  const getFlagVal = prefix => {
    const f = flags.find(arg => arg.startsWith(`${prefix}=`));
    return f ? f.slice(prefix.length + 1) : undefined;
  };

  const result = prepareAsset(filePath, {
    name: getFlagVal("--name"),
    x: getFlagVal("--x"),
    y: getFlagVal("--y"),
    width: getFlagVal("--width"),
    height: getFlagVal("--height"),
    downscale: flags.includes("--downscale"),
    allowRemoteImages: flags.includes("--allow-remote-images"),
    approveRemoteImages: flags.includes("--approve-remote-images")
  });

  if (flags.includes("--json")) {
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  } else {
    process.stdout.write(result.code + "\n");
  }
}
