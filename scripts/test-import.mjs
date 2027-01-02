import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { importLibraryThingFile } from "./import-librarything.mjs";
import { parseYearLists } from "./parse-year-lists.mjs";
import { matchYearEntries } from "./match-years.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const tsv = importLibraryThingFile(join(root, "data/fixtures/sample-librarything.tsv"));
assert.equal(tsv.format, "tsv");
assert.equal(tsv.books.length, 3);
const hobbit = tsv.books.find((book) => book.title === "The Hobbit");
assert.equal(hobbit.author, "J. R. R. Tolkien");
assert.equal(hobbit.isbn, "9780547928227");
assert.equal(hobbit.rating, 4.5);
assert.equal(hobbit.dateFinished, "2024-01-20");
assert.equal(hobbit.yearRead, 2024);
assert.equal(hobbit.pageCount, 300);
assert.ok(hobbit.tags.includes("fantasy"));
assert.equal(hobbit.notes, "A warm reread.\n\nComfort read");
const dune = tsv.books.find((book) => book.title === "Dune");
assert.equal(dune.status, "reading");

const json = importLibraryThingFile(join(root, "data/fixtures/sample-librarything.json"));
assert.equal(json.books.length, 1);
assert.equal(json.books[0].author, "Andy Weir");
assert.equal(json.books[0].isbn, "9780593135204");
assert.equal(json.books[0].rating, 5);
assert.equal(json.books[0].dateFinished, "2026-03-02");
assert.equal(json.books[0].genre, "Science Fiction");

const exported = importLibraryThingFile(join(root, "data/librarything/librarything.json"));
assert.equal(exported.books.length, 1612);
assert.ok(exported.books.filter((book) => book.isbn).length > 1200);
assert.equal(exported.books.filter((book) => (book.collections || []).includes("Currently reading")).length, 4);
assert.equal(exported.books.filter((book) => book.status === "to-read").length, 575);
assert.ok(exported.books.filter((book) => book.status === "read").length < 1000);

const years = parseYearLists({
  yearsDir: join(root, "data/years"),
  readingLogPath: join(root, "data/reading-log.md"),
});
const counts = {};
for (const entry of years) counts[entry.year] = (counts[entry.year] || 0) + 1;
assert.equal(years.length, 525);
assert.equal(counts["Before 2023"], 224);
assert.equal(counts["2023"], 27);
assert.equal(counts["2024"], 126);
assert.equal(counts["2025"], 53);
assert.equal(counts["2026"], 95);
assert.equal(years.find((entry) => entry.year === "2024")?.title, "The Alloy of Law");
assert.equal(years.find((entry) => entry.year === "2025")?.title, "Cursor's Fury");
assert.equal(years.find((entry) => entry.year === "2025" && entry.listOrder === 4)?.title, "First Lord's Fury");
assert.equal(years.filter((entry) => entry.year === "2025").at(-1)?.title, "Making Shapely Fiction");

const { matched, unmatched } = matchYearEntries(years, exported.books);
assert.ok(matched.filter((row) => row.book).length > 470, "expected most year-list entries to match");
assert.ok(unmatched.length < 40, `too many unmatched year entries: ${unmatched.length}`);

const postmodern = matched.find((row) => row.entry.title === "The Postmodern Pilgrim's Progress");
assert.equal(postmodern?.book?.libraryThingId, "281181196");

const republic2023 = matched.find((row) => row.entry.year === "2023" && row.entry.title === "The Republic");
const republic2026 = matched.find((row) => row.entry.year === "2026" && row.entry.title === "The Republic");
assert.ok(republic2023?.book && republic2026?.book);
assert.equal(republic2023.book.id, republic2026.book.id);

const ender2024 = matched.find((row) => row.entry.year === "2024" && /Ender's Game/.test(row.entry.title));
const ender2026 = matched.find((row) => row.entry.year === "2026" && /Ender's Game/.test(row.entry.title));
assert.ok(ender2024?.book && ender2026?.book);
assert.equal(ender2024.book.id, ender2026.book.id);

console.log(`ok: ${exported.books.length} LibraryThing books, ${years.length} year-list entries, ${unmatched.length} unmatched`);
