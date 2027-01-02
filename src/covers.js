import * as THREE from "three";

const LOW = 72;
const MID = 160;
const HIGH = 512;
const MAX_HIGH = 22;
const MAX_MID = 70;
const MAX_BYTES = 42 * 1024 * 1024;
const LOAD_DISTANCE = 14;
const HIGH_DISTANCE = 3.4;
const MID_DISTANCE = 8.4;

export function createCoverLibrary() {
  const entries = new Map();
  const queue = [];
  let active = 0;
  let bytes = 0;

  function coverKey(book) {
    return book.catalogId || book.id;
  }

  function ensure(book) {
    const key = coverKey(book);
    if (entries.has(key)) return entries.get(key);
    const placeholder = makeGeneratedTexture(book, MID, Math.round(MID * 1.5));
    const entry = {
      book,
      image: null,
      loading: false,
      failed: false,
      tier: "placeholder",
      texture: placeholder,
      bytes: textureBytes(placeholder),
      dim: 1,
      materials: new Set(),
    };
    bytes += entry.bytes;
    entries.set(key, entry);
    return entry;
  }

  function bind(book, material) {
    const entry = ensure(book);
    entry.materials.add(material);
    material.map = entry.texture;
    material.color.setScalar(entry.dim);
    material.needsUpdate = true;
  }

  function unbind(material) {
    for (const entry of entries.values()) entry.materials.delete(material);
  }

  function setDim(bookId, dim) {
    const entry = entries.get(bookId);
    if (!entry) return;
    entry.dim = dim;
    for (const material of entry.materials) material.color.setScalar(dim);
  }

  function update(camera, placements) {
    const ranked = placements.map((item) => ({
      item,
      dist: camera.position.distanceTo(new THREE.Vector3(item.x, item.y, item.z)),
    })).sort((a, b) => a.dist - b.dist);

    for (const { item, dist } of ranked) {
      const entry = ensure(item.book);
      if (dist > 24) continue;
      if (item.book.cover && !entry.image && !entry.loading && dist < LOAD_DISTANCE) {
        if (entry.failed && entry.retryAt && performance.now() < entry.retryAt) continue;
        entry.failed = false;
        enqueue(entry, dist);
      }
      const want = desiredTier(entry, dist);
      if (want !== entry.tier) setTier(entry, want);
    }

    pump();
    enforceBudget(ranked);
  }

  function desiredTier(entry, dist) {
    if (!entry.image) return "placeholder";
    if (dist <= HIGH_DISTANCE) return "high";
    if (dist <= MID_DISTANCE) return "mid";
    return "low";
  }

  function enqueue(entry, dist) {
    entry.loading = true;
    queue.push({ entry, dist });
    queue.sort((a, b) => a.dist - b.dist);
  }

  function pump() {
    while (active < 4 && queue.length) {
      const job = queue.shift();
      if (!job.entry.loading || job.entry.image) continue;
      active++;
      loadImage(job.entry).finally(() => {
        active--;
        pump();
      });
    }
  }

  async function loadImage(entry) {
    try {
      const image = await loadHtmlImage(coverUrl(entry.book.cover));
      entry.image = image;
      entry.failed = false;
      setTier(entry, "low");
    } catch {
      entry.failed = true;
      entry.retryAt = performance.now() + 2500;
    } finally {
      entry.loading = false;
    }
  }

  function setTier(entry, tier) {
    if (tier !== "placeholder" && !entry.image) tier = "placeholder";
    if (tier === entry.tier && entry.texture) return;
    const next = tier === "placeholder"
      ? makeGeneratedTexture(entry.book, MID, Math.round(MID * 1.5))
      : tier === "high"
        ? textureFromImage(entry.image, HIGH)
        : canvasTexture(entry.image, tier === "mid" ? MID : LOW);
    replaceTexture(entry, next, tier);
  }

  function replaceTexture(entry, texture, tier) {
    bytes -= entry.bytes;
    if (entry.texture) entry.texture.dispose();
    entry.texture = texture;
    entry.tier = tier;
    entry.bytes = textureBytes(texture);
    bytes += entry.bytes;
    for (const material of entry.materials) {
      material.map = texture;
      material.needsUpdate = true;
    }
  }

  function enforceBudget(ranked) {
    const keyOf = (item) => item.book.catalogId || item.book.id;
    const high = ranked.filter(({ item }) => entries.get(keyOf(item))?.tier === "high");
    for (let i = MAX_HIGH; i < high.length; i++) {
      const entry = entries.get(keyOf(high[i].item));
      if (entry) setTier(entry, "mid");
    }
    const mid = ranked.filter(({ item }) => entries.get(keyOf(item))?.tier === "mid");
    for (let i = MAX_MID; i < mid.length; i++) {
      const entry = entries.get(keyOf(mid[i].item));
      if (entry) setTier(entry, "low");
    }
    if (bytes <= MAX_BYTES) return;
    for (let i = ranked.length - 1; i >= 0 && bytes > MAX_BYTES; i--) {
      const entry = entries.get(keyOf(ranked[i].item));
      if (!entry || entry.tier === "placeholder" || entry.tier === "low") continue;
      setTier(entry, entry.tier === "high" ? "mid" : "low");
    }
  }

  function aspect(bookId) {
    const entry = entries.get(bookId);
    if (entry?.image?.naturalWidth && entry.image?.naturalHeight) {
      return entry.image.naturalWidth / entry.image.naturalHeight;
    }
    if (entry?.image?.width && entry.image?.height) {
      return entry.image.width / entry.image.height;
    }
    return 2 / 3;
  }

  function stats() {
    let high = 0;
    let mid = 0;
    let low = 0;
    for (const entry of entries.values()) {
      if (entry.tier === "high") high++;
      else if (entry.tier === "mid") mid++;
      else if (entry.tier === "low") low++;
    }
    return { bytes, high, mid, low, books: entries.size };
  }

  return { bind, unbind, setDim, update, stats, ensure, aspect };
}

