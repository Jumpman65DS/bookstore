import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseReadingLogFile } from "./parse-reading-log.mjs";
import { importLibraryThingFile, includeLibraryThingBook, mergeCatalogs } from "./import-librarything.mjs";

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
const wish = tsv.books.find((book) => book.title === "Unowned Wish");
assert.equal(includeLibraryThingBook(wish), false);
const dune = tsv.books.find((book) => book.title === "Dune");
assert.equal(dune.status, "reading");

const json = importLibraryThingFile(join(root, "data/fixtures/sample-librarything.json"));
assert.equal(json.books.length, 1);
assert.equal(json.books[0].author, "Andy Weir");
assert.equal(json.books[0].isbn, "9780593135204");
assert.equal(json.books[0].rating, 5);
assert.equal(json.books[0].dateFinished, "2026-03-02");
assert.equal(json.books[0].genre, "Fiction");

const log = parseReadingLogFile(join(root, "data/reading-log.md"));
assert.ok(log.books.length > 150, `expected a substantial seed, got ${log.books.length}`);
assert.ok(log.books.some((book) => book.title === "Dune" && book.status === "reading"));
assert.ok(log.books.some((book) => book.title === "Out Law" && book.dateFinished === "2026-10-26"));
assert.ok(log.books.some((book) => book.title === "The Eye of the World"));
assert.ok(log.books.some((book) => book.title === "Battle Ground"));
assert.ok(log.books.some((book) => book.title === "Bacchae"));
assert.ok(log.books.some((book) => book.title === "Poetics"));
assert.ok(log.unparsed.some((item) => /nonfiction/i.test(item.text)));

const merged = mergeCatalogs({ libraryThingBooks: tsv.books, logBooks: log.books, mode: "merge" });
assert.ok(merged.books.some((book) => book.title === "The Hobbit" && book.source === "librarything"));
assert.ok(!merged.books.some((book) => book.title === "Unowned Wish"));
assert.ok(merged.books.some((book) => book.title === "Project Hail Mary"));

console.log(`ok: ${log.books.length} log books, importer fixtures passed`);
