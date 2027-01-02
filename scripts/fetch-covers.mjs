import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { spawnSync } from "node:child_process";

const UA = "ShelfWalk/1.0 (personal static bookstore; cover cache for a reading log)";
const SEARCH = "https://openlibrary.org/search.json";
const COVER_VERSION = 3;
const US_UK_PUBLISHER = /ballantine|del rey|tor\b|penguin|random house|harper|orbit|ace\b|daw\b|baen|bantam|doubleday|simon|schuster|macmillan|houghton|norton|vintage|anchor|broadway|crown|knopf|little,\s*brown|hachette|gollancz|voyager|headline|hodder|tyndale|crossway|zondervan|intervarsity|\bivp\b|navpress|moody|bethany|thomas nelson|waterbrook|multnomah|university of chicago|oxford|cambridge|princeton|yale|basic books|free press|scribner|st\.?\s*martin|forge|spectra|delacorte|putnam|berkley|pocket|gallery|atria|william morrow|avon|harpercollins|grand central|titan|angry robot|chicago|routledge|wiley|bloomsbury|faber|canongate|picador|vintage|everyman|modern library|library of america|ignatius|regnery|encounter|sentinel|broadside|folio/i;

let googleApiBlocked = false;

export async function fetchCovers(books, { coverDir, cachePath, overridesPath, offline = false, delayMs = 120 }) {
  mkdirSync(coverDir, { recursive: true });
  mkdirSync(dirname(cachePath), { recursive: true });
  const cache = loadCache(cachePath);
  const overrides = loadOverrides(overridesPath);
  let fetched = 0;
  let cached = 0;
  let generated = 0;
  let skipped = 0;

  const pending = [];
  for (const book of books) {
    const key = cacheKey(book);
    const dest = join(coverDir, `${safeFile(book.id)}.jpg`);
    const cachedHit = cache[key] || cache[legacyCacheKey(book)];
    const override = findOverride(overrides, book);

    if (cachedHit?.file && cachedHit.version === COVER_VERSION && existsSync(join(coverDir, cachedHit.file)) && !overrideChanged(cachedHit, override)) {
      applyCover(book, cachedHit);
      cached++;
      continue;
    }
    if (offline) {
      if (cachedHit?.file && existsSync(join(coverDir, cachedHit.file))) {
        applyCover(book, cachedHit);
        cached++;
      } else if (existsSync(dest)) {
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
    pending.push({ book, key, dest, cachedHit, override });
  }

  let cursor = 0;
  const workers = Array.from({ length: Math.min(8, pending.length) }, async () => {
    while (cursor < pending.length) {
      const job = pending[cursor++];
      const { book, key, dest, cachedHit, override } = job;
      try {
        const found = await lookupCover(book, override);
        await sleep(delayMs);
        if (found?.url) {
          const temp = `${dest}.part`;
          await downloadCover(found.url, temp, dest);
          const record = {
            version: COVER_VERSION,
            file: `${safeFile(book.id)}.jpg`,
            source: found.source,
            size: found.size || "L",
            language: found.language || "eng",
            openLibraryKey: found.key || null,
            coverId: found.coverId || null,
            matchedTitle: found.title || null,
            matchedAuthor: found.author || null,
            publisher: found.publisher || null,
            isbn: found.isbn || book.isbn || null,
            override: override ? overrideToken(override) : null,
          };
          if (!book.author && found.author) book.author = found.author;
          if (!book.pageCount && found.pages) book.pageCount = found.pages;
          if (!book.isbn && found.isbn) book.isbn = found.isbn;
          if (!book.genre && found.genre) book.genre = found.genre;
          cache[key] = record;
          applyCover(book, record);
          fetched++;
          if (fetched % 25 === 0) {
            writeFileSync(cachePath, JSON.stringify(cache, null, 2));
            console.log(`Cover ${fetched}/${pending.length}: ${book.title} ← ${record.source}`);
          }
        } else {
          cache[key] = { version: COVER_VERSION, missing: true, override: override ? overrideToken(override) : null };
          book.cover = null;
          book.coverSource = "generated";
          generated++;
          console.log(`No cover: ${book.title}`);
        }
      } catch (err) {
        console.warn(`Cover lookup failed for ${book.title}: ${err.message}`);
        if (cachedHit?.file && existsSync(join(coverDir, cachedHit.file))) {
          applyCover(book, cachedHit);
          cached++;
        } else {
          book.cover = null;
          book.coverSource = "generated";
          generated++;
        }
      }
    }
  });
  await Promise.all(workers);

  writeFileSync(cachePath, JSON.stringify(cache, null, 2));
  return { fetched, cached, generated, skipped, total: books.length };
}

function applyCover(book, record) {
  book.cover = `covers/${record.file}`;
  book.coverSource = record.source || "openlibrary";
  if (record.isbn) book.isbn = record.isbn;
}

function overrideChanged(cachedHit, override) {
  const token = override ? overrideToken(override) : null;
  return (cachedHit.override || null) !== token;
}

function overrideToken(override) {
  return override.url || override.isbn || override.coverId || JSON.stringify(override);
}

async function lookupCover(book, override) {
  if (override?.url) {
    return { url: override.url, source: "override", language: "eng", isbn: override.isbn || null, title: book.title };
  }
  if (override?.coverId) {
    const url = await firstCoverUrl([`https://covers.openlibrary.org/b/id/${override.coverId}-L.jpg?default=false`]);
    if (url) return { url, source: "override", language: "eng", coverId: override.coverId, isbn: override.isbn || null, title: book.title };
  }
  if (override?.isbn) {
    const pinned = await coverFromIsbn(override.isbn, "override");
    if (pinned && await usableCoverUrl(pinned.url)) return pinned;
  }

  for (const isbn of bookIsbns(book)) {
    const byIsbn = await coverFromIsbn(isbn, "openlibrary-isbn");
    if (byIsbn?.url) return byIsbn;
  }

  const english = await lookupEnglishOpenLibrary(book);
  if (english?.url) return english;

  const google = await lookupGoogleBooks(book, english?.isbn);
  if (google) return google;

  const isbn = english?.isbn || (await englishIsbnFromSearch(book));
  if (isbn) {
    const googleIsbn = await googleCoverFromIsbn(isbn);
    if (googleIsbn && await usableCoverUrl(googleIsbn.url)) return googleIsbn;
  }
  return null;
}

async function lookupEnglishOpenLibrary(book) {
  let fallbackIsbn = "";
  for (const title of searchTitles(book)) {
    const docs = await findWorks(book, title);
    for (const doc of docs) {
    const editions = await bestEnglishEditions(doc.key, book);
    for (const edition of editions) {
      const url = await firstCoverUrl([
        edition.coverId ? `https://covers.openlibrary.org/b/id/${edition.coverId}-L.jpg?default=false` : "",
        edition.isbn ? `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(edition.isbn)}-L.jpg?default=false` : "",
      ]);
      if (url) {
        return {
          url,
          source: edition.coverId ? "openlibrary-eng" : "openlibrary-eng-isbn",
          key: doc.key,
          coverId: edition.coverId,
          title: edition.title || doc.title,
          author: (doc.author_name || [])[0] || "",
          isbn: edition.isbn || "",
          publisher: edition.publisher || "",
          language: "eng",
          pages: doc.number_of_pages_median || null,
          genre: genreFromSubjects(doc.subject),
        };
      }
      if (edition.isbn) fallbackIsbn = fallbackIsbn || edition.isbn;
    }
    if (!book.author && doc.author_name?.[0]) book.author = doc.author_name[0];
    if (!book.pageCount && doc.number_of_pages_median) book.pageCount = doc.number_of_pages_median;
    }
  }
  return fallbackIsbn ? { isbn: fallbackIsbn } : null;
}

async function findWorks(book, title) {
  const found = [];
  const seen = new Set();
  const attempts = [{ language: "eng" }, {}];
  for (const extra of attempts) {
    const params = new URLSearchParams({
      title,
      limit: "12",
      fields: "key,title,author_name,cover_i,cover_edition_key,isbn,language,number_of_pages_median,subject,first_publish_year",
      ...extra,
    });
    const author = searchAuthor(book);
    if (author) params.set("author", author);
    let data;
    try {
      data = await getJson(`${SEARCH}?${params}`);
    } catch (err) {
      console.warn(`Open Library search failed for ${book.title}: ${err.message}`);
      continue;
    }
    for (const doc of data.docs || []) {
      if (!doc.key || seen.has(doc.key) || !isGoodMatch(book, doc, title)) continue;
      seen.add(doc.key);
      found.push(doc);
    }
    if (found.length) return found.slice(0, 4);
    await sleep(60);
  }
  if (!found.length) {
    const params = new URLSearchParams({
      q: [title, searchAuthor(book)].filter(Boolean).join(" "),
      limit: "12",
      language: "eng",
      fields: "key,title,author_name,cover_i,cover_edition_key,isbn,language,number_of_pages_median,subject,first_publish_year",
    });
    try {
      const data = await getJson(`${SEARCH}?${params}`);
      for (const doc of data.docs || []) {
        if (!doc.key || seen.has(doc.key) || !isGoodMatch(book, doc, title)) continue;
        seen.add(doc.key);
        found.push(doc);
      }
    } catch (err) {
      console.warn(`Open Library query failed for ${book.title}: ${err.message}`);
    }
  }
  return found.slice(0, 4);
}

async function findWork(book, title) {
  const docs = await findWorks(book, title);
  return docs[0] || null;
}

async function bestEnglishEditions(workKey, book) {
  const resolved = await resolveWorkKey(workKey);
  const editions = [];
  for (let offset = 0; offset < 200; offset += 100) {
    let data;
    try {
      data = await getJson(`https://openlibrary.org${resolved}/editions.json?limit=100&offset=${offset}`);
    } catch (err) {
      console.warn(`Edition lookup failed for ${book.title}: ${err.message}`);
      break;
    }
    const entries = data.entries || [];
    editions.push(...entries);
    if (entries.length < 100) break;
    await sleep(60);
  }

  return editions
    .map((edition) => scoreEdition(edition, book))
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
}

async function resolveWorkKey(key) {
  if (!key || key.includes("/works/")) return key;
  try {
    const edition = await getJson(`https://openlibrary.org${key}.json`);
    const work = edition.works?.[0]?.key;
    if (work) return work;
  } catch (err) {
    console.warn(`Work lookup failed for ${key}: ${err.message}`);
  }
  return key;
}

function scoreEdition(edition, book) {
  const languages = (edition.languages || []).map((lang) => lang.key || lang);
  const isbn = pickIsbn([...(edition.isbn_13 || []), ...(edition.isbn_10 || [])]);
  const title = edition.title || "";
  if (!titleMatches(book, title)) return null;
  if (languages.length && !languages.some((lang) => String(lang).endsWith("/eng") || lang === "eng")) return null;
  if (!languages.length && !englishIsbn(isbn) && !US_UK_PUBLISHER.test((edition.publishers || []).join(" "))) return null;

  const covers = (edition.covers || []).filter((id) => id > 0);
  const publisher = (edition.publishers || [])[0] || "";
  let score = 0;
  if (languages.some((lang) => String(lang).endsWith("/eng") || lang === "eng")) score += 50;
  if (englishIsbn(isbn)) score += 30;
  if (US_UK_PUBLISHER.test(publisher)) score += 18;
  if (covers.length) score += 60;
  if (isbn) score += 4;
  return {
    score,
    title,
    isbn,
    publisher,
    coverId: covers[0] || null,
  };
}

async function lookupGoogleBooks(book, preferredIsbn) {
  if (googleApiBlocked) {
    if (!preferredIsbn) return null;
    const fallback = await googleCoverFromIsbn(preferredIsbn);
    return fallback && await usableCoverUrl(fallback.url) ? fallback : null;
  }
  const title = book.title || book.searchTitle;
  const author = searchAuthor(book);
  const params = new URLSearchParams({
    q: author ? `intitle:${title} inauthor:${author}` : `intitle:${title}`,
    printType: "books",
    langRestrict: "en",
    maxResults: "5",
  });
  try {
    const data = await getJson(`https://www.googleapis.com/books/v1/volumes?${params}`);
    const items = data.items || [];
    const match = items.find((item) => {
      const info = item.volumeInfo || {};
      if (info.language && info.language !== "en") return false;
      return titleMatches(book, info.title || "");
    });
    if (!match) return preferredIsbn ? googleCoverFromIsbn(preferredIsbn) : null;
    const info = match.volumeInfo || {};
    const isbn = pickIsbn((info.industryIdentifiers || []).map((id) => id.identifier)) || preferredIsbn || "";
    if (isbn) {
      const byIsbn = await googleCoverFromIsbn(isbn);
      if (byIsbn && await usableCoverUrl(byIsbn.url)) {
        byIsbn.title = info.title;
        byIsbn.author = (info.authors || [])[0] || "";
        byIsbn.pages = info.pageCount || null;
        return byIsbn;
      }
    }
    const thumb = info.imageLinks?.thumbnail || info.imageLinks?.smallThumbnail;
    if (thumb) {
      const url = thumb.replace("http://", "https://").replace("zoom=1", "zoom=0").replace("&edge=curl", "");
      return {
        url,
        source: "google-books",
        language: "eng",
        isbn,
        title: info.title,
        author: (info.authors || [])[0] || "",
        pages: info.pageCount || null,
      };
    }
  } catch (err) {
    if (/429|quota|RESOURCE_EXHAUSTED/i.test(err.message)) googleApiBlocked = true;
    console.warn(`Google Books search failed for ${book.title}: ${err.message}`);
  }
  if (!preferredIsbn) return null;
  const fallback = await googleCoverFromIsbn(preferredIsbn);
  return fallback && await usableCoverUrl(fallback.url) ? fallback : null;
}

async function englishIsbnFromSearch(book) {
  for (const title of searchTitles(book)) {
    const doc = await findWork(book, title);
    const isbn = pickEnglishIsbn(doc?.isbn);
    if (isbn) return isbn;
  }
  return "";
}

async function googleCoverFromIsbn(isbn) {
  if (!isbn) return null;
  const url = `https://books.google.com/books/content?vid=ISBN${encodeURIComponent(isbn)}&printsec=frontcover&img=1&zoom=0`;
  return { url, source: "google-books", language: "eng", isbn, size: "L" };
}

async function coverFromIsbn(isbn, source) {
  const ol = await firstCoverUrl([
    `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(isbn)}-L.jpg?default=false`,
  ]);
  if (ol) return { url: ol, source: source === "override" ? "override" : "openlibrary-isbn", language: "eng", isbn, title: null };
  const google = await googleCoverFromIsbn(isbn);
  if (google && await usableCoverUrl(google.url)) return { ...google, source: source === "override" ? "override" : "google-books-isbn" };
  return null;
}

async function usableCoverUrl(url) {
  const temp = join("/tmp", `cover-probe-${Math.random().toString(16).slice(2)}.img`);
  try {
    await download(url, temp);
    const google = url.includes("books.google.com") || url.includes("google.com/books");
    if (google && readFileSync(temp).length < 20000) return false;
    return looksLikeCover(temp, { minEdge: google ? 140 : 70 }) && !blankCover(temp);
  } catch {
    return false;
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
}

async function firstCoverUrl(urls) {
  for (const url of urls.filter(Boolean)) {
    try {
      if (await coverExists(url)) return url;
    } catch {
      // Try the next candidate.
    }
  }
  return "";
}

function searchTitles(book) {
  const titles = [];
  const add = (value) => {
    const text = String(value || "").replace(/\s+/g, " ").trim();
    if (text && !titles.some((item) => item.toLowerCase() === text.toLowerCase())) titles.push(text);
  };
  add(book.title);
  add(book.searchTitle);
  if (book.author && book.author !== "Various") {
    const author = book.author.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    for (const title of [...titles]) add(title.replace(new RegExp(author, "ig"), "").trim());
    const last = lastName(book.author);
    if (last.length > 2) {
      for (const title of [...titles]) add(title.replace(new RegExp(`\\b${last}\\b`, "ig"), "").trim());
    }
  }
  if (/^the /i.test(book.title || "")) add(book.title.replace(/^the /i, ""));
  else if (book.title) add(`The ${book.title}`);
  return titles.slice(0, 4);
}

function searchAuthor(book) {
  if (!book.author || ["Various", "Anonymous", "TIME", "Nintendo"].includes(book.author)) return "";
  return book.author.split(",")[0].replace(/\s+and\s+.*/, "");
}

function isGoodMatch(book, doc, title) {
  const want = significantTokens(title || book.searchTitle || book.title);
  const got = significantTokens(doc.title || "");
  if (!want.length || !got.length) return false;
  const overlap = want.filter((token) => got.includes(token));
  const ratio = overlap.length / want.length;
  if (ratio < 0.6) return false;
  if (book.author && !["Various", "Anonymous", "TIME", "Nintendo"].includes(book.author)) {
    const last = lastName(book.author);
    const authors = (doc.author_name || []).join(" ");
    const latinAuthors = /[a-z]/i.test(authors);
    if (last && last.length > 2 && latinAuthors && !authors.toLowerCase().includes(last)) return false;
  }
  return true;
}

function titleMatches(book, title) {
  const candidates = [book.title, book.searchTitle].filter(Boolean);
  return candidates.some((candidate) => {
    const want = significantTokens(candidate);
    const got = significantTokens(title);
    if (!want.length || !got.length) return false;
    const overlap = want.filter((token) => got.includes(token));
    return overlap.length / want.length >= 0.6;
  });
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
  return ids.find((id) => id.length === 13 && englishIsbn(id))
    || ids.find((id) => id.length === 13)
    || ids.find((id) => id.length === 10)
    || "";
}

function pickEnglishIsbn(list) {
  const ids = (list || []).map((id) => String(id).replace(/[^0-9Xx]/g, ""));
  return ids.find((id) => id.length === 13 && englishIsbn(id)) || "";
}

function englishIsbn(isbn) {
  return /^(978)?[01]/.test(String(isbn || ""));
}

async function coverExists(url) {
  const res = await fetch(url, {
    method: "GET",
    redirect: "follow",
    headers: { "User-Agent": UA, Range: "bytes=0-64" },
    signal: AbortSignal.timeout(20000),
  });
  const type = res.headers.get("content-type") || "";
  return res.ok && type.includes("image");
}

function looksLikeCover(dest, { minEdge = 80 } = {}) {
  try {
    const buf = readFileSync(dest);
    if (buf.length < 2500) return false;
    const jpeg = buf[0] === 0xff && buf[1] === 0xd8;
    const png = buf[0] === 0x89 && buf[1] === 0x50;
    if (!jpeg && !png) return false;
    const size = jpeg ? jpegSize(buf) : pngSize(buf);
    if (!size) return false;
    return Math.min(size.w, size.h) >= minEdge && Math.max(size.w, size.h) >= 100;
  } catch {
    return false;
  }
}

function pngSize(buf) {
  if (buf.length < 24) return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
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

async function downloadCover(url, temp, dest) {
  await download(url, temp);
  const google = url.includes("books.google.com") || url.includes("google.com/books");
  if ((google && readFileSync(temp).length < 20000) || !looksLikeCover(temp, { minEdge: google ? 140 : 70 }) || blankCover(temp)) {
    unlinkSync(temp);
    throw new Error("downloaded file is not a usable cover");
  }
  normalizeJpeg(temp, dest);
  if (existsSync(temp)) unlinkSync(temp);
}

function blankCover(src) {
  const result = spawnSync("python3", ["-c", `
from PIL import Image
im = Image.open(${JSON.stringify(src)}).convert("RGB").resize((32, 48))
pixels = list(im.getdata())
avg = tuple(sum(p[i] for p in pixels) / len(pixels) for i in range(3))
var = sum(sum((p[i] - avg[i]) ** 2 for i in range(3)) for p in pixels) / len(pixels)
raise SystemExit(0 if var < 40 else 1)
`], { encoding: "utf8" });
  return result.status === 0;
}

function normalizeJpeg(src, dest) {
  const result = spawnSync("python3", ["-c", `
from PIL import Image
im = Image.open(${JSON.stringify(src)}).convert("RGB")
im.thumbnail((900, 1400))
im.save(${JSON.stringify(dest)}, "JPEG", quality=86, optimize=True)
`], { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(result.stderr || "cover conversion failed");
  }
}

async function download(url, dest) {
  const res = await fetch(url, {
    redirect: "follow",
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`download ${res.status}`);
  const type = res.headers.get("content-type") || "";
  if (!type.includes("image")) throw new Error(`not an image (${type})`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(dest));
}

async function getJson(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`search ${res.status} ${body.slice(0, 180)}`);
  }
  return res.json();
}

function loadCache(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return {};
  }
}

function loadOverrides(path) {
  if (!path || !existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    console.warn(`Cover overrides could not be read: ${err.message}`);
    return {};
  }
}

function bookIsbns(book) {
  const ids = [...(book.isbns || []), book.isbn].filter(Boolean);
  return [...new Set(ids)];
}

function cacheKey(book) {
  return book.id || legacyCacheKey(book);
}

function legacyCacheKey(book) {
  return [book.isbn || "", book.searchTitle || book.title, book.author || ""].join("|").toLowerCase();
}

function findOverride(overrides, book) {
  return overrides[book.id]
    || overrides[book.catalogId]
    || overrides[book.title]
    || overrides[slugHint(book)]
    || null;
}

function slugHint(book) {
  return `${book.searchTitle || book.title}-${book.author || ""}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

function safeFile(id) {
  return String(id).replace(/[^a-zA-Z0-9._-]+/g, "-").slice(0, 90);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
