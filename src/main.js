import * as THREE from "three";
import { arrangeBooks, BOOK_THICKNESS } from "./layout.js";
import { createCoverLibrary, makeGeneratedTexture } from "./covers.js";
import { createInspector } from "./inspect.js";

const canvas = document.querySelector("#scene");
const loading = document.querySelector("#loading");
const promptEl = document.querySelector("#prompt");
const results = document.querySelector("#results");
const searchInput = document.querySelector("#search");
const touchRoot = document.querySelector("#touch");
const isTouch = matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;

const state = {
  books: [],
  placements: [],
  layout: null,
  arrange: "year",
  query: "",
  yaw: Math.PI,
  pitch: 0,
  pos: new THREE.Vector3(1.7, 1.62, 1.85),
  keys: new Set(),
  stick: { x: 0, y: 0 },
  hover: null,
  selected: null,
  locked: false,
  placed: false,
};

const renderer = new THREE.WebGLRenderer({ canvas, antialias: !isTouch, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isTouch ? 1.35 : 1.7));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color("#cbb79a");
scene.fog = new THREE.Fog("#cbb79a", 10, 32);

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 80);
const clock = new THREE.Clock();
const covers = createCoverLibrary();

scene.add(new THREE.HemisphereLight("#fff4df", "#6a5138", 0.95));
const sun = new THREE.DirectionalLight("#ffe2b8", 0.55);
sun.position.set(4, 8, 2);
scene.add(sun);

const room = new THREE.Group();
scene.add(room);
const shelfGroup = new THREE.Group();
scene.add(shelfGroup);

let coverMeshes = [];
let coverGroups = [];
let coverClock = 0;
let inspector = null;
let heldIndex = -1;

init().catch((err) => {
  loading.querySelector("p").textContent = "The shop could not open.";
  console.error(err);
});

async function init() {
  const res = await fetch(assetUrl("data/books.json"));
  if (!res.ok) throw new Error("books.json missing");
  const payload = await res.json();
  state.books = payload.books || [];
  const unique = new Set(state.books.map((book) => book.catalogId || book.id)).size;
  document.querySelector("#book-count").textContent = `${state.books.length} copies · ${unique} books`;
  if (isTouch) {
    touchRoot.hidden = false;
    document.querySelector("#hint").textContent = "Left stick to walk · drag to look · tap a cover to open it";
  } else {
    document.querySelector("#hint").textContent = "Click to walk · WASD to move · mouse to look · click a cover to take it down";
  }
  inspector = createInspector({
    storeCamera: camera,
    onClosed() {
      restoreHeldBook();
      state.selected = null;
      results.hidden = !state.query;
    },
  });
  rebuildStore();
  bindUi();
  loading.hidden = true;
  renderer.setAnimationLoop(tick);
}

