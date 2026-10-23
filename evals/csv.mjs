export function parseCsv(text) {
  if (typeof text !== "string") throw new Error("CSV input must be a string.");
  const rows = []; let row = []; let cell = ""; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch; }
    else if (ch === '"' && cell === "") quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); if (row.some(v => v !== "") || rows.length) rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (quoted) throw new Error("CSV contains an unterminated quoted field.");
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export function parseCsvObjects(text) {
  const rows = parseCsv(text);
  if (!rows.length) return [];
  const headers = rows.shift().map(h => h.trim());
  if (headers.some(h => !h)) throw new Error("CSV header contains an empty field.");
  return rows.map((values, index) => {
    if (values.length !== headers.length) throw new Error(`CSV row ${index + 2} has ${values.length} fields; expected ${headers.length}.`);
    return Object.fromEntries(headers.map((h, i) => [h, values[i]]));
  });
}

export function csvEscape(value) { const text = String(value ?? ""); return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text; }
export function stringifyCsv(rows, headers = Object.keys(rows[0] || {})) { return [headers, ...rows.map(row => headers.map(h => csvEscape(row[h])).join(","))].map(row => Array.isArray(row) ? row.join(",") : row).join("\r\n") + "\r\n"; }
