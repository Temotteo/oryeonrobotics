import JSZip from "jszip";
import { readFile, writeFile } from "node:fs/promises";
const files = [
  "manifest.json",
  "background.js",
  "portal.mjs",
  "importer.html",
  "importer.css",
  "importer.js",
  "README.md",
];
const zip = new JSZip();
for (const name of files)
  zip.file(
    name,
    await readFile(new URL(`../extension/${name}`, import.meta.url)),
    { date: new Date("2026-01-01T00:00:00Z") },
  );
const bytes = await zip.generateAsync({
  type: "nodebuffer",
  compression: "DEFLATE",
});
await writeFile(
  new URL("../public/lex-browser-import.zip", import.meta.url),
  bytes,
);
console.log(
  `Extensão empacotada (${files.length} ficheiros, ${bytes.length} bytes).`,
);
