import { normalizeTitle } from "./bibliography.mjs";


const PINNED = {
  "kingdom keepers": "282876328",
  "kingdom keepers vii": "282876656",
  "kingdom keepers syndrome": "282876277",
  "the ghost road": "282878226",
  "ghost road": "282878226",
  "complete father brown stories": "285967005",
  "black book of buried secrets": "282876483",
  "postmodern pilgrims progress": "281181196",
};

export function matchYearEntries(entries, catalog) {
  const index = buildIndex(catalog);
  const byLt = new Map(catalog.map((book) => [String(book.libraryThingId), book]));
  const usedByYear = new Map();
  const matched = [];
  const unmatched = [];

  const pending = entries.map((entry) => ({ entry, book: null }));
  for (const exactOnly of [true, false]) {
    for (const row of pending) {
      if (row.book) continue;
      const used = usedByYear.get(row.entry.year) || new Set();
      const pinnedId = PINNED[normalizeTitle(row.entry.title)] || PINNED[normalizeTitle(row.entry.searchTitle || "")];
      const pinned = pinnedId ? byLt.get(pinnedId) : null;
      const hit = pinned && !used.has(pinned.id) ? pinned : findMatch(row.entry, index, used, exactOnly);
      if (!hit) continue;
      if (!usedByYear.has(row.entry.year)) usedByYear.set(row.entry.year, new Set());
      usedByYear.get(row.entry.year).add(hit.id);
      row.book = hit;
    }
  }
  for (const row of pending) {
    matched.push(row);
    if (!row.book) unmatched.push(row.entry);
  }
  return { matched, unmatched };
}

function buildIndex(catalog) {
  return catalog.map((book) => {
    const titles = titleKeys(book.title);
    return {
      book,
      titles,
      authorKeys: authorKeys(book.author),
      seriesKeys: (book.seriesList || [book.series]).filter(Boolean).map((item) => normalizeTitle(item)),
    };
  });
}

