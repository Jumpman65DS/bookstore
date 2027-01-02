import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hashColor, slugId } from "./bibliography.mjs";
import { findLibraryThingExports, importLibraryThingFile } from "./import-librarything.mjs";
import { fetchCovers } from "./fetch-covers.mjs";
import { parseYearLists } from "./parse-year-lists.mjs";
import { matchYearEntries } from "./match-years.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const offline = process.argv.includes("--offline");

const exportDir = join(root, "data", "librarything");
const yearsDir = join(root, "data", "years");
const logPath = join(root, "data", "reading-log.md");
const booksOut = join(root, "public", "data", "books.json");
const reportOut = join(root, "public", "data", "parse-report.json");
const cachePath = join(root, "data", "cover-cache.json");
const overridesPath = join(root, "data", "cover-overrides.json");
const coverDir = join(root, "public", "covers");
const READ_SOON = [
  { title: "I, Robot", author: "Isaac Asimov" },
  { title: "History of the Peloponnesian War", author: "Thucydides" },
  { title: "Nicomachean Ethics", author: "Aristotle" },
  { title: "Democracy in America", author: "Alexis de Tocqueville" },
];

const exportsFound = findLibraryThingExports(exportDir);
const imported = [];
for (const file of exportsFound) {
  const result = importLibraryThingFile(file);
  imported.push(result);
  console.log(`Imported ${result.books.length} rows from ${file} (${result.format})`);
}

const catalog = dedupeCatalog(imported.flatMap((result) => result.books));
const yearEntries = parseYearLists({ yearsDir, readingLogPath: logPath });
const { matched, unmatched } = matchYearEntries(yearEntries, catalog);

const listedIds = new Set(matched.filter((row) => row.book).map((row) => row.book.id));
const shelf = [];
const featuredIds = new Set();

const yearCopyCounts = new Map();
for (const row of matched) {
  shelf.push(yearCopy(row, yearCopyCounts));
}

for (const book of catalog) {
  if (!isCurrentlyReading(book)) continue;
  shelf.push(sectionCopy(book, "Currently reading", "reading", "Currently reading"));
  featuredIds.add(book.id);
}

for (const want of READ_SOON) {
  const book = findCatalogBook(catalog, want) || missingSoonBook(want);
  if (!catalog.some((item) => item.id === book.id)) catalog.push(book);
  if (featuredIds.has(book.id)) continue;
  shelf.push(sectionCopy(book, "Currently reading", "to-read", "Read soon"));
  featuredIds.add(book.id);
}

for (const book of catalog) {
  if (listedIds.has(book.id) || featuredIds.has(book.id) || isCurrentlyReading(book)) continue;
  if (isRead(book)) shelf.push(sectionCopy(book, "Year unknown", "read"));
  else shelf.push(sectionCopy(book, "To Read", "to-read"));
}

const coverBooks = uniqueCoverBooks(shelf);
const coverStats = await fetchCovers(coverBooks, {
  coverDir,
  cachePath,
  overridesPath,
  offline,
});
const coversById = new Map(coverBooks.map((book) => [book.id, book]));
for (const book of shelf) {
  const source = coversById.get(book.catalogId);
  if (!source) continue;
  book.cover = source.cover;
  book.coverSource = source.coverSource;
  if (!book.isbn && source.isbn) book.isbn = source.isbn;
}

const sections = countSections(shelf);
const payload = {
  generatedAt: new Date().toISOString(),
  source: "librarything+years",
  libraryThingFiles: exportsFound.map((file) => file.replace(root + "/", "")),
  bookCount: catalog.length,
  shelfCount: shelf.length,
  sections,
  unmatchedYearEntries: unmatched.map((entry) => ({
    year: entry.year,
    title: entry.title,
    author: entry.author || "",
  })),
  books: shelf,
};

const realCovers = coverBooks.filter((book) => book.cover).length;
const generatedCovers = coverBooks.filter((book) => !book.cover).length;
const report = {
  generatedAt: payload.generatedAt,
  source: payload.source,
  libraryThingRows: catalog.length,
  yearListEntries: yearEntries.length,
  matchedYearEntries: yearEntries.length - unmatched.length,
  unmatchedYearEntries: payload.unmatchedYearEntries,
  shelved: shelf.length,
  sections,
  covers: { ...coverStats, real: realCovers, generated: generatedCovers, unique: coverBooks.length },
  generatedCoverTitles: coverBooks.filter((book) => !book.cover).map((book) => book.title),
};

mkdirSync(dirname(booksOut), { recursive: true });
writeFileSync(booksOut, JSON.stringify(payload));
writeFileSync(reportOut, JSON.stringify(report, null, 2));
writeFileSync(join(root, "data", "parse-report.json"), JSON.stringify(report, null, 2));

