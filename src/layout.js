const COVER_W = 0.22;
const COVER_H = 0.33;
const WALL_H = 3.7;
const HEADER_Y = 3.28;

export function arrangeBooks(books, mode) {
  return mode === "year" ? arrangeYearRoom(books) : arrangeGroupedRoom(books, mode);
}

function arrangeYearRoom(books) {
  const bySection = groupBy(books, (book) => {
    const section = book.section || book.yearLabel || "Year unknown";
    return section === "Year unknown" ? "Year Unknown" : section;
  });
  const room = emptyRoom();

  placeWall(room, bySection.get("2024") || [], {
    label: "2024",
    axis: "x",
    fixed: 0.22,
    from: 0.45,
    to: 6.15,
    rotY: 0,
    cover: { w: 0.24, h: 0.36, gapX: 0.03, gapY: 0.05 },
    rows: 6,
    readingOrder: true,
  });
  placeWall(room, bySection.get("2025") || [], {
    label: "2025",
    axis: "x",
    fixed: 0.22,
    from: 6.55,
    to: 12.15,
    rotY: 0,
    cover: { w: 0.24, h: 0.36, gapX: 0.035, gapY: 0.055 },
    rows: 6,
    readingOrder: true,
  });
  placeWall(room, bySection.get("2023") || [], {
    label: "2023",
    axis: "z",
    fixed: 0.22,
    from: 2.3,
    to: 6.4,
    rotY: Math.PI / 2,
    cover: { w: 0.26, h: 0.39, gapX: 0.04, gapY: 0.06 },
    rows: 5,
    readingOrder: true,
  });
  placeWall(room, bySection.get("2026") || [], {
    label: "2026",
    axis: "z",
    fixed: 12.38,
    from: 1.5,
    to: 6.3,
    rotY: -Math.PI / 2,
    cover: { w: 0.23, h: 0.345, gapX: 0.03, gapY: 0.05 },
    rows: 6,
    readingOrder: true,
  });
  placeWall(room, bySection.get("Before 2023") || [], {
    label: "Before 2023",
    axis: "x",
    fixed: 11.18,
    from: 0.5,
    to: 12.1,
    rotY: Math.PI,
    cover: { w: 0.22, h: 0.33, gapX: 0.025, gapY: 0.045 },
    rows: 6,
    readingOrder: true,
  });

  placeFeatureTable(room, bySection.get("Currently reading") || []);
  placeAlcove(room, bySection.get("To Read") || [], "To Read", toReadAlcove());
  placeAlcove(room, bySection.get("Year Unknown") || [], "Year Unknown", yearUnknownAlcove());

  room.signs.push(headerSign("Currently reading", 6.3, 1.58, 6.42, 0, 1.7));

  return finishRoom(room, {
    minX: -6.7,
    maxX: 19.7,
    minZ: 0.28,
    maxZ: 11.35,
    start: { x: 6.3, z: 9.35, yaw: 0 },
  });
}

function arrangeGroupedRoom(books, mode) {
  const unique = uniqueCatalogBooks(books);
  const groups = grouped(unique, mode);
  const room = emptyRoom();
  const slots = groupedSlots();
  let slot = 0;
  for (const group of groups) {
    for (const book of group.books) {
      if (slot >= slots.length) break;
      const place = slots[slot++];
      room.placements.push(placeBook(book, group.label, place));
    }
    const first = room.placements.find((item) => item.section === group.label);
    if (first) {
      room.signs.push({
        label: group.label,
        x: first.x + Math.sin(first.rotY) * 0.04,
        y: Math.min(3.05, first.y + first.height / 2 + 0.16),
        z: first.z + Math.cos(first.rotY) * 0.04,
        rotY: first.rotY,
        width: 1.15,
        height: 0.2,
      });
    }
  }
  room.signs.push(headerSign(modeLabel(mode), 6.3, HEADER_Y, 0.28, 0, 2.6));
  return finishRoom(room, {
    minX: -6.7,
    maxX: 19.7,
    minZ: 0.28,
    maxZ: 11.35,
    start: { x: 6.3, z: 9.35, yaw: 0 },
  });
}

function emptyRoom() {
  return { placements: [], signs: [], racks: [], colliders: [], tables: [] };
}

