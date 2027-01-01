import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { hashColor, normalizeTitle, slugId } from "./bibliography.mjs";

const HEADER_ALIASES = {
  "book id": "bookId",
  bookid: "bookId",
  books_id: "bookId",
  title: "title",
  "primary author": "author",
  primaryauthor: "author",
  "author (last, first)": "author",
  author: "author",
  "secondary author": "secondaryAuthor",
  secondaryauthor: "secondaryAuthor",
  publication: "publication",
  "publication info": "publication",
  date: "publicationYear",
  review: "review",
  rating: "rating",
  stars: "rating",
  comment: "comment",
  comments: "comment",
  "private comment": "privateComment",
  privatecomment: "privateComment",
  summary: "summary",
  "page count": "pageCount",
  pages: "pageCount",
  "date started": "dateStarted",
  datestarted: "dateStarted",
  "date read": "dateFinished",
  dateread: "dateFinished",
  "date ended": "dateFinished",
  tags: "tags",
  "your tags": "tags",
  collections: "collections",
  isbn: "isbn",
  isbns: "isbns",
  originalisbn: "isbn",
  series: "series",
  genre: "genre",
  subjects: "subjects",
};

export function findLibraryThingExports(dir) {
  let names = [];
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  return names
    .filter((name) => !name.startsWith("."))
    .map((name) => join(dir, name))
    .filter((path) => statSync(path).isFile())
    .filter((path) => [".json", ".tsv", ".txt", ".csv", ".tab"].includes(extname(path).toLowerCase()))
    .sort();
}

export function importLibraryThingFile(path) {
  const raw = readFileSync(path);
  const text = stripBom(raw.toString("utf8"));
  const ext = extname(path).toLowerCase();
  if (ext === ".json" || text.trim().startsWith("{") || text.trim().startsWith("[")) {
    return importLibraryThingJson(JSON.parse(text), path);
  }
  return importLibraryThingDelimited(text, path);
}

export function importLibraryThingJson(data, sourcePath = "") {
  const rows = [];
  if (Array.isArray(data)) {
    for (const row of data) rows.push(row);
  } else if (data && typeof data === "object") {
    if (Array.isArray(data.books)) {
      for (const row of data.books) rows.push(row);
    } else {
      for (const [key, row] of Object.entries(data)) {
        if (row && typeof row === "object") rows.push({ books_id: row.books_id || key, ...row });
      }
    }
  }
  const books = rows.map((row) => normalizeRecord(flattenJson(row), sourcePath)).filter((book) => book.title);
  return { books, format: "json", sourcePath, rowCount: rows.length };
}

export function importLibraryThingDelimited(text, sourcePath = "") {
  const lines = text.split(/\r?\n/).filter((line) => line.length);
  if (!lines.length) return { books: [], format: "delimited", sourcePath, rowCount: 0 };
  const delimiter = detectDelimiter(lines[0]);
  const headers = parseDelimitedLine(lines[0], delimiter).map((h) => h.trim());
  const books = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseDelimitedLine(lines[i], delimiter);
    if (cols.every((c) => !String(c).trim())) continue;
    const row = {};
    headers.forEach((header, idx) => {
      row[header] = cols[idx] ?? "";
    });
    const book = normalizeRecord(row, sourcePath);
    if (book.title) books.push(book);
  }
  return {
    books,
    format: delimiter === "\t" ? "tsv" : "csv",
    sourcePath,
    rowCount: books.length,
  };
}

