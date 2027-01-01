import { readFileSync } from "node:fs";
import {
  expandAuthor,
  hashColor,
  lookupTitle,
  normalizeTitle,
  SERIES_EXPANSIONS,
  slugId,
} from "./bibliography.mjs";

const SKIP_HEADINGS = [
  /^2027 plans/i,
];

export function parseReadingLog(markdown) {
  const books = [];
  const unparsed = [];
  const notes = [];
  const sections = splitSections(markdown);

  for (const section of sections) {
    const heading = section.heading;
    if (SKIP_HEADINGS.some((re) => re.test(heading))) {
      unparsed.push({
        section: heading,
        text: section.body.trim().slice(0, 400),
        reason: "Plans, goals, and watch notes are not shelved as read or owned books.",
      });
      continue;
    }

    if (/currently reading/i.test(heading)) {
      parseBullets(section.body, { status: "reading", yearRead: 2026, sourceSection: heading }, books, unparsed);
      continue;
    }

    if (/finished in 2026/i.test(heading) && /cover screenshots/i.test(heading + section.body.slice(0, 80))) {
      parseProseList(section.body, { status: "read", yearRead: 2026, sourceSection: heading }, books, unparsed);
      notes.push("2026 screenshot list gives titles, and sometimes authors, but no finish dates or ratings.");
      continue;
    }

    if (/finished in 2025/i.test(heading)) {
      parseProseList(section.body, { status: "read", yearRead: 2025, sourceSection: heading }, books, unparsed);
      notes.push("2025 section records a yearly page total (21,089) and no per-book dates, ratings, or page counts.");
      continue;
    }

    if (/finished in 2024/i.test(heading)) {
      parse2024(section.body, books, unparsed, notes);
      continue;
    }

    if (/series notes/i.test(heading)) {
      parseSeriesNotes(section.body, books, unparsed, notes);
      continue;
    }

    if (/waiting for next book/i.test(heading)) {
      unparsed.push({
        section: heading,
        text: "Watch-list titles that are not yet released or not recorded as read.",
        reason: "Future books are not added to the shelves.",
      });
      continue;
    }

    if (/finished 2026/i.test(heading)) {
      parseFinishedAdditions(section.body, books, unparsed);
      continue;
    }

    if (/150 classics/i.test(heading) || /^goal:/i.test(heading)) {
      parseClassics(section.body, books, unparsed, notes);
      continue;
    }

    if (section.body.trim()) {
      unparsed.push({
        section: heading || "(preamble)",
        text: section.body.trim().slice(0, 400),
        reason: "Section was not recognized as a book list.",
      });
    }
  }

  const merged = dedupeBooks(books);
  return { books: merged, unparsed, notes };
}

function splitSections(markdown) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const sections = [];
  let current = { heading: "", body: "" };
  for (const line of lines) {
    const h = line.match(/^##\s+(.*)$/);
    if (h) {
      if (current.heading || current.body.trim()) sections.push(current);
      current = { heading: h[1].trim(), body: "" };
    } else if (/^#\s+/.test(line)) {
      continue;
    } else {
      current.body += line + "\n";
    }
  }
  if (current.heading || current.body.trim()) sections.push(current);
  return sections;
}

function parseBullets(body, ctx, books, unparsed) {
  for (const line of body.split("\n")) {
    const m = line.match(/^\s*[-*]\s+(.*)$/);
    if (!m) {
      if (line.trim()) {
        unparsed.push({ section: ctx.sourceSection, text: line.trim(), reason: "Expected a bullet." });
      }
      continue;
    }
    const item = m[1].replace(/\s+\(.*ongoing.*\)\s*$/i, "").trim();
    const split = item.split(/\s+[—–-]\s+/);
    const title = split[0].trim();
    const author = split[1] ? split[1].trim() : "";
    addBook(books, title, { ...ctx, author });
  }
}

function parseProseList(body, ctx, books, unparsed) {
  const text = body.replace(/\s+/g, " ").trim();
  if (!text) return;
  const chunks = splitTopLevel(text, ";");
  for (const chunk of chunks) {
    parseChunk(chunk, ctx, books, unparsed);
  }
}

