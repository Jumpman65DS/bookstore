import { readFileSync } from "node:fs";
import { expandAuthor, lookupTitle } from "./bibliography.mjs";
import { parseReadingLogFile } from "./parse-reading-log.mjs";

const TITLE_ALIASES = {
  "foundation and empire": "Foundation and Empire",
  "foundation empire": "Foundation and Empire",
  "aristophanes four plays": "Four Plays by Aristophanes",
  "four plays by aristophanes": "Four Plays by Aristophanes",
  "wasps and other plays": "Aristophanes: Wasps and Other Plays",
  "voyager echoes": "Star Trek Voyager: Echoes",
  "super mario": "TIME Super Mario special",
  "heaven booklet": "Heaven",
  "constitution and other founding docs": "The Constitution of the United States and Other Founding Documents",
  "the soul": "The Soul",
  "holy bible niv": "Holy Bible NIV",
  "colour of magic": "The Color of Magic",
  "the colour of magic": "The Color of Magic",
  "the cahill files silent night": "Silent Night",
  "cahill files silent night": "Silent Night",
  "the return disney lands": "Kingdom Keepers: The Return Book One Disney Lands",
  "the cahill files the submarine job": "The Submarine Job",
  "the cahill files the redcoat chase": "The Redcoat Chase",
  "the hunters": "The Hunters",
  "7 habits": "The 7 Habits of Highly Effective People",
  "save the cat": "Save the Cat",
  "kidnapped": "Kidnapped",
  "the histories": "Herodotus: The Histories",
  timetrap: "Star Trek: Timetrap",
  "return of the king": "The Return of the King",
  "fellowship of the ring": "The Fellowship of the Ring",
  "ender s game": "Ender's Game",
  "mistborn the final empire": "The Final Empire",
  "the final empire": "The Final Empire",
};

export function parseYearLists({ yearsDir, readingLogPath }) {
  const entries = [];
  entries.push(...parsePre2023(readFileSync(`${yearsDir}/pre-2023-books.md`, "utf8")));
  entries.push(...parseProseYear(readFileSync(`${yearsDir}/2023-books.md`, "utf8"), "2023"));
  entries.push(...parseProseYear(readFileSync(`${yearsDir}/2024-books.md`, "utf8"), "2024"));
  const log = parseReadingLogFile(readingLogPath);
  for (const book of log.books.filter((item) => item.yearRead === 2025)) {
    const alias = TITLE_ALIASES[normalizeLoose(book.title)];
    entries.push({
      year: "2025",
      title: alias || book.title,
      author: book.author || "",
      series: book.series || "",
      pageCount: book.pageCount || null,
      searchTitle: alias || book.searchTitle || book.title,
      source: "reading-log.md#2025",
    });
  }
  entries.push(...parse2026(readFileSync(`${yearsDir}/2026-books.md`, "utf8")));
  return entries;
}

function parsePre2023(markdown) {
  const entries = [];
  for (const line of markdown.split(/\r?\n/)) {
    const match = line.match(/^\s*\d+\.\s+(.*)$/);
    if (!match) continue;
    const parsed = parseListedTitle(match[1]);
    entries.push({ year: "Before 2023", ...parsed, source: "pre-2023-books.md" });
  }
  return entries;
}

function parseProseYear(markdown, year) {
  const body = markdown
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("#"))
    .map((line) => line.trim())
    .filter(Boolean)
    .join("; ")
    .replace(/\s+/g, " ")
    .trim();
  return splitTopLevel(body, ";")
    .map((chunk) => chunk.trim().replace(/\.$/, ""))
    .filter(Boolean)
    .map((chunk) => ({ year, ...parseListedTitle(chunk), source: `${year}-books.md` }));
}

function parse2026(markdown) {
  const body = markdown
    .split(/\r?\n/)
    .filter((line) => !line.startsWith("#"))
    .map((line) => line.trim())
    .filter(Boolean)
    .join("; ");
  const entries = [];
  const re = /(?:^|;)\s*([^;]+?)\s*\((\d+)\)/g;
  let match;
  while ((match = re.exec(body))) {
    const raw = match[1].trim();
    if (!raw || /books read/i.test(raw)) continue;
    entries.push({
      year: "2026",
      ...parseListedTitle(raw),
      pageCount: Number(match[2]),
      source: "2026-books.md",
    });
  }
  return entries;
}

function parseListedTitle(raw) {
  let text = String(raw || "").replace(/\s+/g, " ").trim();
  let series = "";
  let author = "";
  const seriesTail = text.match(/^(.*?),\s+([^,]+#\s*\d+.*)$/);
  if (seriesTail && !/\([^)]+\)\s*,/.test(text)) {
    // keep going; series is often after the author paren
  }
  const withAuthorSeries = text.match(/^(.*?)\s+\(([^)]+)\)\s*(?:,\s*(.*))?$/);
  if (withAuthorSeries) {
    text = withAuthorSeries[1].trim();
    author = cleanAuthor(withAuthorSeries[2]);
    series = (withAuthorSeries[3] || "").replace(/\s*\(.*$/, "").trim();
  } else {
    const commaSeries = text.match(/^(.*?),\s+(.+)$/);
    if (commaSeries && /#\d+|series|chronicles|clues|kingdom/i.test(commaSeries[2])) {
      text = commaSeries[1].trim();
      series = commaSeries[2].trim();
    }
  }
  const alias = TITLE_ALIASES[normalizeLoose(text)];
  const meta = lookupTitle(alias || text) || {};
  return {
    title: alias || meta.canonicalTitle || meta.title || text,
    author: author || meta.author || "",
    series: series || meta.series || "",
    pageCount: null,
    searchTitle: meta.searchTitle || alias || text,
  };
}

function cleanAuthor(raw) {
  const text = String(raw || "").trim();
  if (/sanderson|lewis|butcher|zahn/i.test(text) && !/\s/.test(text)) return expandAuthor(text);
  return expandAuthor(text);
}

function normalizeLoose(title) {
  return String(title || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function splitTopLevel(text, sep) {
  const parts = [];
  let buf = "";
  let depth = 0;
  for (const ch of text) {
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === sep && depth === 0) {
      parts.push(buf);
      buf = "";
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) parts.push(buf);
  return parts;
}
