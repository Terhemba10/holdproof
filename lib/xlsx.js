// A small reader for the .xlsx files that government sites publish. It works on
// bytes in memory, so nothing is written to disk. An .xlsx is a zip of XML files.
import { inflateRawSync } from 'node:zlib';

const MAX_ENTRY = 200 * 1024 * 1024; // refuse anything that unpacks larger than this

function entries(buffer) {
  let end = buffer.length - 22;
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a spreadsheet');
  const count = buffer.readUInt16LE(end + 10);
  let at = buffer.readUInt32LE(end + 16);
  const found = new Map();
  for (let i = 0; i < count; i++) {
    const method = buffer.readUInt16LE(at + 10);
    const size = buffer.readUInt32LE(at + 20);
    const nameLength = buffer.readUInt16LE(at + 28);
    const local = buffer.readUInt32LE(at + 42);
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    found.set(name, { method, data: buffer.subarray(start, start + size) });
    at += 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
  }
  return found;
}

function text(found, name) {
  const entry = found.get(name);
  if (!entry) return '';
  const bytes = entry.method === 0 ? entry.data : inflateRawSync(entry.data, { maxOutputLength: MAX_ENTRY });
  return bytes.toString('utf8');
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (whole, e) => {
  if (e[0] !== '#') return ENTITIES[e] ?? whole;
  return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
});

// The text of a cell or shared string, which may be split into formatted runs.
const runs = (xml) => decode([...xml.matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => m[1]).join(''));

const column = (ref) => [...ref.match(/^[A-Z]+/)[0]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** Opens a workbook. `rows(name)` gives each row as an array, numbers as numbers. */
export function openWorkbook(buffer) {
  const found = entries(buffer);
  const targets = new Map([...text(found, 'xl/_rels/workbook.xml.rels').matchAll(/<Relationship\s[^>]*>/g)]
    .map(([tag]) => [tag.match(/\sId="([^"]+)"/)[1], tag.match(/\sTarget="([^"]+)"/)[1].replace(/^\/?(xl\/)?/, 'xl/')]));
  const sheets = new Map([...text(found, 'xl/workbook.xml').matchAll(/<sheet\s[^>]*>/g)]
    .map(([tag]) => [decode(tag.match(/\sname="([^"]*)"/)[1]), targets.get(tag.match(/\sr:id="([^"]+)"/)[1])]));
  let shared;
  return {
    names: [...sheets.keys()],
    *rows(name) {
      shared ??= [...text(found, 'xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => runs(m[1]));
      const xml = text(found, sheets.get(name));
      for (const row of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
        const out = [];
        for (const cell of (row[1] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const [, attributes, body = ''] = cell;
          const ref = attributes.match(/\sr="([A-Z]+)\d+"/);
          const type = attributes.match(/\st="(\w+)"/)?.[1];
          const value = body.match(/<v>([^<]*)<\/v>/)?.[1];
          let result = null;
          if (type === 'inlineStr') result = runs(body);
          else if (value !== undefined) {
            if (type === 's') result = shared[Number(value)];
            else if (type === 'str') result = decode(value);
            else if (type !== 'e') result = Number(value);
          }
          out[ref ? column(ref[1]) : out.length] = result;
        }
        yield out;
      }
    },
  };
}
