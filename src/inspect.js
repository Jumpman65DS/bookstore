import * as THREE from "three";
import { makeGeneratedTexture } from "./covers.js";

const REST_YAW = 0.7;

export function createInspector({ storeCamera, onClosed }) {
  const root = document.querySelector("#inspect");
  const canvas = document.querySelector("#inspect-canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 20);
  camera.position.set(0, 0.02, 2.05);
  scene.add(new THREE.HemisphereLight("#fff6e8", "#5c4634", 1.05));
  const key = new THREE.DirectionalLight("#ffe7c2", 0.95);
  key.position.set(-1.4, 1.6, 2.4);
  scene.add(key);
  const fill = new THREE.DirectionalLight("#d7e4ff", 0.28);
  fill.position.set(1.6, 0.2, 1.4);
  scene.add(fill);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  const state = {
    open: false,
    closing: false,
    book: null,
    mesh: null,
    coverMaterial: null,
    spineMaterial: null,
    backMaterial: null,
    textures: [],
    yaw: REST_YAW,
    pitch: 0.02,
    drag: null,
    press: null,
    anim: null,
    rest: new THREE.Vector3(-0.42, -0.04, 0),
    restScale: 1,
    from: new THREE.Vector3(),
    loadToken: 0,
  };

  function stacked() {
    return window.innerWidth < 820 || window.innerHeight > window.innerWidth;
  }

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    if (stacked()) {
      camera.position.z = 2.35;
      state.rest.set(0, 0.28, 0);
      state.restScale = width < 520 ? 0.68 : 0.8;
    } else {
      camera.position.z = 2.05;
      state.rest.set(width < 1100 ? -0.42 : -0.46, -0.02, 0);
      state.restScale = width < 1100 ? 0.9 : 1.02;
    }
  }

  function open(item) {
    if (state.open) finishClose();
    state.book = item.book;
    state.open = true;
    state.closing = false;
    state.yaw = REST_YAW;
    state.pitch = 0.02;
    state.drag = null;
    state.press = null;
    root.hidden = false;
    root.classList.remove("is-closing");
    fillPanel(item.book);
    resize();
    disposeBook();
    state.mesh = makeBook(item.book);
    scene.add(state.mesh);
    state.from.copy(shelfPoint(item));
    state.mesh.position.copy(state.from);
    state.mesh.scale.setScalar(0.22);
    state.mesh.rotation.set(0.08, -0.12, 0);
    state.anim = { start: performance.now(), duration: 520, closing: false };
    renderer.setAnimationLoop(tick);
  }

  function close() {
    if (!state.open || state.closing || !state.mesh) return;
    state.closing = true;
    root.classList.add("is-closing");
    state.anim = {
      start: performance.now(),
      duration: 400,
      closing: true,
      fromPos: state.mesh.position.clone(),
      fromScale: state.mesh.scale.x,
      fromYaw: state.yaw,
      fromPitch: state.pitch,
    };
  }

  function isOpen() {
    return state.open;
  }

  function shelfPoint(item) {
    storeCamera.updateMatrixWorld();
    const projected = new THREE.Vector3(item.x, item.y, item.z).project(storeCamera);
    if (!Number.isFinite(projected.x) || projected.z > 1) {
      return state.rest.clone().add(new THREE.Vector3(0, -0.35, 0));
    }
    const point = new THREE.Vector3(
      THREE.MathUtils.clamp(projected.x, -1.2, 1.2),
      THREE.MathUtils.clamp(projected.y, -1.2, 1.2),
      0.42,
    ).unproject(camera);
    return point;
  }

  function tick() {
    if (!state.mesh) return;
    const now = performance.now();
    if (state.anim) {
      const t = Math.min(1, (now - state.anim.start) / state.anim.duration);
      const eased = 1 - (1 - t) ** 3;
      if (state.anim.closing) {
        state.mesh.position.lerpVectors(state.anim.fromPos, state.from, eased);
        state.mesh.scale.setScalar(THREE.MathUtils.lerp(state.anim.fromScale, 0.22, eased));
        state.yaw = THREE.MathUtils.lerp(state.anim.fromYaw, REST_YAW, eased);
        state.pitch = THREE.MathUtils.lerp(state.anim.fromPitch, 0.02, eased);
      } else {
        state.mesh.position.lerpVectors(state.from, state.rest, eased);
        state.mesh.scale.setScalar(THREE.MathUtils.lerp(0.22, state.restScale, eased));
        state.yaw = THREE.MathUtils.lerp(-0.12, REST_YAW, eased);
        state.pitch = THREE.MathUtils.lerp(0.08, 0.02, eased);
      }
      if (t >= 1) {
        const finishedClose = state.anim.closing;
        state.anim = null;
        if (finishedClose) finishClose();
      }
    } else if (!state.closing) {
      state.mesh.position.copy(state.rest);
      state.mesh.scale.setScalar(state.restScale);
    }
    if (state.mesh) {
      state.mesh.rotation.order = "YXZ";
      state.mesh.rotation.y = state.yaw;
      state.mesh.rotation.x = state.pitch;
    }
    renderer.render(scene, camera);
  }

  function finishClose() {
    const wasOpen = state.open;
    state.open = false;
    state.closing = false;
    state.anim = null;
    state.book = null;
    root.hidden = true;
    root.classList.remove("is-closing");
    disposeBook();
    renderer.setAnimationLoop(null);
    renderer.clear();
    if (wasOpen) onClosed?.();
  }

  function disposeBook() {
    state.loadToken += 1;
    if (state.mesh) {
      scene.remove(state.mesh);
      state.mesh.traverse((node) => {
        node.geometry?.dispose?.();
        if (node.material) {
          const materials = Array.isArray(node.material) ? node.material : [node.material];
          materials.forEach((material) => material.dispose?.());
        }
      });
      state.mesh = null;
    }
    state.coverMaterial = null;
    state.spineMaterial = null;
    state.backMaterial = null;
    state.textures.forEach((texture) => texture.dispose());
    state.textures = [];
  }

  function makeBook(book) {
    const group = new THREE.Group();
    const width = 0.5;
    const height = 0.76;
    const depth = 0.13;
    const palette = {
      spine: book.spineColor || "#6b4428",
      back: book.spineColor || "#6b4428",
      ink: "#fff6e4",
    };
    const pages = pageTexture();
    const spine = spineTexture(book, palette);
    const back = backTexture(book, palette);
    const cover = makeGeneratedTexture(book, 512, 768);
    state.textures.push(pages, spine, back, cover);

    const coverMaterial = new THREE.MeshBasicMaterial({ map: cover, toneMapped: false });
    const spineMaterial = new THREE.MeshStandardMaterial({ map: spine, roughness: 0.62 });
    const backMaterial = new THREE.MeshStandardMaterial({ map: back, roughness: 0.68 });
    state.coverMaterial = coverMaterial;
    state.spineMaterial = spineMaterial;
    state.backMaterial = backMaterial;
    const materials = [
      new THREE.MeshStandardMaterial({ map: pages, roughness: 0.88 }),
      spineMaterial,
      new THREE.MeshStandardMaterial({ map: pages, roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ map: pages, roughness: 0.9 }),
      coverMaterial,
      backMaterial,
    ];
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), materials);
    group.add(mesh);
    loadCover(book, coverMaterial, palette);
    return group;
  }

  function loadCover(book, material, palette) {
    if (!book.cover) return;
    const token = state.loadToken;
    const image = new Image();
    image.onload = () => {
      if (token !== state.loadToken || state.coverMaterial !== material) return;
      const sampled = sampleCoverColors(image);
      palette.spine = sampled.spine;
      palette.back = sampled.back;
      palette.ink = sampled.ink;
      const texture = letterboxCover(image, 0.5 / 0.76, sampled.spine);
      state.textures.push(texture);
      material.map = texture;
      material.needsUpdate = true;
      if (state.spineMaterial) {
        const spine = spineTexture(book, palette);
        state.textures.push(spine);
        state.spineMaterial.map = spine;
        state.spineMaterial.needsUpdate = true;
      }
      if (state.backMaterial) {
        const back = backTexture(book, palette);
        state.textures.push(back);
        state.backMaterial.map = back;
        state.backMaterial.needsUpdate = true;
      }
    };
    image.src = new URL(book.cover.replace(/^\.\//, ""), document.baseURI).href;
  }

  function letterboxCover(image, faceAspect, fill) {
    const height = 768;
    const width = Math.max(1, Math.round(height * faceAspect));
    const canvasEl = document.createElement("canvas");
    canvasEl.width = width;
    canvasEl.height = height;
    const ctx = canvasEl.getContext("2d");
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, width, height);
    const scale = Math.min(width / image.width, height / image.height);
    const drawW = image.width * scale;
    const drawH = image.height * scale;
    ctx.drawImage(image, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
    return canvasTexture(canvasEl);
  }

  function sampleCoverColors(image) {
    const canvasEl = document.createElement("canvas");
    canvasEl.width = 36;
    canvasEl.height = 54;
    const ctx = canvasEl.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, 36, 54);
    const pixels = ctx.getImageData(0, 0, 36, 54).data;
    const edge = averageRegion(pixels, 36, 54, 0, 0, 4, 54);
    const overall = averageRegion(pixels, 36, 54, 0, 0, 36, 54);
    const spine = rgbHex(mix(edge, overall, 0.35));
    const back = rgbHex(mix(edge, overall, 0.55));
    return { spine, back, ink: contrastInk(spine) };
  }

  function spineTexture(book, palette) {
    const canvasEl = document.createElement("canvas");
    canvasEl.width = 160;
    canvasEl.height = 640;
    const ctx = canvasEl.getContext("2d");
    ctx.fillStyle = palette.spine;
    ctx.fillRect(0, 0, 160, 640);
    ctx.fillStyle = palette.ink;
    ctx.globalAlpha = 0.18;
    ctx.fillRect(10, 18, 140, 604);
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(80, 320);
    // Canvas +90° sends the reading direction downward, so the title reads top to bottom.
    ctx.rotate(Math.PI / 2);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = palette.ink;
    ctx.font = "bold 46px Georgia";
    ctx.fillText(book.title || "Untitled", 0, -16, 540);
    ctx.font = "32px Georgia";
    ctx.globalAlpha = 0.92;
    ctx.fillText(book.author || "", 0, 24, 540);
    ctx.restore();
    return canvasTexture(canvasEl);
  }

  function backTexture(book, palette) {
    const canvasEl = document.createElement("canvas");
    canvasEl.width = 320;
    canvasEl.height = 480;
    const ctx = canvasEl.getContext("2d");
    ctx.fillStyle = palette.back;
    ctx.fillRect(0, 0, 320, 480);
    ctx.strokeStyle = palette.ink;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 18, 284, 444);
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 28px Georgia";
    wrapCenter(ctx, book.title || "Untitled", 160, 210, 250, 34);
    ctx.font = "22px Georgia";
    ctx.globalAlpha = 0.9;
    ctx.fillText(book.author || "", 160, 300, 250);
    ctx.globalAlpha = 1;
    return canvasTexture(canvasEl);
  }

  function pageTexture() {
    const canvasEl = document.createElement("canvas");
    canvasEl.width = 64;
    canvasEl.height = 256;
    const ctx = canvasEl.getContext("2d");
    ctx.fillStyle = "#f3ead7";
    ctx.fillRect(0, 0, 64, 256);
    for (let y = 4; y < 256; y += 5) {
      ctx.fillStyle = y % 10 === 0 ? "rgba(150, 124, 88, 0.28)" : "rgba(186, 164, 128, 0.22)";
      ctx.fillRect(0, y, 64, 1);
    }
    return canvasTexture(canvasEl);
  }

  function averageRegion(pixels, width, height, x0, y0, w, h) {
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;
    const x1 = Math.min(width, x0 + w);
    const y1 = Math.min(height, y0 + h);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * width + x) * 4;
        r += pixels[i];
        g += pixels[i + 1];
        b += pixels[i + 2];
        count++;
      }
    }
    if (!count) return { r: 107, g: 68, b: 40 };
    return { r: r / count, g: g / count, b: b / count };
  }

  function mix(a, b, amount) {
    return {
      r: a.r * (1 - amount) + b.r * amount,
      g: a.g * (1 - amount) + b.g * amount,
      b: a.b * (1 - amount) + b.b * amount,
    };
  }

  function rgbHex(color) {
    const hex = (value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0");
    return `#${hex(color.r)}${hex(color.g)}${hex(color.b)}`;
  }

  function contrastInk(hex) {
    const value = hex.replace("#", "");
    const r = parseInt(value.slice(0, 2), 16);
    const g = parseInt(value.slice(2, 4), 16);
    const b = parseInt(value.slice(4, 6), 16);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    return lum > 0.62 ? "#2a1c12" : "#fff6e4";
  }

  function canvasTexture(canvasEl) {
    const texture = new THREE.CanvasTexture(canvasEl);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }

  function wrapCenter(ctx, text, x, y, maxWidth, lineHeight) {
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
    const shown = lines.slice(0, 4);
    const start = y - ((shown.length - 1) * lineHeight) / 2;
    shown.forEach((part, i) => ctx.fillText(part, x, start + i * lineHeight, maxWidth));
  }

  function fillPanel(book) {
    document.querySelector("#detail-title").textContent = book.title;
    document.querySelector("#detail-author").textContent = book.author || "Author unknown";
    document.querySelector("#detail-series").textContent = book.series
      ? `${book.series}${book.seriesIndex != null ? ` #${book.seriesIndex}` : ""}`
      : "—";
    document.querySelector("#detail-year").textContent = dateRead(book);
    document.querySelector("#detail-rating").textContent = book.rating != null ? `${book.rating} / 5` : "—";
    const tags = [book.genre, ...(book.tags || [])].filter(Boolean);
    document.querySelector("#detail-genre").textContent = tags.length ? [...new Set(tags)].join(", ") : "—";
    document.querySelector("#detail-pages").textContent = book.pageCount ? String(book.pageCount) : "—";
    document.querySelector("#detail-notes").textContent = book.notes || "No notes in the log.";
  }

  function dateRead(book) {
    if (book.yearLabel) return book.yearLabel;
    if (book.dateFinished) return formatDate(book.dateFinished);
    if (book.yearsRead?.length) return book.yearsRead.join(", ");
    if (book.yearRead) return String(book.yearRead);
    if (book.status === "reading") return "Currently reading";
    if (book.status === "dropped") return "Set aside";
    return "—";
  }

  function formatDate(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return value;
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    return date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  }

  function hitBook(clientX, clientY) {
    if (!state.mesh) return false;
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    return raycaster.intersectObject(state.mesh, true).length > 0;
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (!state.open || state.closing) return;
    const onBook = !state.anim && hitBook(event.clientX, event.clientY);
    state.press = { id: event.pointerId, x: event.clientX, y: event.clientY, onBook, moved: false };
    if (onBook) {
      state.drag = state.press;
      canvas.setPointerCapture(event.pointerId);
    }
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!state.press || event.pointerId !== state.press.id) return;
    const dx = event.clientX - state.press.x;
    const dy = event.clientY - state.press.y;
    if (Math.hypot(dx, dy) > 8) state.press.moved = true;
    if (!state.drag || event.pointerId !== state.drag.id) return;
    state.yaw += (event.clientX - state.drag.x) * 0.008;
    state.pitch += (event.clientY - state.drag.y) * 0.004;
    state.yaw = Math.max(-1.35, Math.min(0.95, state.yaw));
    state.pitch = Math.max(-0.42, Math.min(0.42, state.pitch));
    state.drag.x = event.clientX;
    state.drag.y = event.clientY;
  });
  const endPress = (event) => {
    if (!state.press || event.pointerId !== state.press.id) return;
    const shouldClose = !state.press.onBook && !state.press.moved && !state.anim;
    state.drag = null;
    state.press = null;
    if (shouldClose) close();
  };
  canvas.addEventListener("pointerup", endPress);
  canvas.addEventListener("pointercancel", endPress);

  document.querySelector("#detail-close").addEventListener("click", (event) => {
    event.stopPropagation();
    close();
  });
  window.addEventListener("resize", () => {
    if (state.open) resize();
  });

  resize();
  return { open, close, isOpen };
}
