const COLS = 4;
const ROWS = 3;
const PER_BAY = COLS * ROWS;
const COVER_W = 0.32;
const COVER_H = 0.48;
const GAP_X = 0.045;
const GAP_Y = 0.12;
const BAY_PAD = 0.14;
const BAY_LEN = COLS * COVER_W + (COLS - 1) * GAP_X + BAY_PAD * 2;
const BAYS_PER_WALL = 5;
const AISLE_W = 2.7;
const RACK_D = 0.2;
const ENTRANCE = 3.5;

export function arrangeBooks(books, mode) {
  const groups = groupBooks(books, mode);
  const placements = [];
  const signs = [];
  const dividers = [];
  let bay = 0;
  let slot = 0;

  for (const group of groups) {
    if (slot !== 0) {
      const dividerSlot = slot;
      slot += 1;
      if (slot >= PER_BAY) {
        bay += 1;
        slot = 0;
      } else {
        dividers.push({ label: group.label, bay, slot: dividerSlot });
      }
    }
    signs.push({ label: group.label, bay, slot });
    for (const book of group.books) {
      if (slot >= PER_BAY) {
        bay += 1;
        slot = 0;
      }
      placements.push(placeCover(book, bay, slot, group.label));
      slot += 1;
    }
  }

  const bayCount = Math.max(1, bay + (slot > 0 ? 1 : 0));
  const aisleCount = Math.ceil(bayCount / (BAYS_PER_WALL * 2));
  const racks = [];
  const shelves = [];
  const colliders = [];

  for (let b = 0; b < bayCount; b++) {
    const frame = bayFrame(b);
    racks.push({
      x: frame.rackX,
      z: frame.z0 + BAY_LEN / 2,
      w: RACK_D,
      d: BAY_LEN - 0.04,
      h: 2.35,
    });
    for (let row = 0; row < ROWS; row++) {
      shelves.push({
        x: frame.rackX + frame.facing * (RACK_D / 2 + 0.05),
        y: rowCenterY(row) - COVER_H / 2 - 0.03,
        z: frame.z0 + BAY_LEN / 2,
        w: 0.16,
        d: BAY_LEN - 0.16,
        facing: frame.facing,
      });
    }
    colliders.push({
      minX: frame.rackX - RACK_D / 2 - 0.02,
      maxX: frame.rackX + RACK_D / 2 + 0.02,
      minZ: frame.z0,
      maxZ: frame.z0 + BAY_LEN,
    });
  }

  const depth = ENTRANCE + BAYS_PER_WALL * BAY_LEN + 1.6;
  const bounds = roomBounds(aisleCount, depth);
  const startAisle = bayFrame(0).aisleCenter;

  return {
    placements,
    signs,
    dividers,
    racks,
    shelves,
    colliders,
    bayCount,
    aisleCount,
    bounds,
    start: { x: startAisle, z: 1.85, yaw: Math.PI },
  };
}

function groupBooks(books, mode) {
  const map = new Map();
  for (const book of books) {
    const label = sectionLabel(book, mode);
    if (!map.has(label)) map.set(label, []);
    map.get(label).push(book);
  }
  const labels = [...map.keys()].sort((a, b) => compareLabels(a, b, mode));
  return labels.map((label) => ({
    label,
    books: map.get(label).slice().sort(compareBooks),
  }));
}

function sectionLabel(book, mode) {
  if (mode === "year") {
    if (book.status === "reading") return "Now reading";
    if (book.status === "dropped") return "Set aside";
    return book.yearRead ? String(book.yearRead) : "Year unknown";
  }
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
  if (mode === "year") {
    const rank = (label) => {
      if (label === "Now reading") return 0;
      if (label === "Set aside") return 1;
      if (label === "Year unknown") return 9999;
      return 10000 - Number(label);
    };
    return rank(a) - rank(b);
  }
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

function bayFrame(bay) {
  const aisle = Math.floor(bay / (BAYS_PER_WALL * 2));
  const within = bay % (BAYS_PER_WALL * 2);
  const wallBay = Math.floor(within / 2);
  const side = within % 2;
  const aisleCenter = 1.7 + aisle * (AISLE_W + RACK_D * 2 + 0.35);
  const facing = side === 0 ? 1 : -1;
  const rackX = side === 0
    ? aisleCenter - AISLE_W / 2 - RACK_D / 2
    : aisleCenter + AISLE_W / 2 + RACK_D / 2;
  const z0 = ENTRANCE + wallBay * BAY_LEN;
  return { aisle, side, wallBay, aisleCenter, facing, rackX, z0 };
}

function rowCenterY(row) {
  const top = 1.78;
  return top - row * (COVER_H + GAP_Y);
}

function placeCover(book, bay, slot, section) {
  const frame = bayFrame(bay);
  const col = slot % COLS;
  const row = Math.floor(slot / COLS);
  const z = frame.z0 + BAY_PAD + col * (COVER_W + GAP_X) + COVER_W / 2;
  const y = rowCenterY(row);
  const x = frame.rackX + frame.facing * (RACK_D / 2 + 0.062);
  return {
    book,
    section,
    bay,
    slot,
    x,
    y,
    z,
    width: COVER_W,
    height: COVER_H,
    facing: frame.facing,
    standX: frame.aisleCenter,
    standZ: z,
    yaw: frame.facing > 0 ? Math.PI / 2 : -Math.PI / 2,
  };
}

function roomBounds(aisleCount, depth) {
  const width = 1.1 + aisleCount * (AISLE_W + RACK_D * 2 + 0.35) + 0.8;
  return {
    minX: 0.25,
    maxX: width,
    minZ: 0.35,
    maxZ: depth,
    width,
    depth,
  };
}

export function signPosition(sign) {
  const frame = bayFrame(sign.bay);
  const col = sign.slot % COLS;
  const row = Math.floor(sign.slot / COLS);
  return {
    x: frame.rackX + frame.facing * (RACK_D / 2 + 0.06),
    y: 2.22,
    z: frame.z0 + BAY_PAD + col * (COVER_W + GAP_X) + COVER_W / 2,
    facing: frame.facing,
    row,
  };
}

export function baySignPosition(bay) {
  const frame = bayFrame(bay);
  return {
    x: frame.rackX + frame.facing * (RACK_D / 2 + 0.07),
    y: 2.22,
    z: frame.z0 + BAY_LEN / 2,
    facing: frame.facing,
  };
}

export function dividerPosition(divider) {
  const frame = bayFrame(divider.bay);
  const col = divider.slot % COLS;
  const row = Math.floor(divider.slot / COLS);
  return {
    x: frame.rackX + frame.facing * (RACK_D / 2 + 0.05),
    y: rowCenterY(row),
    z: frame.z0 + BAY_PAD + col * (COVER_W + GAP_X) + COVER_W / 2,
    facing: frame.facing,
  };
}

export { COLS, ROWS, COVER_W, COVER_H };