function placeWall(room, books, wall) {
  if (!books.length) return;
  const length = wall.to - wall.from;
  const pitchY = wall.cover.h + wall.cover.gapY;
  const maxRows = Math.max(1, Math.floor((2.95 - 0.58) / pitchY) + 1);
  const rows = Math.min(wall.rows, books.length, maxRows);
  const cols = Math.ceil(books.length / rows);
  const pitchX = Math.min(wall.cover.w + wall.cover.gapX, (length - 0.16) / cols);
  const used = cols * pitchX;
  const start = wall.from + (length - used) / 2 + pitchX / 2;
  const topY = 2.92;
  const width = Math.min(wall.cover.w, pitchX - 0.018);
  const leftToRight = wall.axis === "x" ? Math.cos(wall.rotY) >= 0 : Math.sin(wall.rotY) < 0;
  books.forEach((book, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const slot = wall.readingOrder && !leftToRight ? cols - 1 - col : col;
    const along = start + slot * pitchX;
    const y = topY - row * pitchY;
    const x = (wall.axis === "x" ? along : wall.fixed) + Math.sin(wall.rotY) * 0.14;
    const z = (wall.axis === "z" ? along : wall.fixed) + Math.cos(wall.rotY) * 0.14;
    room.placements.push(placeBook(book, wall.label, {
      x, y, z, rotY: wall.rotY, width, height: wall.cover.h,
    }));
  });
  room.racks.push(wallRack(wall, length));
  room.colliders.push(wallCollider(wall, length));
  addBaySigns(room, wall, length);
}

function placeFeatureTable(room, books) {
  const table = { x: 6.3, z: 5.55, w: 2.8, d: 1.35, h: 0.92 };
  room.tables.push(table);
  room.colliders.push({
    minX: table.x - table.w / 2,
    maxX: table.x + table.w / 2,
    minZ: table.z - table.d / 2,
    maxZ: table.z + table.d / 2,
  });
  const count = books.length;
  books.forEach((book, index) => {
    const col = index - (count - 1) / 2;
    const x = table.x + col * 0.36;
    const z = table.z + 0.18;
    room.placements.push(placeBook(book, "Currently reading", {
      x,
      y: table.h + 0.28,
      z,
      rotY: 0,
      width: 0.3,
      height: 0.45,
    }));
  });
}

function placeAlcove(room, books, label, alcove) {
  if (!books.length) return;
  const walls = alcove.walls;
  const total = walls.reduce((sum, wall) => sum + (wall.to - wall.from), 0);
  let offset = 0;
  walls.forEach((wall, index) => {
    const share = index === walls.length - 1
      ? books.length - offset
      : Math.floor(books.length * ((wall.to - wall.from) / total));
    const slice = books.slice(offset, offset + share);
    offset += share;
    placeWall(room, slice, { ...wall, label, rows: alcove.rows, cover: alcove.cover });
  });
  for (const box of alcove.colliders) room.colliders.push(box);
}

function toReadAlcove() {
  return {
    rows: 9,
    cover: { w: 0.16, h: 0.24, gapX: 0.018, gapY: 0.03 },
    walls: [
      { axis: "x", fixed: 3.42, from: 13.55, to: 19.35, rotY: 0 },
      { axis: "z", fixed: 19.42, from: 3.6, to: 11.05, rotY: -Math.PI / 2 },
      { axis: "x", fixed: 11.18, from: 13.55, to: 19.35, rotY: Math.PI },
    ],
    colliders: [
      { minX: 13.15, maxX: 19.7, minZ: 3.15, maxZ: 3.35 },
      { minX: 19.5, maxX: 19.7, minZ: 3.15, maxZ: 11.35 },
      { minX: 13.15, maxX: 19.7, minZ: 11.2, maxZ: 11.4 },
    ],
  };
}

function yearUnknownAlcove() {
  return {
    rows: 9,
    cover: { w: 0.16, h: 0.24, gapX: 0.018, gapY: 0.03 },
    walls: [
      { axis: "x", fixed: 6.55, from: -6.35, to: -0.4, rotY: 0 },
      { axis: "z", fixed: -6.42, from: 6.75, to: 11.05, rotY: Math.PI / 2 },
      { axis: "x", fixed: 11.18, from: -6.35, to: -0.4, rotY: Math.PI },
    ],
    colliders: [
      { minX: -6.7, maxX: -0.15, minZ: 6.28, maxZ: 6.48 },
      { minX: -6.7, maxX: -6.5, minZ: 6.28, maxZ: 11.35 },
      { minX: -6.7, maxX: -0.15, minZ: 11.2, maxZ: 11.4 },
    ],
  };
}