function coverUrl(path) {
  return new URL(path.replace(/^\.\//, ""), document.baseURI).href;
}

function loadHtmlImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("cover failed"));
    image.src = url;
  });
}

function canvasTexture(image, maxEdge) {
  const scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
  const w = Math.max(1, Math.round(image.width * scale));
  const h = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0, w, h);
  return finishTexture(new THREE.CanvasTexture(canvas));
}

function textureFromImage(image, maxEdge) {
  if (Math.max(image.width, image.height) <= maxEdge) {
    const texture = new THREE.Texture(image);
    texture.needsUpdate = true;
    return finishTexture(texture);
  }
  return canvasTexture(image, maxEdge);
}

export function makeGeneratedTexture(book, width = 256, height = 384) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const base = book.spineColor || "#6b4428";
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "rgba(255, 244, 220, 0.12)";
  ctx.fillRect(width * 0.08, height * 0.06, width * 0.84, height * 0.88);
  ctx.strokeStyle = "rgba(255, 236, 200, 0.85)";
  ctx.lineWidth = Math.max(2, width * 0.025);
  ctx.strokeRect(width * 0.07, height * 0.05, width * 0.86, height * 0.9);
  ctx.fillStyle = "#fff6e4";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  wrapText(ctx, book.title || "Untitled", width / 2, height * 0.42, width * 0.78, Math.max(14, width * 0.11), Math.max(16, width * 0.13));
  ctx.font = `600 ${Math.max(11, width * 0.07)}px Georgia`;
  ctx.fillStyle = "rgba(255, 244, 220, 0.9)";
  wrapText(ctx, book.author || "Author unknown", width / 2, height * 0.78, width * 0.78, Math.max(11, width * 0.07), Math.max(13, width * 0.085));
  return finishTexture(new THREE.CanvasTexture(canvas));
}

function wrapText(ctx, text, x, y, maxWidth, fontSize, lineHeight) {
  ctx.font = `700 ${fontSize}px Georgia`;
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, 5);
  const start = y - ((shown.length - 1) * lineHeight) / 2;
  shown.forEach((part, i) => ctx.fillText(part, x, start + i * lineHeight, maxWidth));
}

function finishTexture(texture) {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

function textureBytes(texture) {
  const image = texture.image;
  const w = image?.width || 1;
  const h = image?.height || 1;
  return w * h * 4;
}