function findMatch(entry, index, used, exactOnly = false) {
  const wantTitles = titleKeys(entry.searchTitle || entry.title);
  const wantAuthor = authorKeys(entry.author);
  const wantSeries = entry.series ? normalizeTitle(entry.series.replace(/#\s*\d+.*/, "")) : "";
  const wantIndex = seriesIndex(entry.series);
  let best = null;

  for (const item of index) {
    if (used.has(item.book.id)) continue;
    let titleScore = scoreTitles(wantTitles, item.titles, entry.title, item.book.title);
    if (exactOnly && titleScore < 100) continue;
    if (!exactOnly && !sharesDistinctiveToken(entry, item.book)) continue;
    if (!exactOnly && omnibusMismatch(entry.title, item.book.title)) continue;
    const bookIndex = seriesIndex(item.book.title) || seriesIndex(item.book.series);
    if (wantIndex && bookIndex && wantIndex === bookIndex && wantSeries && item.seriesKeys.some((key) => key.includes(wantSeries) || wantSeries.includes(key))) {
      titleScore = Math.max(titleScore, 86);
    }
    if (titleScore <= 0) continue;
    const authorScore = scoreAuthors(wantAuthor, item.authorKeys, entry.author, item.book.author);
    const looseAuthor = /^(various|anonymous|unknown)$/i.test(entry.author || "");
    const seriesScore = wantSeries && item.seriesKeys.some((key) => key.includes(wantSeries) || wantSeries.includes(key)) ? 8 : 0;
    if (!looseAuthor && wantAuthor.length && item.authorKeys.length && authorScore <= 0 && titleScore < 100) continue;
    const score = titleScore + authorScore + seriesScore + editionScore(entry.title, item.book.title);
    if (!best || score > best.score) best = { book: item.book, score, titleScore };
  }

  if (!best) return null;
  if (best.titleScore < 68 && best.score < 84) return null;
  return best.book;
}

function sharesDistinctiveToken(entry, book) {
  const seriesTokens = new Set(significantTokens(entry.series || ""));
  let want = significantTokens(entry.title).filter((token) => token.length > 3 && !seriesTokens.has(token));
  if (!want.length) want = significantTokens(entry.title).filter((token) => token.length > 2);
  if (!want.length) return true;
  const got = new Set(significantTokens(`${book.title} ${book.series || ""}`));
  const hits = want.filter((token) => got.has(token));
  return hits.length >= Math.ceil(want.length * 0.6);
}

function strongTitle(entry, book) {
  const want = significantTokens(entry.title).filter((token) => token.length > 2);
  if (want.length < 2) return false;
  const got = new Set(significantTokens(book.title));
  return want.every((token) => got.has(token));
}

function omnibusMismatch(want, got) {
  const omnibus = /\b(ultimate|omnibus|space trilogy)\b/i;
  return omnibus.test(got) && !omnibus.test(want);
}

function editionScore(want, got) {
  const left = String(want || "").toLowerCase();
  const right = String(got || "").toLowerCase();
  let score = 0;
  if (/\bone\b|\b1\b|disney lands/.test(left) && /disney lands/.test(right) && !/book two|book 2/.test(right)) score += 12;
  if (/disney lands/.test(left) && /book two|legacy of secrets/.test(right)) score -= 20;
  return score;
}

function seriesIndex(text) {
  const match = String(text || "").match(/#\s*(\d+)/);
  return match ? Number(match[1]) : null;
}

function titleKeys(title) {
  const decoded = decodeEntities(title);
  const full = normalizeTitle(decoded);
  const noParen = normalizeTitle(decoded.replace(/\([^)]*\)/g, " "));
  const beforeColon = normalizeTitle(decoded.split(":")[0]);
  const afterColon = normalizeTitle(decoded.split(":").slice(1).join(" "));
  return {
    exact: [...new Set([full, noParen].filter((item) => item.length >= 2))],
    loose: [...new Set([full, noParen, beforeColon, afterColon].filter((item) => item.length >= 2))],
  };
}

function scoreTitles(want, got, rawWant, rawGot) {
  const wantExact = want.exact || want;
  const gotExact = got.exact || got;
  const wantLoose = want.loose || want;
  const gotLoose = got.loose || got;
  let best = 0;
  for (const a of wantExact) {
    for (const b of gotExact) {
      if (a === b) best = Math.max(best, 100);
    }
  }
  want = wantLoose;
  got = gotLoose;
  const wantTokens = significantTokens(rawWant);
  const gotTokens = significantTokens(rawGot);
  if (wantTokens.length && wantTokens.every((token) => gotTokens.includes(token))) {
    const extra = gotTokens.filter((token) => !wantTokens.includes(token)).length;
    best = Math.max(best, extra <= 6 ? 90 - extra : 74);
  }
  for (const a of want) {
    for (const b of got) {
      if (a === b) best = Math.max(best, 94);
      else if (a.length >= 4 && b.length >= 4 && (b.includes(a) || a.includes(b))) {
        const shorter = Math.min(a.length, b.length);
        const longer = Math.max(a.length, b.length);
        const ratio = shorter / longer;
        if (a.length >= 8 && b.includes(a)) best = Math.max(best, 88);
        else if (ratio >= 0.72) best = Math.max(best, 80 + Math.round(ratio * 10));
        else if (shorter >= 8 && ratio >= 0.4) best = Math.max(best, 72);
      } else {
        const overlap = tokenOverlap(a, b);
        if (overlap >= 0.84) best = Math.max(best, 78);
      }
    }
  }
  return best;
}

function significantTokens(text) {
  const stop = new Set(["the", "a", "an", "of", "and", "or", "to", "in", "for", "vol", "volume", "book", "series"]);
  return normalizeTitle(decodeEntities(text))
    .split(" ")
    .filter((token) => token.length > 1 && !stop.has(token));
}

function tokenOverlap(a, b) {
  const left = new Set(a.split(" ").filter((token) => token.length > 1));
  const right = new Set(b.split(" ").filter((token) => token.length > 1));
  if (!left.size || !right.size) return 0;
  let hit = 0;
  for (const token of left) if (right.has(token)) hit++;
  return hit / Math.max(left.size, right.size);
}

function authorKeys(author) {
  const text = normalizeTitle(decodeEntities(author || "")).replace(/\s+/g, " ").trim();
  if (!text) return [];
  const parts = text.split(" ").filter((part) => part.length > 1 && !["and", "with"].includes(part));
  const compact = text.replace(/\s+/g, "");
  return [...new Set([...parts, compact].filter(Boolean))];
}

function scoreAuthors(want, got, rawWant, rawGot) {
  if (!want.length || !got.length) return 0;
  const wantCompact = normalizeTitle(rawWant || "").replace(/\s+/g, "");
  const gotCompact = normalizeTitle(rawGot || "").replace(/\s+/g, "");
  if (wantCompact && gotCompact && (wantCompact === gotCompact || gotCompact.includes(wantCompact) || wantCompact.includes(gotCompact))) {
    return 18;
  }
  const gotSet = new Set(got);
  const hits = want.filter((part) => gotSet.has(part) || got.some((item) => item.includes(part) || part.includes(item)));
  if (!hits.length) return 0;
  if (hits.includes(want.at(-1)) || hits.length >= 2) return 18;
  return 8;
}

export function decodeEntities(value) {
  return String(value || "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}