function assetUrl(path) {
  return new URL(path.replace(/^\.\//, ""), document.baseURI).href;
}

function rebuildStore() {
  if (inspector?.isOpen()) inspector.close();
  restoreHeldBook();
  state.layout = arrangeBooks(state.books, state.arrange);
  state.placements = state.layout.placements;
  buildRoom(state.layout.bounds);
  buildShelves(state.layout);
  buildCovers(state.placements);
  applySearch();
  if (!state.placed) {
    state.pos.set(state.layout.start.x, 1.62, state.layout.start.z);
    state.yaw = state.layout.start.yaw;
    state.placed = true;
  } else {
    state.pos.x = Math.min(Math.max(state.pos.x, state.layout.bounds.minX + 0.5), state.layout.bounds.maxX - 0.5);
    state.pos.z = Math.min(Math.max(state.pos.z, state.layout.bounds.minZ + 0.5), state.layout.bounds.maxZ - 0.5);
  }
}

function buildRoom(bounds) {
  disposeGroup(room);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(bounds.width + 2, bounds.depth + 2),
    new THREE.MeshStandardMaterial({ map: woodTexture("#8a5a34", "#6d4528"), roughness: 0.85 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ) / 2);
  room.add(floor);

  const wallMat = new THREE.MeshStandardMaterial({ color: "#e7d7c1", roughness: 0.92 });
  const wallH = state.layout.wallH || 3.7;
  addWall((bounds.minX + bounds.maxX) / 2, wallH / 2, bounds.minZ, bounds.width + 0.3, wallH, wallMat);
  addWall((bounds.minX + bounds.maxX) / 2, wallH / 2, bounds.maxZ, bounds.width + 0.3, wallH, wallMat);
  addSideWall(bounds.minX, wallH / 2, (bounds.minZ + bounds.maxZ) / 2, bounds.depth + 0.3, wallH, wallMat);
  addSideWall(bounds.maxX, wallH / 2, (bounds.minZ + bounds.maxZ) / 2, bounds.depth + 0.3, wallH, wallMat);
  addSideWall(0, wallH / 2, 3.2, 6.1, wallH, wallMat);
  addSideWall(12.6, wallH / 2, 3.3, 6.3, wallH, wallMat);
  addWall(16.45, wallH / 2, 3.25, 6.5, wallH, wallMat);
  addSideWall(19.6, wallH / 2, 7.3, 8.1, wallH, wallMat);
  addWall(-3.35, wallH / 2, 6.38, 6.3, wallH, wallMat);
  addSideWall(-6.6, wallH / 2, 8.85, 5.0, wallH, wallMat);

  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(bounds.width + 1, bounds.depth + 1),
    new THREE.MeshStandardMaterial({ color: "#f3eadc", roughness: 1 }),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set((bounds.minX + bounds.maxX) / 2, wallH, (bounds.minZ + bounds.maxZ) / 2);
  room.add(ceiling);

  for (const table of state.layout.tables || []) {
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(table.w, 0.08, table.d),
      new THREE.MeshStandardMaterial({ color: "#6b4428", roughness: 0.62 }),
    );
    top.position.set(table.x, table.h, table.z);
    room.add(top);
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(table.w * 0.72, table.h - 0.04, table.d * 0.62),
      new THREE.MeshStandardMaterial({ color: "#5c3b24", roughness: 0.74 }),
    );
    base.position.set(table.x, (table.h - 0.04) / 2, table.z);
    room.add(base);
  }

  scene.fog.near = 16;
  scene.fog.far = 46;
  camera.far = 90;
  camera.updateProjectionMatrix();
}

function addWall(x, y, z, w, h, mat) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), mat);
  mesh.position.set(x, y, z);
  room.add(mesh);
}

function addSideWall(x, y, z, d, h, mat) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, h, d), mat);
  mesh.position.set(x, y, z);
  room.add(mesh);
}

function addQuestionBlock(x, y, z) {
  const canvasEl = document.createElement("canvas");
  canvasEl.width = 128;
  canvasEl.height = 128;
  const ctx = canvasEl.getContext("2d");
  ctx.fillStyle = "#e2b13c";
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "#8a6414";
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 116, 116);
  ctx.fillStyle = "#6a4a10";
  ctx.font = "bold 78px Georgia";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("?", 64, 70);
  const tex = new THREE.CanvasTexture(canvasEl);
  tex.colorSpace = THREE.SRGBColorSpace;
  const block = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.28, 0.28),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 }),
  );
  block.position.set(x, y, z);
  block.userData.question = true;
  room.add(block);
}

function addPipe(x, y, z) {
  const green = new THREE.MeshStandardMaterial({ color: "#2f8f4e", roughness: 0.45 });
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 1.5, 18), green);
  pipe.position.set(x, 0.75, z);
  room.add(pipe);
  const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.18, 18), green);
  lip.position.set(x, 1.5, z);
  room.add(lip);
}

function addNook(x, z) {
  const bench = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 0.38, 0.42),
    new THREE.MeshStandardMaterial({ color: "#7a4e2d", roughness: 0.8 }),
  );
  bench.position.set(x, 0.2, z);
  room.add(bench);
}

function buildShelves(layout) {
  disposeGroup(shelfGroup);
  coverMeshes = [];
  const wood = new THREE.MeshStandardMaterial({ map: woodTexture("#7a4b2a", "#5c371e"), roughness: 0.75 });
  for (const rack of layout.racks) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(rack.w, rack.h, rack.d), wood);
    mesh.position.set(rack.x, rack.h / 2 + 0.15, rack.z);
    shelfGroup.add(mesh);
  }
  addLedges(layout.shelves || [], wood);
  for (const sign of layout.signs || []) {
    shelfGroup.add(makeSign(sign));
  }
}