function flattenJson(row) {
  const out = { ...row };
  if (row.primaryauthor && !row["Primary Author"]) out["Primary Author"] = row.primaryauthor;
  if (row.books_id && !row["Book Id"]) out["Book Id"] = row.books_id;
  if (row.dateread && !row["Date Read"]) out["Date Read"] = Array.isArray(row.dateread) ? row.dateread.join(", ") : row.dateread;
  if (row.datestarted && !row["Date Started"]) out["Date Started"] = Array.isArray(row.datestarted) ? row.datestarted.join(", ") : row.datestarted;
  if (row.pages && !row["Page Count"]) out["Page Count"] = row.pages;
  if (row.rating != null && row.Rating == null) out.Rating = row.rating;
  if (row.review && !row.Review) out.Review = row.review;
  if (row.comment && !row.Comment) out.Comment = row.comment;
  if (row.privatecomment && !row["Private Comment"]) out["Private Comment"] = row.privatecomment;
  if (row.publication && !row.Publication) out.Publication = row.publication;
  if (row.series && !row.Series) out.Series = Array.isArray(row.series) ? row.series.join("; ") : row.series;
  if (row.tags && !row.Tags) out.Tags = Array.isArray(row.tags) ? row.tags.join(", ") : row.tags;
  if (row.collections && !row.Collections) out.Collections = Array.isArray(row.collections) ? row.collections.join(", ") : row.collections;
  if (row.genre && !row.Genre) out.Genre = Array.isArray(row.genre) ? row.genre.join(", ") : row.genre;
  if (row.isbn && !row.ISBN) {
    if (typeof row.isbn === "object") {
      out.ISBN = row.isbn["2"] || row.isbn["0"] || Object.values(row.isbn)[0] || "";
      out.ISBNs = Object.values(row.isbn).join(", ");
    } else {
      out.ISBN = row.isbn;
    }
  }
  if (row.originalisbn && !out.ISBN) out.ISBN = row.originalisbn;
  if (Array.isArray(row.authors) && !out["Primary Author"]) {
    const primary = row.authors.find((a) => !a.role || /author/i.test(a.role)) || row.authors[0];
    if (primary) out["Primary Author"] = primary.fl || primary.lf || "";
  }
  return out;
}

function normalizeRecord(row, sourcePath) {
  const mapped = {};
  for (const [key, value] of Object.entries(row)) {
    const alias = HEADER_ALIASES[String(key).trim().toLowerCase()];
    if (alias && (mapped[alias] == null || mapped[alias] === "")) mapped[alias] = value;
  }
  const title = cleanText(mapped.title);
  const author = displayAuthor(cleanText(mapped.author));
  const isbn = pickIsbn(mapped.isbn, mapped.isbns);
  const tags = splitList(mapped.tags);
  const collections = splitList(mapped.collections);
  const genreList = splitList(mapped.genre);
  const dateFinished = latestDate(mapped.dateFinished);
  const dateStarted = latestDate(mapped.dateStarted);
  const yearRead = dateFinished ? Number(dateFinished.slice(0, 4)) : null;
  const rating = parseRating(mapped.rating);
  const pageCount = parsePages(mapped.pageCount);
  const notes = [mapped.review, mapped.comment, mapped.privateComment]
    .map(cleanText)
    .filter(Boolean)
    .join("\n\n");
  const status = statusFromCollections(collections, dateFinished);
  const series = cleanText(mapped.series);
  return {
    id: mapped.bookId ? `lt-${cleanText(mapped.bookId)}` : slugId(title, author),
    libraryThingId: cleanText(mapped.bookId) || null,
    title,
    author,
    series,
    seriesIndex: null,
    yearRead,
    yearsRead: yearRead ? [yearRead] : [],
    dateStarted,
    dateFinished,
    rating,
    tags,
    genre: genreList[0] || "",
    pageCount,
    notes,
    isbn,
    publication: cleanText(mapped.publication),
    status,
    collections,
    source: "librarything",
    sourceFile: sourcePath,
    searchTitle: title,
    cover: null,
    coverSource: null,
    spineColor: hashColor(author || title),
  };
}

function statusFromCollections(collections, dateFinished) {
  const joined = collections.join(" | ").toLowerCase();
  if (joined.includes("currently reading")) return "reading";
  if (dateFinished || joined.includes("read")) return "read";
  if (joined.includes("to read") || joined.includes("wishlist")) return "to-read";
  return "owned";
}

