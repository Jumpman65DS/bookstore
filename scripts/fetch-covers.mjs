import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

const UA = "ShelfWalk/1.0 (personal static bookstore; cover cache for a reading log)";
const SEARCH = "https://openlibrary.org/search.json";

export async function fetchCovers(books, { coverDir, cachePath, offline = false, delayMs = 180 }) {
  mkdirSync(coverDir, { recursive: true });
  mkdirSync(dirname(cachePath), { recursive: true });
  const cache = loadCache(cachePath);
  let fetched = 0;
  let cached = 0;
  let generated = 0;
  let skipped = 0;

  for (const book of books) {
    const key = cacheKey(book);
    const dest = join(coverDir, `${safeFile(book.id)}.jpg`);
    const cachedHit = cache[key];

    if (cachedHit?.file && existsSync(join(coverDir, cachedHit.file))) {
      if (!offline && cachedHit.size !== "L") {
        const upgraded = await upgradeCover(book, cachedHit, dest);
        if (upgraded) {
          cache[key] = upgraded;
          applyCover(book, upgraded);
          fetched++;
          await sleep(delayMs);
          continue;
        }
      }
      applyCover(book, cachedHit);
      cached++;
      continue;
    }
    if (cachedHit?.missing && offline) {
      book.cover = null;
      book.coverSource = "generated";
      generated++;
      continue;
    }
    if (offline) {
      if (existsSync(dest)) {
        book.cover = `covers/${safeFile(book.id)}.jpg`;
        book.coverSource = book.coverSource || "cache";
        cached++;
      } else {
        book.cover = null;
        book.coverSource = "generated";
        skipped++;
      }
      continue;
    }

    try {
      const found = await lookupCover(book);
      await sleep(delayMs);
      if (found?.url) {
        const temp = `${dest}.part`;
        await download(found.url, temp);
        if (!looksLikeCover(temp)) {
          unlinkSync(temp);
          throw new Error("downloaded file is not a usable cover");
        }
        renameSync(temp, dest);
        const record = {
          file: `${safeFile(book.id)}.jpg`,
          source: found.source,
          size: found.size || "L",
          openLibraryKey: found.key || null,
          coverId: found.coverId || null,
          matchedTitle: found.title || null,
          matchedAuthor: found.author || null,
          isbn: found.isbn || book.isbn || null,
        };
        if (!book.author && found.author) book.author = found.author;
        if (!book.pageCount && found.pages) book.pageCount = found.pages;
        if (!book.isbn && found.isbn) book.isbn = found.isbn;
        if (!book.genre && found.genre) book.genre = found.genre;
        cache[key] = record;
        applyCover(book, record);
        fetched++;
      } else {
        cache[key] = { missing: true };
        book.cover = null;
        book.coverSource = "generated";
        generated++;
      }
    } catch (err) {
      console.warn(`Cover lookup failed for ${book.title}: ${err.message}`);
      book.cover = existsSync(dest) ? `covers/${safeFile(book.id)}.jpg` : null;
      book.coverSource = book.cover ? "cache" : "generated";
      if (!book.cover) generated++;
    }
  }

  writeFileSync(cachePath, JSON.stringify(cache, null, 2));
  return { fetched, cached, generated, skipped, total: books.length };
}

function applyCover(book, record) {
  book.cover = `covers/${record.file}`;
  book.coverSource = record.source || "openlibrary";
  if (!book.isbn && record.isbn) book.isbn = record.isbn;
}

async function upgradeCover(book, cachedHit, dest) {
  const isbn = cachedHit.isbn || book.isbn;
  const urls = [];
  if (isbn) urls.push(`https://covers.openlibrary.org/b/isbn/${encodeURIComponent(isbn)}-L.jpg?default=false`);
  if (cachedHit.coverId) urls.push(`https://covers.openlibrary.org/b/id/${cachedHit.coverId}-L.jpg?default=false`);
  if (cachedHit.openLibraryKey) {
    try {
      const meta = await getJson(`https://openlibrary.org${cachedHit.openLibraryKey}.json`);
      const coverId = (meta.covers || []).find((id) => id > 0);
      if (coverId) urls.push(`https://covers.openlibrary.org/b/id/${coverId}-L.jpg?default=false`);
    } catch (err) {
      console.warn(`Cover id lookup failed for ${book.title}: ${err.message}`);
    }
  }
  for (const url of urls) {
    try {
      if (!(await coverExists(url))) continue;
      const temp = `${dest}.part`;
      await download(url, temp);
      if (!looksLikeCover(temp)) {
        unlinkSync(temp);
        throw new Error("downloaded file is not a usable cover");
      }
      renameSync(temp, dest);
      return { ...cachedHit, size: "L", isbn: isbn || cachedHit.isbn || null };
    } catch (err) {
      console.warn(`Large cover upgrade failed for ${book.title}: ${err.message}`);
    }
  }
  return null;
}