function addLedges(ledges, wood) {
  if (!ledges.length) return;
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 0.026, 1),
    wood,
    ledges.length,
  );
  const dummy = new THREE.Object3D();
  ledges.forEach((ledge, index) => {
    dummy.position.set(ledge.x, ledge.y, ledge.z);
    dummy.rotation.set(0, ledge.rotY, 0);
    dummy.scale.set(ledge.length, 1, ledge.depth || 0.09);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  shelfGroup.add(mesh);
}

function makeSign(sign) {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 192;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#f4e6c8";
  ctx.fillRect(0, 0, 1024, 192);
  ctx.strokeStyle = "#6b4428";
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 1008, 176);
  ctx.fillStyle = "#3b2a1c";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const label = sign.label.length > 42 ? sign.label.slice(0, 41) + "…" : sign.label;
  let fontSize = 84;
  ctx.font = `bold ${fontSize}px Georgia`;
  while (fontSize > 28 && ctx.measureText(label).width > 960) {
    fontSize -= 2;
    ctx.font = `bold ${fontSize}px Georgia`;
  }
  ctx.fillText(label, 512, 102);
  const tex = crispTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(sign.width || 1.2, sign.height || 0.22),
    new THREE.MeshBasicMaterial({ map: tex }),
  );
  mesh.position.set(sign.x, sign.y, sign.z);
  mesh.rotation.y = sign.rotY || 0;
  return mesh;
}

function bayHeaders(placements) {
  const byBay = new Map();
  for (const item of placements) {
    if (!byBay.has(item.bay)) byBay.set(item.bay, []);
    const labels = byBay.get(item.bay);
    const label = item.section || "";
    if (label && !labels.includes(label)) labels.push(label);
  }
  return [...byBay.entries()].map(([bay, labels]) => ({
    bay: Number(bay),
    label: bayLabel(labels),
  }));
}

function bayLabel(labels) {
  if (!labels.length) return "";
  if (labels.length <= 3) return labels.join(" · ");
  return `${labels[0]} · ${labels[1]} +${labels.length - 2}`;
}

