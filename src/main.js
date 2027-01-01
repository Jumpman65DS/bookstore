import * as THREE from "three";
import { arrangeBooks, signPosition } from "./layout.js";
import { createCoverLibrary, makeGeneratedTexture } from "./covers.js";

const canvas = document.querySelector("#scene");
const loading = document.querySelector("#loading");
const promptEl = document.querySelector("#prompt");
const detail = document.querySelector("#detail");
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
  pos: new THREE.Vector3(1.7, 1.62, 1.25),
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
let coverClock = 0;

init().catch((err) => {
  loading.querySelector("p").textContent = "The shop could not open.";
  console.error(err);
});

async function init() {
  const res = await fetch(assetUrl("data/books.json"));
  if (!res.ok) throw new Error("books.json missing");
  const payload = await res.json();
  state.books = payload.books || [];
  document.querySelector("#book-count").textContent = `${state.books.length} books on the shelves`;
  if (isTouch) {
    touchRoot.hidden = false;
    document.querySelector("#hint").textContent = "Left stick to walk · drag to look · tap a cover to open it";
  }
  rebuildStore();
  bindUi();
  loading.hidden = true;
  renderer.setAnimationLoop(tick);
}

function assetUrl(path) {
  return new URL(path.replace(/^\.\//, ""), document.baseURI).href;
}

function rebuildStore() {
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
  floor.position.set(bounds.width / 2, 0, bounds.depth / 2);
  room.add(floor);

  const wallMat = new THREE.MeshStandardMaterial({ color: "#e7d7c1", roughness: 0.92 });
  const wallH = 3.2;
  addWall(bounds.width / 2, wallH / 2, 0, bounds.width + 1, wallH, wallMat);
  addWall(bounds.width / 2, wallH / 2, bounds.depth, bounds.width + 1, wallH, wallMat);
  addSideWall(0, wallH / 2, bounds.depth / 2, bounds.depth + 1, wallH, wallMat);
  addSideWall(bounds.width, wallH / 2, bounds.depth / 2, bounds.depth + 1, wallH, wallMat);

  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(bounds.width + 1, bounds.depth + 1),
    new THREE.MeshStandardMaterial({ color: "#f3eadc", roughness: 1 }),
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(bounds.width / 2, wallH, bounds.depth / 2);
  room.add(ceiling);

  const counter = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.95, 0.7),
    new THREE.MeshStandardMaterial({ color: "#5c3b24", roughness: 0.7 }),
  );
  counter.position.set(Math.min(bounds.width - 1.5, bounds.maxX - 1.2), 0.48, 1.05);
  room.add(counter);

  addQuestionBlock(0.85, 2.15, 1.7);
  addPipe(bounds.width - 0.7, 0, bounds.depth - 1.2);
  addNook(bounds.width - 1.6, bounds.depth - 1.4);

  scene.fog.far = Math.max(24, bounds.depth + 8);
  camera.far = Math.max(60, bounds.depth + 20);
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
    mesh.position.set(rack.x, rack.h / 2, rack.z);
    shelfGroup.add(mesh);
  }
  for (const shelf of layout.shelves) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.028, shelf.d), wood);
    board.position.set(shelf.x - shelf.facing * 0.05, shelf.y - 0.02, shelf.z);
    board.rotation.z = shelf.facing > 0 ? -0.18 : 0.18;
    shelfGroup.add(board);
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.035, shelf.d), wood);
    lip.position.set(shelf.x - shelf.facing * 0.01, shelf.y - 0.005, shelf.z);
    shelfGroup.add(lip);
  }
  for (const sign of baySigns(layout.signs)) {
    shelfGroup.add(makeSign(sign, signPosition(sign)));
  }
}

function baySigns(signs) {
  const byBay = new Map();
  for (const sign of signs) {
    if (!byBay.has(sign.bay)) byBay.set(sign.bay, []);
    byBay.get(sign.bay).push(sign.label);
  }
  return [...byBay.entries()].map(([bay, labels]) => ({
    bay: Number(bay),
    slot: 0,
    label: labels[0],
  }));
}

function makeSign(sign, pos) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#f4e6c8";
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = "#6b4428";
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 500, 116);
  ctx.fillStyle = "#3b2a1c";
  ctx.font = "bold 42px Georgia";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const label = sign.label.length > 22 ? sign.label.slice(0, 21) + "…" : sign.label;
  ctx.fillText(label, 256, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.78, 0.2),
    new THREE.MeshBasicMaterial({ map: tex }),
  );
  mesh.position.set(pos.x, pos.y, pos.z);
  mesh.rotation.y = pos.facing > 0 ? Math.PI / 2 : -Math.PI / 2;
  return mesh;
}

