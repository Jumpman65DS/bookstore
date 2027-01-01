import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseReadingLogFile } from "./parse-reading-log.mjs";
import { findLibraryThingExports, importLibraryThingFile, mergeCatalogs } from "./import-librarything.mjs";
import { fetchCovers } from "./fetch-covers.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const offline = process.argv.includes("--offline");
const replace = process.argv.includes("--replace");

const logPath = join(root, "data", "reading-log.md");
const exportDir = join(root, "data", "librarything");
const booksOut = join(root, "public", "data", "books.json");
const reportOut = join(root, "public", "data", "parse-report.json");
const cachePath = join(root, "data", "cover-cache.json");
const overridesPath = join(root, "data", "cover-overrides.json");
const coverDir = join(root, "public", "covers");

const parsed = parseReadingLogFile(logPath);
const exportsFound = findLibraryThingExports(exportDir);
const imported = [];
for (const file of exportsFound) {
  const result = importLibraryThingFile(file);
  imported.push(result);
  console.log(`Imported ${result.books.length} rows from ${file} (${result.format})`);
}

const libraryThingBooks = imported.flatMap((result) => result.books);
const merged = mergeCatalogs({
  libraryThingBooks,
  logBooks: parsed.books,
  mode: replace ? "replace" : "merge",
});

merged.books.sort((a, b) => a.title.localeCompare(b.title));

const coverStats = await fetchCovers(merged.books, {
  coverDir,
  cachePath,
  overridesPath,
  offline,
});

const genreFallback = (book) => {
  if (book.genre) return book.genre;
  const tags = (book.tags || []).join(" ").toLowerCase();
  if (/sci-?fi|science fiction/.test(tags)) return "Science Fiction";
  if (/fantasy/.test(tags)) return "Fantasy";
  if (/history/.test(tags)) return "History";
  return "General";
};

for (const book of merged.books) {
  book.genre = genreFallback(book);
  if (!book.series) book.series = "";
  book.tags = book.tags || [];
}

const payload = {
  generatedAt: new Date().toISOString(),
  source: merged.mode,
  libraryThingFiles: exportsFound.map((file) => file.replace(root + "/", "")),
  bookCount: merged.books.length,
  books: merged.books,
};

const report = {
  generatedAt: payload.generatedAt,
  source: merged.mode,
  seededFromLog: parsed.books.length,
  libraryThingRows: libraryThingBooks.length,
  shelved: merged.books.length,
  covers: coverStats,
  notes: parsed.notes,
  unparsed: parsed.unparsed,
  missingAuthor: merged.books.filter((book) => !book.author).map((book) => book.title),
  generatedCovers: merged.books.filter((book) => !book.cover).map((book) => book.title),
};

mkdirSync(dirname(booksOut), { recursive: true });
writeFileSync(booksOut, JSON.stringify(payload));
writeFileSync(reportOut, JSON.stringify(report, null, 2));
writeFileSync(join(root, "data", "parse-report.json"), JSON.stringify(report, null, 2));

console.log(`Shelved ${merged.books.length} books (${merged.mode}).`);
console.log(`Covers: ${coverStats.fetched} fetched, ${coverStats.cached} cached, ${coverStats.generated + coverStats.skipped} generated.`);
if (report.missingAuthor.length) console.log(`Missing author: ${report.missingAuthor.join("; ")}`);
if (parsed.unparsed.length) console.log(`Unparsed notes: ${parsed.unparsed.length}`);