function crispTexture(canvasEl) {
  const tex = new THREE.CanvasTexture(canvasEl);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

const pageEdgeMaterial = new THREE.MeshStandardMaterial({
  map: pageEdgeTexture(),
  roughness: 0.92,
});

function pageEdgeTexture() {
  const canvasEl = document.createElement("canvas");
  canvasEl.width = 32;
  canvasEl.height = 64;
  const ctx = canvasEl.getContext("2d");
  ctx.fillStyle = "#f3ead4";
  ctx.fillRect(0, 0, 32, 64);
  ctx.fillStyle = "#e2d2b4";
  for (let y = 1; y < 64; y += 3) ctx.fillRect(0, y, 32, 1);
  const tex = crispTexture(canvasEl);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function bookBlockMaterials(book) {
  const spine = new THREE.MeshStandardMaterial({ color: book.spineColor || "#6b4428", roughness: 0.72 });
  const back = new THREE.MeshStandardMaterial({ color: book.spineColor || "#5c3b24", roughness: 0.8 });
  return [pageEdgeMaterial, spine, pageEdgeMaterial, pageEdgeMaterial, back, back];
}

function buildCovers(placements) {
  coverGroups = [];
  placements.forEach((item, index) => {
    const group = new THREE.Group();
    group.position.set(item.x, item.y, item.z);
    group.rotation.order = "YXZ";
    group.rotation.y = item.rotY || 0;
    group.rotation.x = item.section === "Currently reading" ? -0.18 : -0.04;

    const material = new THREE.MeshBasicMaterial({ toneMapped: false });
    covers.bind(item.book, material);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(item.width, item.height), material);
    mesh.userData.placementIndex = index;
    group.add(mesh);
    coverMeshes.push(mesh);

    const thickness = item.thickness || BOOK_THICKNESS;
    const back = new THREE.Mesh(
      new THREE.BoxGeometry(item.width * 0.98, item.height * 0.98, thickness),
      bookBlockMaterials(item.book),
    );
    back.position.z = -thickness / 2 - 0.002;
    group.add(back);
    group.userData.cover = mesh;
    group.userData.back = back;
    group.userData.thickness = thickness;
    shelfGroup.add(group);
    coverGroups.push(group);
  });
  cullShelfCopies();
}

function cullShelfCopies() {
  const limit = isTouch ? 18 : 24;
  state.placements.forEach((item, index) => {
    const group = coverGroups[index];
    if (!group) return;
    const dx = item.x - camera.position.x;
    const dz = item.z - camera.position.z;
    group.visible = (dx * dx + dz * dz) < limit * limit && index !== heldIndex;
  });
}

function fitShelfCovers() {
  state.placements.forEach((item, index) => {
    const group = coverGroups[index];
    if (!group?.userData.cover || !group.visible) return;
    const dx = item.x - camera.position.x;
    const dz = item.z - camera.position.z;
    if (dx * dx + dz * dz > 100) return;
    const aspect = covers.aspect(item.book.catalogId || item.book.id) || 2 / 3;
    let height = item.height;
    let width = height * aspect;
    if (width > item.width) {
      width = item.width;
      height = width / aspect;
    }
    const key = `${width.toFixed(4)}x${height.toFixed(4)}`;
    const mesh = group.userData.cover;
    if (mesh.userData.fitKey === key) return;
    mesh.geometry.dispose();
    mesh.geometry = new THREE.PlaneGeometry(width, height);
    const back = group.userData.back;
    const thickness = item.thickness || BOOK_THICKNESS;
    back.geometry.dispose();
    back.geometry = new THREE.BoxGeometry(width * 0.98, height * 0.98, thickness);
    back.position.z = -thickness / 2 - 0.002;
    group.userData.thickness = thickness;
    mesh.userData.fitKey = key;
  });
}

function makeDivider(divider) {
  const pos = dividerPosition(divider);
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 384;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#f4e6c8";
  ctx.fillRect(0, 0, 128, 384);
  ctx.strokeStyle = "#6b4428";
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 116, 372);
  ctx.fillStyle = "#3b2a1c";
  ctx.font = "bold 28px Georgia";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const label = divider.label.length > 16 ? divider.label.slice(0, 15) + "…" : divider.label;
  ctx.save();
  ctx.translate(64, 192);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(label, 0, 0, 340);
  ctx.restore();
  const tex = crispTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.12, 0.44),
    new THREE.MeshBasicMaterial({ map: tex }),
  );
  mesh.position.set(pos.x, pos.y, pos.z);
  mesh.rotation.y = pos.facing > 0 ? Math.PI / 2 : -Math.PI / 2;
  return mesh;
}

function makeTag(item) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#f7edd8";
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = "#3b2a1c";
  ctx.font = "bold 28px Georgia";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const label = tagText(item);
  ctx.fillText(label.length > 18 ? label.slice(0, 17) + "…" : label, 128, 34, 236);
  const tex = crispTexture(c);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(item.width * 0.96, 0.062),
    new THREE.MeshBasicMaterial({ map: tex }),
  );
  mesh.position.set(item.x + item.facing * 0.05, item.y - item.height / 2 - 0.045, item.z);
  mesh.rotation.y = item.facing > 0 ? Math.PI / 2 : -Math.PI / 2;
  return mesh;
}

function tagText(item) {
  if (state.arrange === "year") {
    return item.book.section || item.book.yearLabel || (item.book.yearRead ? String(item.book.yearRead) : "Year unknown");
  }
  return item.section || "";
}

function applySearch() {
  const q = state.query.trim().toLowerCase();
  const matches = [];
  state.placements.forEach((item) => {
    const hay = `${item.book.title} ${item.book.author} ${item.book.series} ${(item.book.tags || []).join(" ")} ${item.book.genre}`.toLowerCase();
    const hit = !q || hay.includes(q);
    if (q && hit) matches.push(item);
    covers.setDim(item.book.catalogId || item.book.id, hit ? 1 : 0.32);
  });

  const list = document.querySelector("#result-list");
  list.innerHTML = "";
  if (!q) {
    results.hidden = true;
    return;
  }
  results.hidden = false;
  document.querySelector("#results h2").textContent = `${matches.length} match${matches.length === 1 ? "" : "es"}`;
  for (const item of matches.slice(0, 40)) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = `${item.book.title} — ${item.book.author || "Unknown"}`;
    btn.addEventListener("click", () => {
      walkTo(item);
      openBook(item.book);
    });
    li.appendChild(btn);
    list.appendChild(li);
  }
}