function groupedSlots() {
  const slots = [];
  const walls = [
    { axis: "x", fixed: 0.22, from: 0.5, to: 12.1, rotY: 0 },
    { axis: "z", fixed: 0.22, from: 1.4, to: 10.8, rotY: Math.PI / 2 },
    { axis: "z", fixed: 12.38, from: 1.4, to: 6.3, rotY: -Math.PI / 2 },
    { axis: "x", fixed: 11.18, from: 0.5, to: 12.1, rotY: Math.PI },
    ...toReadAlcove().walls,
    ...yearUnknownAlcove().walls,
  ];
  for (const wall of walls) {
    const length = wall.to - wall.from;
    const rows = 8;
    const cols = Math.max(1, Math.floor(length / 0.2));
    const pitchX = length / cols;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const along = wall.from + pitchX * (col + 0.5);
        slots.push({
          x: (wall.axis === "x" ? along : wall.fixed) + Math.sin(wall.rotY) * 0.14,
          z: (wall.axis === "z" ? along : wall.fixed) + Math.cos(wall.rotY) * 0.14,
          y: 2.9 - row * 0.3,
          rotY: wall.rotY,
          width: 0.18,
          height: 0.27,
        });
      }
    }
  }
  return slots;
}

// Wall covers are about 0.24 wide, treated as a 6 inch book, so 1 inch is 0.04.
export const BOOK_THICKNESS = 0.04;

function placeBook(book, section, place) {
  const nx = Math.sin(place.rotY);
  const nz = Math.cos(place.rotY);
  return {
    book,
    section,
    x: place.x,
    y: place.y,
    z: place.z,
    width: place.width,
    height: place.height,
    thickness: BOOK_THICKNESS,
    rotY: place.rotY,
    facing: nx >= 0 ? 1 : -1,
    standX: place.x + nx * 1.25,
    standZ: place.z + nz * 1.25,
    yaw: place.rotY,
  };
}

function addBaySigns(room, wall, length) {
  const bayCount = Math.max(1, Math.ceil(length / 3.7));
  for (let i = 0; i < bayCount; i++) {
    const from = wall.from + (length * i) / bayCount;
    const to = wall.from + (length * (i + 1)) / bayCount;
    const mid = (from + to) / 2;
    const x = (wall.axis === "x" ? mid : wall.fixed) + Math.sin(wall.rotY) * 0.22;
    const z = (wall.axis === "z" ? mid : wall.fixed) + Math.cos(wall.rotY) * 0.22;
    room.signs.push(headerSign(wall.label, x, HEADER_Y, z, wall.rotY, Math.min(2.3, (to - from) * 0.62)));
  }
}

function wallRack(wall, length) {
  const depth = 0.12;
  if (wall.axis === "x") {
    return {
      x: (wall.from + wall.to) / 2,
      z: wall.fixed - Math.cos(wall.rotY) * 0.04,
      w: length,
      d: depth,
      h: 3.15,
      axis: "x",
    };
  }
  return {
    x: wall.fixed - Math.sin(wall.rotY) * 0.04,
    z: (wall.from + wall.to) / 2,
    w: depth,
    d: length,
    h: 3.15,
    axis: "z",
  };
}

function wallCollider(wall, length) {
  if (wall.axis === "x") {
    return {
      minX: wall.from,
      maxX: wall.to,
      minZ: wall.fixed - 0.16,
      maxZ: wall.fixed + 0.16,
    };
  }
  return {
    minX: wall.fixed - 0.16,
    maxX: wall.fixed + 0.16,
    minZ: wall.from,
    maxZ: wall.to,
  };
}

function headerSign(label, x, y, z, rotY, width) {
  return { label, x, y, z, rotY, width, height: label === "Currently reading" ? 0.24 : 0.38 };
}

function finishRoom(room, spec) {
  const bounds = {
    minX: spec.minX,
    maxX: spec.maxX,
    minZ: spec.minZ,
    maxZ: spec.maxZ,
    width: spec.maxX - spec.minX,
    depth: spec.maxZ - spec.minZ,
  };
  room.colliders.push(
    { minX: -6.7, maxX: 19.7, minZ: -0.05, maxZ: 0.16 },
    { minX: -6.7, maxX: -0.05, minZ: 0.1, maxZ: 6.3 },
    { minX: 12.5, maxX: 13.25, minZ: 0.1, maxZ: 6.55 },
    { minX: 12.5, maxX: 13.25, minZ: 8.7, maxZ: 11.4 },
    { minX: -0.05, maxX: 12.5, minZ: 11.28, maxZ: 11.5 },
  );
  return {
    placements: room.placements,
    signs: room.signs,
    dividers: [],
    racks: room.racks,
    shelves: ledgesFromPlacements(room.placements),
    tables: room.tables,
    colliders: room.colliders,
    bayCount: room.signs.length,
    aisleCount: 1,
    bounds,
    start: spec.start,
    wallH: WALL_H,
  };
}