console.log(`Catalog ${catalog.length} books, ${shelf.length} shelf copies.`);
console.log(`Sections: ${Object.entries(sections).map(([key, value]) => `${key} ${value}`).join(", ")}`);
console.log(`Year-list unmatched: ${unmatched.length}`);
console.log(`Covers: ${coverStats.fetched} fetched, ${coverStats.cached} cached, ${generatedCovers} generated.`);

function dedupeCatalog(books) {
  const map = new Map();
  for (const book of books) {
    if (!book?.title) continue;
    map.set(book.id, book);
  }
  return [...map.values()];
}

function yearCopy(row, counts) {
  const entry = row.entry;
  const base = row.book ? { ...row.book } : unmatchedBook(entry);
  const yearLabel = entry.year;
  const catalogId = base.catalogId || base.id;
  const key = `${catalogId}::${slugYear(yearLabel)}`;
  const n = (counts.get(key) || 0) + 1;
  counts.set(key, n);
  return {
    ...base,
    id: n === 1 ? key : `${key}::${n}`,
    catalogId: n === 1 || row.book ? catalogId : `${catalogId}-${n}`,
    title: row.book ? row.book.title : entry.title,
    author: row.book?.author || entry.author || "",
    series: row.book?.series || entry.series || "",
    pageCount: entry.pageCount || row.book?.pageCount || null,
    yearRead: yearLabel === "Before 2023" ? null : Number(yearLabel),
    yearLabel,
    section: yearLabel,
    status: "read",
    listTitle: entry.title,
    listAuthor: entry.author || "",
    listOrder: entry.listOrder,
  };
}

function unmatchedBook(entry) {
  const id = `list-${slugId(entry.title, entry.author)}`;
  return {
    id,
    catalogId: id,
    libraryThingId: null,
    title: entry.title,
    author: entry.author || "",
    series: entry.series || "",
    seriesIndex: null,
    yearRead: null,
    yearsRead: [],
    dateStarted: null,
    dateFinished: null,
    rating: null,
    tags: [],
    genre: "",
    pageCount: entry.pageCount || null,
    notes: "Year-list entry with no LibraryThing match.",
    isbn: "",
    publication: "",
    status: "read",
    collections: [],
    source: "year-list",
    searchTitle: entry.searchTitle || entry.title,
    cover: null,
    coverSource: null,
    spineColor: hashColor(entry.author || entry.title),
  };
}

function sectionCopy(book, section, status, yearLabel = section) {
  return {
    ...book,
    id: `${book.id}::${slugYear(yearLabel)}`,
    catalogId: book.id,
    yearLabel,
    section,
    status,
    yearRead: null,
  };
}

function findCatalogBook(catalog, want) {
  const title = normalizeLoose(want.title);
  const author = normalizeLoose(want.author);
  return catalog.find((book) => {
    const bookTitle = normalizeLoose(book.title);
    const bookAuthor = normalizeLoose(book.author);
    const titleHit = bookTitle === title || bookTitle.startsWith(`${title} `);
    const authorHit = !author || bookAuthor.includes(author.split(" ").at(-1)) || author.includes(bookAuthor);
    return titleHit && authorHit;
  }) || null;
}

function missingSoonBook(want) {
  const id = `soon-${slugId(want.title, want.author)}`;
  return {
    id,
    catalogId: id,
    libraryThingId: null,
    title: want.title,
    author: want.author,
    series: "",
    seriesIndex: null,
    yearRead: null,
    yearsRead: [],
    dateStarted: null,
    dateFinished: null,
    rating: null,
    tags: [],
    genre: "",
    pageCount: null,
    notes: "Named by Joel as a 2027 read. Not in the LibraryThing export.",
    isbn: "",
    isbns: [],
    publication: "",
    status: "to-read",
    collections: [],
    source: "read-soon",
    searchTitle: want.title,
    cover: null,
    coverSource: null,
    spineColor: hashColor(want.author || want.title),
  };
}

function normalizeLoose(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the|a|an)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function uniqueCoverBooks(shelf) {
  const map = new Map();
  for (const book of shelf) {
    if (!map.has(book.catalogId)) {
      map.set(book.catalogId, {
        ...book,
        id: book.catalogId,
      });
    }
  }
  return [...map.values()];
}

function isCurrentlyReading(book) {
  return (book.collections || []).some((item) => /currently reading/i.test(item)) || book.status === "reading";
}

function isRead(book) {
  const collections = book.collections || [];
  if (collections.some((item) => /unread|wishlist/i.test(item))) return false;
  return collections.some((item) => /^read$/i.test(item) || /read but unowned/i.test(item) || /owned and read/i.test(item))
    || book.status === "read";
}

function countSections(shelf) {
  const order = ["Currently reading", "2026", "2025", "2024", "2023", "Before 2023", "Year unknown", "To Read"];
  const counts = Object.fromEntries(order.map((key) => [key, 0]));
  for (const book of shelf) counts[book.section] = (counts[book.section] || 0) + 1;
  return counts;
}

function slugYear(label) {
  return String(label).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