function walkTo(item) {
  state.pos.x = item.standX;
  state.pos.z = item.standZ;
  state.yaw = item.yaw;
  state.pitch = 0;
}

function openBook(book) {
  const index = state.placements.findIndex((item) => item.book.id === book.id);
  const item = state.placements[index];
  if (!item || !inspector) return;
  if (document.pointerLockElement) document.exitPointerLock?.();
  restoreHeldBook();
  state.selected = book;
  heldIndex = index;
  if (coverGroups[index]) coverGroups[index].visible = false;
  results.hidden = true;
  inspector.open(item);
}

function restoreHeldBook() {
  if (heldIndex >= 0 && coverGroups[heldIndex]) coverGroups[heldIndex].visible = true;
  heldIndex = -1;
}

function bindUi() {
  document.querySelectorAll("[data-arrange]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.arrange = btn.dataset.arrange;
      document.querySelectorAll("[data-arrange]").forEach((b) => b.classList.toggle("active", b === btn));
      rebuildStore();
    });
  });
  searchInput.addEventListener("input", () => {
    state.query = searchInput.value;
    applySearch();
  });
  document.querySelector("#touch-open").addEventListener("click", () => {
    if (state.hover?.book) openBook(state.hover.book);
  });

  window.addEventListener("keydown", (e) => {
    if (e.target === searchInput) {
      if (e.key === "Escape") searchInput.blur();
      return;
    }
    if (e.key === "Escape") {
      if (inspector?.isOpen()) inspector.close();
      else results.hidden = !state.query;
      return;
    }
    if (inspector?.isOpen()) return;
    if (e.key === "/") {
      e.preventDefault();
      searchInput.focus();
    }
    if (e.key.toLowerCase() === "e" && state.hover?.book) openBook(state.hover.book);
    state.keys.add(e.key.toLowerCase());
  });
  window.addEventListener("keyup", (e) => state.keys.delete(e.key.toLowerCase()));

  canvas.addEventListener("click", (e) => {
    if (isTouch || inspector?.isOpen()) return;
    if (!state.locked) {
      canvas.requestPointerLock?.();
      return;
    }
    pickAt(window.innerWidth / 2, window.innerHeight / 2);
  });
  document.addEventListener("pointerlockchange", () => {
    state.locked = document.pointerLockElement === canvas;
  });
  document.addEventListener("mousemove", (e) => {
    if (!state.locked || inspector?.isOpen()) return;
    state.yaw -= e.movementX * 0.0022;
    state.pitch -= e.movementY * 0.0022;
    state.pitch = Math.max(-1.2, Math.min(1.2, state.pitch));
  });

  bindTouch();
  window.addEventListener("resize", onResize);
}

function bindTouch() {
  const stick = document.querySelector("#stick");
  const knob = document.querySelector("#stick-knob");
  let stickId = null;
  let lookId = null;
  let lookLast = null;
  let tapStart = null;

  stick.addEventListener("pointerdown", (e) => {
    stickId = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    moveStick(e);
  });
  stick.addEventListener("pointermove", (e) => {
    if (e.pointerId === stickId) moveStick(e);
  });
  const endStick = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    state.stick.x = 0;
    state.stick.y = 0;
    knob.style.transform = "translate(0, 0)";
  };
  stick.addEventListener("pointerup", endStick);
  stick.addEventListener("pointercancel", endStick);

  function moveStick(e) {
    const rect = stick.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const max = rect.width / 2 - 8;
    const len = Math.hypot(dx, dy) || 1;
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    state.stick.x = dx / max;
    state.stick.y = dy / max;
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (!isTouch) return;
    if (e.clientX < window.innerWidth * 0.42 && e.clientY > window.innerHeight * 0.55) return;
    lookId = e.pointerId;
    lookLast = { x: e.clientX, y: e.clientY };
    tapStart = { x: e.clientX, y: e.clientY, t: performance.now() };
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!isTouch || e.pointerId !== lookId || !lookLast) return;
    const dx = e.clientX - lookLast.x;
    const dy = e.clientY - lookLast.y;
    lookLast = { x: e.clientX, y: e.clientY };
    state.yaw -= dx * 0.005;
    state.pitch -= dy * 0.005;
    state.pitch = Math.max(-1.2, Math.min(1.2, state.pitch));
  });
  canvas.addEventListener("pointerup", (e) => {
    if (!isTouch || e.pointerId !== lookId) return;
    lookId = null;
    if (tapStart && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) < 12 && performance.now() - tapStart.t < 350) {
      pickAt(e.clientX, e.clientY);
    }
    tapStart = null;
  });
}