function buildCovers(placements) {
  placements.forEach((item, index) => {
    const material = new THREE.MeshBasicMaterial({ toneMapped: false });
    covers.bind(item.book, material);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(item.width, item.height), material);
    mesh.position.set(item.x, item.y, item.z);
    mesh.rotation.order = "YXZ";
    mesh.rotation.y = item.facing > 0 ? Math.PI / 2 : -Math.PI / 2;
    mesh.rotation.x = -0.16;
    mesh.userData.placementIndex = index;
    shelfGroup.add(mesh);
    coverMeshes.push(mesh);

    const back = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, item.height * 0.98, item.width * 0.98),
      new THREE.MeshStandardMaterial({ color: item.book.spineColor || "#6b4428", roughness: 0.8 }),
    );
    back.position.set(item.x - item.facing * 0.012, item.y - 0.01, item.z);
    back.rotation.x = -0.16;
    shelfGroup.add(back);
  });
}

function applySearch() {
  const q = state.query.trim().toLowerCase();
  const matches = [];
  state.placements.forEach((item) => {
    const hay = `${item.book.title} ${item.book.author} ${item.book.series} ${(item.book.tags || []).join(" ")} ${item.book.genre}`.toLowerCase();
    const hit = !q || hay.includes(q);
    if (q && hit) matches.push(item);
    covers.setDim(item.book.id, hit ? 1 : 0.32);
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
  state.selected = book;
  detail.hidden = false;
  document.querySelector("#detail-title").textContent = book.title;
  document.querySelector("#detail-author").textContent = book.author || "Author unknown";
  document.querySelector("#detail-series").textContent = book.series
    ? `${book.series}${book.seriesIndex != null ? ` #${book.seriesIndex}` : ""}`
    : "—";
  document.querySelector("#detail-year").textContent = book.yearsRead?.length
    ? book.yearsRead.join(", ")
    : book.yearRead || "—";
  document.querySelector("#detail-finished").textContent = book.dateFinished || "—";
  document.querySelector("#detail-rating").textContent = book.rating != null ? `${book.rating} / 5` : "—";
  const tags = [book.genre, ...(book.tags || [])].filter(Boolean);
  document.querySelector("#detail-genre").textContent = tags.length ? tags.join(", ") : "—";
  document.querySelector("#detail-pages").textContent = book.pageCount ? String(book.pageCount) : "—";
  document.querySelector("#detail-status").textContent = statusLabel(book.status);
  document.querySelector("#detail-notes").textContent = book.notes || "No notes in the log.";

  const img = document.querySelector("#detail-cover");
  const generated = document.querySelector("#detail-generated");
  if (book.cover) {
    generated.hidden = true;
    img.hidden = false;
    img.alt = `Cover of ${book.title}`;
    img.src = assetUrl(book.cover);
    img.onerror = () => {
      img.hidden = true;
      showGenerated(book);
    };
  } else {
    img.hidden = true;
    showGenerated(book);
  }
}

function showGenerated(book) {
  const generated = document.querySelector("#detail-generated");
  generated.hidden = false;
  generated.style.background = book.spineColor || "#6b4428";
  generated.textContent = `${book.title}\n${book.author || ""}`;
}

function statusLabel(status) {
  if (status === "reading") return "Currently reading";
  if (status === "dropped") return "Set aside";
  if (status === "owned") return "Owned";
  if (status === "to-read") return "To read";
  return "Read";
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
  document.querySelector("#detail-close").addEventListener("click", () => {
    detail.hidden = true;
    state.selected = null;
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
      detail.hidden = true;
      results.hidden = !state.query;
    }
    if (e.key === "/") {
      e.preventDefault();
      searchInput.focus();
    }
    if (e.key.toLowerCase() === "e" && state.hover?.book) openBook(state.hover.book);
    state.keys.add(e.key.toLowerCase());
  });
  window.addEventListener("keyup", (e) => state.keys.delete(e.key.toLowerCase()));

  canvas.addEventListener("click", (e) => {
    if (isTouch) return;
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
    if (!state.locked) return;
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
  const hits = ray.intersectObjects(coverMeshes, false);
  if (hits.length && hits[0].distance < 5.5) {
    const index = hits[0].object.userData.placementIndex;
    return state.placements[index] || null;
  }
  const q = ray.intersectObjects(room.children, false).find((h) => h.object.userData.question);
  if (q && q.distance < 4) return { question: true };
  return null;
}

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  updateMove(dt);
  camera.position.copy(state.pos);
  camera.rotation.order = "YXZ";
  camera.rotation.y = state.yaw;
  camera.rotation.x = state.pitch;

  coverClock += dt;
  if (coverClock > 0.12) {
    coverClock = 0;
    covers.update(camera, state.placements);
  }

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
      if (node.material && !node.material.map) node.material.dispose?.();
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