export function includeLibraryThingBook(book) {
  const collections = (book.collections || []).map((c) => c.toLowerCase());
  const owned = collections.some((c) => c.includes("your library") || c === "library");
  const read = book.status === "read" || book.status === "reading" || Boolean(book.dateFinished);
  const wishlistOnly = book.status === "to-read" && !owned;
  if (wishlistOnly) return false;
  return owned || read || book.status === "owned" || collections.length === 0;
}

function displayAuthor(author) {
  if (!author) return "";
  if (author.includes(",")) {
    const [last, ...rest] = author.split(",");
    const first = rest.join(",").trim();
    if (first) return `${first} ${last.trim()}`.replace(/\s+/g, " ");
  }
  return author;
}

function pickIsbn(isbn, isbns) {
  const candidates = `${isbn || ""},${isbns || ""}`
    .split(/[,|]/)
    .map((part) => part.replace(/[^0-9Xx]/g, ""))
    .filter((part) => part.length === 10 || part.length === 13);
  const isbn13 = candidates.find((part) => part.length === 13);
  return isbn13 || candidates[0] || "";
}

function splitList(value) {
  if (Array.isArray(value)) return value.map(cleanText).filter(Boolean);
  return String(value || "")
    .split(/[,|]/)
    .map(cleanText)
    .filter(Boolean);
}

function parseRating(value) {
  if (value == null || value === "") return null;
  const n = Number(String(value).replace(/[^\d.]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

function parsePages(value) {
  if (value == null || value === "") return null;
  const n = Number(String(value).replace(/[^\d]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function latestDate(value) {
  if (value == null || value === "") return null;
  const text = Array.isArray(value) ? value.join(" ") : String(value);
  const matches = [...text.matchAll(/(\d{4}-\d{2}-\d{2})/g)].map((m) => m[1]);
  if (matches.length) return matches.sort().at(-1);
  const year = text.match(/\b(19|20)\d{2}\b/);
  return year ? `${year[0]}-01-01` : null;
}

function cleanText(value) {
  return String(value ?? "")
    .replace(/^\[|\]$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function detectDelimiter(headerLine) {
  const tabs = (headerLine.match(/\t/g) || []).length;
  const commas = (headerLine.match(/,/g) || []).length;
  return tabs >= commas ? "\t" : ",";
}

function parseDelimitedLine(line, delimiter) {
  const out = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

export function mergeCatalogs({ libraryThingBooks, logBooks, mode = "merge" }) {
  if (!libraryThingBooks.length) {
    return { books: logBooks, mode: "reading-log" };
  }
  if (mode === "replace") {
    return { books: libraryThingBooks.filter(includeLibraryThingBook), mode: "librarything" };
  }

  const kept = libraryThingBooks.filter(includeLibraryThingBook);
  const byTitle = new Map(kept.map((book) => [normalizeTitle(book.title), book]));
  const extras = [];
  for (const logBook of logBooks) {
    const hit = byTitle.get(normalizeTitle(logBook.title));
    if (!hit) {
      extras.push(logBook);
      continue;
    }
    if (!hit.series && logBook.series) hit.series = logBook.series;
    if (hit.seriesIndex == null && logBook.seriesIndex != null) hit.seriesIndex = logBook.seriesIndex;
    if (!hit.genre && logBook.genre) hit.genre = logBook.genre;
    if (!hit.yearRead && logBook.yearRead) {
      hit.yearRead = logBook.yearRead;
      hit.yearsRead = logBook.yearsRead;
    }
    if (!hit.dateFinished && logBook.dateFinished) hit.dateFinished = logBook.dateFinished;
    if (!hit.notes && logBook.notes) hit.notes = logBook.notes;
    if (!hit.pageCount && logBook.pageCount) hit.pageCount = logBook.pageCount;
    if (logBook.status === "reading") hit.status = "reading";
    hit.tags = [...new Set([...(hit.tags || []), ...(logBook.tags || [])])];
  }
  return { books: [...kept, ...extras], mode: "merge" };
}