function pickAt(clientX, clientY) {
  const hit = raycastBook(clientX, clientY);
  if (hit?.question) {
    promptEl.hidden = false;
    promptEl.textContent = "A quiet block. Nothing for sale.";
    return;
  }
  if (hit?.book) openBook(hit.book);
}

function raycastBook(clientX, clientY) {
  if (!coverMeshes.length) return null;
  const ndc = new THREE.Vector2((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  const nearby = coverMeshes.filter((mesh, index) => coverGroups[index]?.visible);
  const hits = ray.intersectObjects(nearby, false);
  if (hits.length && hits[0].distance < 7.5) {
    const index = hits[0].object.userData.placementIndex;
    return state.placements[index] || null;
  }
  const q = ray.intersectObjects(room.children, false).find((h) => h.object.userData.question);
  if (q && q.distance < 4) return { question: true };
  return null;
}

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const inspecting = inspector?.isOpen();
  if (!inspecting) updateMove(dt);
  camera.position.copy(state.pos);
  camera.rotation.order = "YXZ";
  camera.rotation.y = state.yaw;
  camera.rotation.x = state.pitch;

  coverClock += dt;
  if (coverClock > 0.16) {
    coverClock = 0;
    covers.update(camera, state.placements);
    fitShelfCovers();
    cullShelfCopies();
  }

  if (inspecting) {
    promptEl.hidden = true;
  } else {
    const hover = raycastBook(window.innerWidth / 2, window.innerHeight / 2);
    state.hover = hover?.book ? hover : null;
    if (state.hover) {
      promptEl.hidden = false;
      promptEl.textContent = isTouch
        ? state.hover.book.title
        : `${state.hover.book.title} · click or E to open`;
    } else if (promptEl.textContent !== "A quiet block. Nothing for sale.") {
      promptEl.hidden = true;
    }
  }

  renderer.render(scene, camera);
}

function updateMove(dt) {
  let forward = 0;
  let strafe = 0;
  if (state.keys.has("w") || state.keys.has("arrowup")) forward += 1;
  if (state.keys.has("s") || state.keys.has("arrowdown")) forward -= 1;
  if (state.keys.has("d") || state.keys.has("arrowright")) strafe += 1;
  if (state.keys.has("a") || state.keys.has("arrowleft")) strafe -= 1;
  forward += -state.stick.y;
  strafe += state.stick.x;
  const speed = (state.keys.has("shift") ? 3.4 : 2.3) * dt;
  const sin = Math.sin(state.yaw);
  const cos = Math.cos(state.yaw);
  const dx = (strafe * cos - forward * sin) * speed;
  const dz = (-strafe * sin - forward * cos) * speed;
  tryMove(dx, dz);
}

function tryMove(dx, dz) {
  const nextX = state.pos.x + dx;
  const nextZ = state.pos.z + dz;
  if (!blocked(nextX, state.pos.z)) state.pos.x = nextX;
  if (!blocked(state.pos.x, nextZ)) state.pos.z = nextZ;
}

function blocked(x, z) {
  const b = state.layout?.bounds;
  if (!b) return false;
  const r = 0.28;
  if (x < b.minX + r || x > b.maxX - r || z < b.minZ + r || z > b.maxZ - r) return true;
  for (const box of state.layout.colliders) {
    if (x > box.minX - r && x < box.maxX + r && z > box.minZ - r && z < box.maxZ + r) return true;
  }
  return false;
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
}

function disposeGroup(group) {
  const children = [...group.children];
  for (const child of children) {
    group.remove(child);
    child.traverse?.((node) => {
      if (node.material) covers.unbind(node.material);
      node.geometry?.dispose?.();
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      for (const material of materials) {
        if (material && material !== pageEdgeMaterial && !material.map) material.dispose?.();
      }
    });
  }
}

function woodTexture(a, b) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 28; i++) {
    ctx.fillStyle = i % 2 ? b : a;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(0, i * 9, 256, 6);
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

void makeGeneratedTexture;