function ledgesFromPlacements(placements) {
  const rows = new Map();
  for (const item of placements) {
    if (item.section === "Currently reading") continue;
    const along = Math.abs(Math.sin(item.rotY)) > 0.5 ? item.z : item.x;
    const wall = Math.abs(Math.sin(item.rotY)) > 0.5 ? item.x.toFixed(2) : item.z.toFixed(2);
    const key = `${item.rotY.toFixed(3)}|${wall}|${item.y.toFixed(2)}`;
    const row = rows.get(key) || { rotY: item.rotY, y: item.y, height: item.height, min: along, max: along, x: item.x, z: item.z };
    row.min = Math.min(row.min, along - item.width / 2);
    row.max = Math.max(row.max, along + item.width / 2);
    row.height = Math.max(row.height, item.height);
    rows.set(key, row);
  }
  const frontLip = 0.052;
  const depth = frontLip + BOOK_THICKNESS + 0.012;
  const shift = frontLip - depth / 2;
  return [...rows.values()].map((row) => {
    const mid = (row.min + row.max) / 2;
    const side = Math.abs(Math.sin(row.rotY)) > 0.5;
    return {
      x: side ? row.x + Math.sin(row.rotY) * shift : mid,
      y: row.y - row.height / 2 - 0.02,
      z: side ? mid : row.z + Math.cos(row.rotY) * shift,
      rotY: row.rotY,
      length: row.max - row.min + 0.08,
      depth,
    };
  });
}

function groupBy(books, keyFn) {
  const map = new Map();
  for (const book of books) {
    const key = keyFn(book);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(book);
  }
  for (const list of map.values()) {
    if (list.some((book) => book.listOrder != null)) list.sort((a, b) => a.listOrder - b.listOrder);
    else list.sort(compareBooks);
  }
  return map;
}

function grouped(books, mode) {
  const map = new Map();
  for (const book of books) {
    const label = sectionLabel(book, mode);
    if (!map.has(label)) map.set(label, []);
    map.get(label).push(book);
  }
  const labels = [...map.keys()].sort((a, b) => compareLabels(a, b, mode));
  return labels.map((label) => ({ label, books: map.get(label).slice().sort(compareBooks) }));
}

function uniqueCatalogBooks(books) {
  const map = new Map();
  for (const book of books) {
    const key = book.catalogId || book.id;
    const prev = map.get(key);
    if (!prev || sectionRank(book) < sectionRank(prev)) map.set(key, book);
  }
  return [...map.values()];
}

function sectionRank(book) {
  const order = ["Currently reading", "2026", "2025", "2024", "2023", "Before 2023", "Year Unknown", "Year unknown", "To Read"];
  const index = order.indexOf(book.section || book.yearLabel || "");
  return index === -1 ? 50 : index;
}

function sectionLabel(book, mode) {
  if (mode === "author") return book.author || "Unknown author";
  if (mode === "series") return book.series || "Standalone";
  if (mode === "genre") return book.genre || "General";
  if (mode === "rating") {
    if (book.rating == null) return "Unrated";
    return `${book.rating} stars`;
  }
  return "Shelves";
}

function compareLabels(a, b, mode) {
  if (mode === "rating") {
    const rank = (label) => (label === "Unrated" ? -1 : Number(label));
    return rank(b) - rank(a);
  }
  return a.localeCompare(b);
}

function compareBooks(a, b) {
  const series = (a.series || "").localeCompare(b.series || "");
  if (series) return series;
  const ai = a.seriesIndex ?? 999;
  const bi = b.seriesIndex ?? 999;
  if (ai !== bi) return ai - bi;
  return a.title.localeCompare(b.title);
}

function modeLabel(mode) {
  return mode[0].toUpperCase() + mode.slice(1);
}

export function signPosition(sign) {
  return sign;
}

export function baySignPosition() {
  return { x: 0, y: 0, z: 0, facing: 1 };
}

export function dividerPosition() {
  return { x: 0, y: 0, z: 0, facing: 1 };
}

export { COVER_W, COVER_H };