async function lookupCover(book) {
  if (book.isbn) {
    const isbnUrl = `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(book.isbn)}-L.jpg?default=false`;
    if (await coverExists(isbnUrl)) {
      return { url: isbnUrl, source: "openlibrary-isbn", isbn: book.isbn };
    }
    const mediumUrl = `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(book.isbn)}-M.jpg?default=false`;
    if (await coverExists(mediumUrl)) {
      return { url: mediumUrl, source: "openlibrary-isbn", isbn: book.isbn, size: "M" };
    }
  }

  const params = new URLSearchParams({
    title: book.searchTitle || book.title,
    limit: "5",
    fields: "key,title,author_name,cover_i,isbn,number_of_pages_median,subject,first_publish_year",
  });
  if (book.author && book.author !== "Various" && book.author !== "Anonymous" && book.author !== "TIME" && book.author !== "Nintendo") {
    params.set("author", book.author.split(",")[0].replace(/\s+and\s+.*/, ""));
  }
  const data = await getJson(`${SEARCH}?${params}`);
  const docs = data.docs || [];
  const match = docs.find((doc) => isGoodMatch(book, doc) && doc.cover_i);
  if (match) {
    const large = `https://covers.openlibrary.org/b/id/${match.cover_i}-L.jpg?default=false`;
    const medium = `https://covers.openlibrary.org/b/id/${match.cover_i}-M.jpg?default=false`;
    const url = (await coverExists(large)) ? large : medium;
    return {
      url,
      source: "openlibrary-search",
      key: match.key,
      coverId: match.cover_i,
      size: url === large ? "L" : "M",
      title: match.title,
      author: (match.author_name || [])[0] || "",
      isbn: pickIsbn(match.isbn),
      pages: match.number_of_pages_median || null,
      genre: genreFromSubjects(match.subject),
    };
  }

  // A close title match without a cover can still fill author or pages.
  const meta = docs.find((doc) => isGoodMatch(book, doc));
  if (meta) {
    if (!book.author && meta.author_name?.[0]) book.author = meta.author_name[0];
    if (!book.pageCount && meta.number_of_pages_median) book.pageCount = meta.number_of_pages_median;
    if (!book.isbn) book.isbn = pickIsbn(meta.isbn) || book.isbn;
  }
  return null;
}

function isGoodMatch(book, doc) {
  const want = significantTokens(book.searchTitle || book.title);
  const got = significantTokens(doc.title || "");
  if (!want.length || !got.length) return false;
  const overlap = want.filter((token) => got.includes(token));
  const ratio = overlap.length / want.length;
  if (ratio < 0.6) return false;
  if (book.author && book.author !== "Various" && book.author !== "Anonymous") {
    const last = lastName(book.author);
    const authors = (doc.author_name || []).join(" ").toLowerCase();
    if (last && last.length > 2 && !authors.includes(last)) return false;
  }
  return true;
}

function significantTokens(text) {
  const stop = new Set(["the", "a", "an", "of", "and", "or", "to", "in", "for", "vol", "volume"]);
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((token) => token.length > 1 && !stop.has(token));
}

function lastName(author) {
  const cleaned = author.replace(/\(.*?\)/g, "").trim();
  const parts = cleaned.split(/\s+/);
  return (parts.at(-1) || "").toLowerCase().replace(/[^a-z]/g, "");
}

function genreFromSubjects(subjects) {
  const text = (subjects || []).slice(0, 12).join(" ").toLowerCase();
  if (/science fiction|sci-fi/.test(text)) return "Science Fiction";
  if (/fantasy/.test(text)) return "Fantasy";
  if (/mystery|detective/.test(text)) return "Mystery";
  if (/history|historical/.test(text)) return "History";
  if (/philosophy/.test(text)) return "Philosophy";
  if (/religion|christian|theology/.test(text)) return "Religion";
  return "";
}

function pickIsbn(list) {
  const ids = (list || []).map((id) => String(id).replace(/[^0-9Xx]/g, ""));
  return ids.find((id) => id.length === 13) || ids.find((id) => id.length === 10) || "";
}

async function coverExists(url) {
  const res = await fetch(url, { method: "HEAD", redirect: "follow", headers: { "User-Agent": UA } });
  return res.ok && (res.headers.get("content-type") || "").includes("image");
}

function looksLikeCover(dest) {
  try {
    const buf = readFileSync(dest);
    if (buf.length < 2500 || buf[0] !== 0xff || buf[1] !== 0xd8) return false;
    const size = jpegSize(buf);
    return Boolean(size && size.w >= 80 && size.h >= 100);
  } catch {
    return false;
  }
}

function jpegSize(buf) {
  let i = 2;
  while (i < buf.length - 8) {
    if (buf[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = buf[i + 1];
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    }
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}

async function download(url, dest) {
  const res = await fetch(url, { redirect: "follow", headers: { "User-Agent": UA } });
  if (!res.ok) throw new Error(`download ${res.status}`);
  const type = res.headers.get("content-type") || "";
  if (!type.includes("image")) throw new Error(`not an image (${type})`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(dest));
}

async function getJson(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" } });
  if (!res.ok) throw new Error(`search ${res.status}`);
  return res.json();
}

function loadCache(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return {};
  }
}

function cacheKey(book) {
  return [book.isbn || "", book.searchTitle || book.title, book.author || ""].join("|").toLowerCase();
}

function safeFile(id) {
  return String(id).replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 90);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