function parseChunk(chunk, ctx, books, unparsed) {
  let text = chunk.trim().replace(/\.$/, "");
  if (!text) return;

  let author = "";
  let series = "";
  const paren = text.match(/^(.*)\(([^)]+)\)\s*$/);
  if (paren) {
    text = paren[1].trim().replace(/,$/, "");
    const bits = paren[2].split(",").map((s) => s.trim()).filter(Boolean);
    author = expandAuthor(bits[0] || "");
    if (bits[1]) series = bits[1].replace(/\s+\d+\s*-\s*\d+$/, "").trim();
  }

  // "Series: Title, Title"
  const seriesLead = text.match(/^([^:]{3,60}):\s+(.+)$/);
  if (seriesLead && !/^star trek voyager$/i.test(seriesLead[1]) && !/^star trek$/i.test(seriesLead[1]) && !/^aristophanes$/i.test(seriesLead[1]) && !/^herodotus$/i.test(seriesLead[1])) {
    series = series || seriesLead[1].trim();
    text = seriesLead[2].trim();
  }

  if (/hitchhiker'?s guide\s*1\s*-\s*5/i.test(text)) {
    for (const title of SERIES_EXPANSIONS.hitchhikers) addBook(books, title, { ...ctx, author: author || undefined, series: series || undefined });
    return;
  }

  const titles = splitTitles(text);
  if (!titles.length) {
    unparsed.push({ section: ctx.sourceSection, text: chunk.trim(), reason: "Could not split this passage into titles." });
    return;
  }
  for (const title of titles) {
    addBook(books, title, { ...ctx, author: author || undefined, series: series || undefined });
  }
}

function splitTitles(text) {
  return splitTopLevel(text, ",")
    .map((part) => part.replace(/^\+\s*/, "").replace(/^and\s+/i, "").trim())
    .filter(Boolean);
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

function parse2024(body, books, unparsed, notes) {
  const text = body.replace(/\s+/g, " ").trim();
  const ctx = { status: "read", yearRead: 2024, sourceSection: "Finished in 2024" };
  notes.push("2024 says 126 books were finished. The log names series highlights and says many nonfiction and classics are omitted.");

  const highlight = text.match(/Highlights by series:\s*(.*?)(?:\.\s*Plus many|$)/i);
  const rest = highlight ? highlight[1] : text;

  const pieces = [
    [/Ender's Game, Speaker for the Dead, Xenocide, Children of the Mind/i, ["Ender's Game", "Speaker for the Dead", "Xenocide", "Children of the Mind"]],
    [/all 7 Narnia/i, SERIES_EXPANSIONS.narnia],
    [/Out of the Silent Planet, Perelandra/i, ["Out of the Silent Planet", "Perelandra"]],
    [/Furies of Calderon, Academ's Fury/i, ["Furies of Calderon", "Academ's Fury"]],
    [/Heir to the Empire/i, ["Heir to the Empire"]],
    [/Dresden Files Storm Front through Battle Ground \+ Side Jobs, Brief Cases/i, SERIES_EXPANSIONS.dresdenThroughBattleGround],
    [/Wheel of Time complete incl\. New Spring/i, SERIES_EXPANSIONS.wheelOfTime],
    [/Stormlight:\s*Way of Kings, Words of Radiance, Oathbringer, Rhythm of War, Edgedancer, Dawnshard/i, ["The Way of Kings", "Words of Radiance", "Oathbringer", "Rhythm of War", "Edgedancer", "Dawnshard"]],
    [/Mistborn Era 2 \(Alloy of Law, Shadows of Self, Bands of Mourning, Lost Metal\)/i, ["The Alloy of Law", "Shadows of Self", "The Bands of Mourning", "The Lost Metal"]],
    [/Skyward 1-4/i, SERIES_EXPANSIONS.skyward],
    [/Reckoners 1-3/i, SERIES_EXPANSIONS.reckoners],
    [/Name of the Wind/i, ["The Name of the Wind"]],
    [/Elantris, Warbreaker, Yumi, Tress, Sunlit Man, Arcanum Unbounded, Emperor's Soul, Rithmatist, Frugal Wizard's Handbook/i, ["Elantris", "Warbreaker", "Yumi and the Nightmare Painter", "Tress of the Emerald Sea", "The Sunlit Man", "Arcanum Unbounded", "The Emperor's Soul", "The Rithmatist", "The Frugal Wizard's Handbook for Surviving Medieval England"]],
  ];

  let consumed = rest;
  for (const [re, titles] of pieces) {
    if (re.test(rest)) {
      for (const title of titles) addBook(books, title, ctx);
      consumed = consumed.replace(re, " ");
    } else {
      unparsed.push({
        section: "Finished in 2024",
        text: String(re),
        reason: "Expected 2024 highlight phrase was not found.",
      });
    }
  }

  const leftover = consumed.replace(/[;,.+\s]+/g, " ").trim();
  if (leftover) {
    unparsed.push({
      section: "Finished in 2024",
      text: leftover.slice(0, 400),
      reason: "Leftover 2024 text after named highlights.",
    });
  }

  const plus = text.match(/Plus many nonfiction\/classics\s*\(([^)]+)\)/i);
  if (plus) {
    unparsed.push({
      section: "Finished in 2024",
      text: plus[0],
      reason: "Authors are named, but individual titles are not. These books were not invented.",
    });
  }
}

function parseSeriesNotes(body, books, unparsed, notes) {
  const ctxBase = { sourceSection: "Series notes" };
  if (/Mistborn Era 1 read in 2023/i.test(body)) {
    for (const title of SERIES_EXPANSIONS.mistbornEra1) {
      addBook(books, title, { ...ctxBase, status: "read", yearRead: 2023 });
    }
  }
  if (/Currently reading The Bear and the Dragon/i.test(body)) {
    addBook(books, "The Bear and the Dragon", { ...ctxBase, status: "reading", yearRead: 2026, author: "Tom Clancy" });
  }
  if (/stopped during Wind and Truth/i.test(body)) {
    addBook(books, "Wind and Truth", {
      ...ctxBase,
      status: "dropped",
      yearRead: null,
      author: "Brandon Sanderson",
      notes: "Series notes: stopped during Wind and Truth.",
    });
  }
  if (/Kingkiller Chronicle/i.test(body)) {
    notes.push("Kingkiller Chronicle is marked dropped. The Name of the Wind stays shelved as read in 2024; later volumes are not listed as finished.");
  }
  if (/Unorthodox Chronicles/i.test(body)) {
    unparsed.push({
      section: "Series notes",
      text: "Dropped: Unorthodox Chronicles.",
      reason: "The log does not say which Unorthodox Chronicles books were finished, aside from Dead Man's Hand in the 2025 list.",
    });
  }
  const open = body.match(/Still open:[^\n]+/i);
  if (open) notes.push(open[0]);
}

function parseFinishedAdditions(body, books, unparsed) {
  for (const line of body.split("\n")) {
    const m = line.match(/^\s*[-*]\s+(.*)$/);
    if (!m) {
      if (line.trim()) unparsed.push({ section: "Finished 2026 (additions)", text: line.trim(), reason: "Expected a bullet." });
      continue;
    }
    const raw = m[1].trim();
    const title = raw.split(",")[0].replace(/\s*\(.*$/, "").trim();
    const authorMatch = raw.match(/\(([^)]+)\)/);
    let author = "";
    let series = "";
    let seriesIndex = null;
    if (authorMatch) {
      const bits = authorMatch[1].split(",").map((s) => s.trim());
      author = bits[0];
      const seriesBit = bits.find((b) => /dresden/i.test(b));
      if (seriesBit) {
        series = "Dresden Files";
        const num = seriesBit.match(/(\d+(?:\.\d+)?)/);
        if (num) seriesIndex = Number(num[1]);
      }
    }
    const dateMatch = raw.match(/finished\s+(\d{4}-\d{2}-\d{2})/i);
    const pagesMatch = raw.match(/about\s+(\d+)\s+pages/i);
    const notesMatch = raw.match(/Notes:\s*(.+)$/i);
    const extraNotes = [];
    if (/Hoopla ebook/i.test(raw)) extraNotes.push("Hoopla ebook.");
    if (notesMatch) extraNotes.push(notesMatch[1].trim());
    if (/Read as a guide to Aristotle/i.test(raw)) extraNotes.push(raw.slice(raw.indexOf("Read as a guide")));
    addBook(books, title, {
      status: "read",
      yearRead: dateMatch ? Number(dateMatch[1].slice(0, 4)) : 2026,
      dateFinished: dateMatch ? dateMatch[1] : null,
      author,
      series,
      seriesIndex,
      pageCount: pagesMatch ? Number(pagesMatch[1]) : null,
      notes: extraNotes.join(" "),
      sourceSection: "Finished 2026 (additions)",
    });
  }
}

function parseClassics(body, books, unparsed, notes) {
  const done = body.match(/Done as of[^:]*:\s*([^\n]+)/i);
  if (!done) {
    unparsed.push({ section: "Goal: 150 Classics", text: body.trim().slice(0, 300), reason: "Could not find the done-list sentence." });
    return;
  }
  notes.push("Classics named as done were added when the yearly lists did not already name them. Some plays may overlap collections already shelved.");
  const items = done[1].replace(/\.$/, "").split(";").map((s) => s.trim()).filter(Boolean);
  for (const item of items) {
    if (/^(narnia|lord of the rings|founding documents|iliad|odyssey|gilgamesh|herodotus|republic|oresteia|medea)$/i.test(item)) {
      continue;
    }
    const titles = item.split(",").map((s) => s.trim()).filter(Boolean);
    for (const title of titles) {
      addBook(books, title, {
        status: "read",
        yearRead: null,
        sourceSection: "Goal: 150 Classics",
        notes: "Named as done on the 150 Classics goal. The yearly lists do not give a finish year.",
        tags: ["classics-goal"],
      });
    }
  }
  if (/classics-list\.txt/i.test(body)) {
    unparsed.push({
      section: "Goal: 150 Classics",
      text: "Full list text saved in classics-list.txt.",
      reason: "classics-list.txt was not attached, so the unread remainder of the 150 was not imported.",
    });
  }
}

function addBook(books, rawTitle, ctx) {
  const cleaned = rawTitle.replace(/\s+/g, " ").replace(/^["']|["']$/g, "").trim();
  if (!cleaned) return;
  const meta = lookupTitle(cleaned) || {};
  const title = meta.canonicalTitle || meta.title || cleaned;
  const author = ctx.author || meta.author || "";
  const series = ctx.series || meta.series || "";
  const notes = [ctx.notes, meta.notesHint].filter(Boolean).join(" ");
  books.push({
    id: slugId(title, author),
    title,
    author,
    series,
    seriesIndex: ctx.seriesIndex ?? meta.seriesIndex ?? null,
    yearRead: ctx.yearRead ?? null,
    yearsRead: ctx.yearRead ? [ctx.yearRead] : [],
    dateStarted: null,
    dateFinished: ctx.dateFinished || null,
    rating: null,
    tags: ctx.tags || [],
    genre: meta.genre || "",
    pageCount: ctx.pageCount ?? null,
    notes,
    isbn: meta.isbn || "",
    publication: "",
    status: ctx.status || "read",
    collections: [],
    source: "reading-log",
    sourceSection: ctx.sourceSection || "",
    searchTitle: meta.searchTitle || title,
    cover: null,
    coverSource: null,
    spineColor: hashColor(author || title),
  });
}

export function dedupeBooks(books) {
  const map = new Map();
  for (const book of books) {
    const key = normalizeTitle(book.title);
    const prev = map.get(key);
    if (!prev) {
      map.set(key, book);
      continue;
    }
    const years = new Set([...(prev.yearsRead || []), ...(book.yearsRead || [])]);
    prev.yearsRead = [...years].sort();
    prev.yearRead = prev.yearsRead.length ? prev.yearsRead[prev.yearsRead.length - 1] : prev.yearRead || book.yearRead;
    if (!prev.author && book.author) prev.author = book.author;
    if (!prev.series && book.series) prev.series = book.series;
    if (prev.seriesIndex == null && book.seriesIndex != null) prev.seriesIndex = book.seriesIndex;
    if (!prev.dateFinished && book.dateFinished) prev.dateFinished = book.dateFinished;
    if (!prev.pageCount && book.pageCount) prev.pageCount = book.pageCount;
    if (!prev.genre && book.genre) prev.genre = book.genre;
    if (book.notes && !prev.notes.includes(book.notes)) prev.notes = [prev.notes, book.notes].filter(Boolean).join(" ");
    if (book.status === "reading") prev.status = "reading";
    if (prev.status === "read" && book.status === "dropped") prev.status = "dropped";
    prev.tags = [...new Set([...(prev.tags || []), ...(book.tags || [])])];
    prev.id = slugId(prev.title, prev.author);
    prev.spineColor = hashColor(prev.author || prev.title);
  }
  return [...map.values()];
}

export function parseReadingLogFile(path) {
  return parseReadingLog(readFileSync(path, "utf8"));
}
