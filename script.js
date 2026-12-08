(() => {
  const N = PAINTINGS.length;
  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, "0");
  const wrap = (i) => (i + N) % N;
  const thumb = (p) => p.thumb || p.file;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = matchMedia("(pointer: coarse)").matches;

  let centre = 0; // the painting in the middle of the room

  /* ---------- Lightbox ---------- */

  const lightbox = $("lightbox");
  const stage = $("lb-stage");
  const lbImg = $("lb-img");
  let current = -1;
  let lastFocused = null;

  function open(i) {
    if (!lightbox.open) {
      lastFocused = document.activeElement;
      lightbox.showModal();
    }
    show(i);
  }

  function show(i) {
    current = wrap(i);
    const p = PAINTINGS[current];
    resetZoom(false);
    // Fade the old painting out, the new one in once it has loaded
    lbImg.classList.add("is-swapping");
    lbImg.onload = () => lbImg.classList.remove("is-swapping");
    lbImg.src = p.file;
    lbImg.alt = p.title;
    if (lbImg.complete) lbImg.classList.remove("is-swapping");
    $("lb-title").textContent = p.title;
    $("lb-desc").textContent = p.description || "";
    $("lb-count").textContent = `${pad(current + 1)} / ${pad(N)}`;

    // Details table: whatever paintings.js gives, plus the number and shape
    const r = p.w && p.h ? p.w / p.h : 0;
    const rows = [
      ["No.", `${pad(current + 1)} / ${pad(N)}`],
      ["Medium", p.medium],
      ["Size", p.size],
      ["Year", p.year],
      ["Format", r ? (r > 1.05 ? "Landscape" : r < 0.95 ? "Portrait" : "Square") : ""],
    ].filter(([, v]) => v);
    $("lb-meta").replaceChildren(...rows.flatMap(([k, v]) => {
      const dt = document.createElement("dt"), dd = document.createElement("dd");
      dt.textContent = `[${k}]`;
      dd.textContent = v;
      return [dt, dd];
    }));
    history.replaceState(null, "", `#${current + 1}`);
    [current - 1, current + 1].forEach((n) => (new Image().src = PAINTINGS[wrap(n)].file));
  }

  lightbox.addEventListener("close", () => {
    resetZoom(false);
    history.replaceState(null, "", location.pathname + location.search);
    if (lastFocused && lastFocused.isConnected) lastFocused.focus();
  });

  $("lb-close").addEventListener("click", () => lightbox.close());
  // Clicking the blurred room around the panel closes it
  lightbox.addEventListener("click", (e) => { if (e.target === lightbox) lightbox.close(); });
  $("lb-prev").addEventListener("click", () => show(current - 1));
  $("lb-next").addEventListener("click", () => show(current + 1));

  lightbox.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") show(current + 1);
    else if (e.key === "ArrowLeft") show(current - 1);
    else if (e.key === "+" || e.key === "=") zoomAtCenter(scale * 1.5);
    else if (e.key === "-") zoomAtCenter(scale / 1.5);
  });

  /* Zoom & pan */

  const MAX_SCALE = 5;
  let scale = 1, tx = 0, ty = 0;

  function apply() {
    lbImg.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    const zoomed = scale > 1.01;
    stage.classList.toggle("is-zoomed", zoomed);
    lightbox.classList.toggle("is-zoomed", zoomed);
  }

  function resetZoom(animate = true) {
    if (!animate) lbImg.style.transition = "none";
    scale = 1; tx = 0; ty = 0;
    apply();
    if (!animate) requestAnimationFrame(() => (lbImg.style.transition = ""));
  }

  // Keep the zoomed image covering its box so it can't be dragged away
  function clamp() {
    const w = lbImg.offsetWidth, h = lbImg.offsetHeight;
    tx = Math.min(0, Math.max(w - w * scale, tx));
    ty = Math.min(0, Math.max(h - h * scale, ty));
  }

  // Zoom so the image point under (clientX, clientY) stays put
  function zoomAt(newScale, clientX, clientY) {
    newScale = Math.min(MAX_SCALE, Math.max(1, newScale));
    const r = lbImg.getBoundingClientRect();
    const lx = clientX - (r.left - tx);
    const ly = clientY - (r.top - ty);
    tx = lx - ((lx - tx) / scale) * newScale;
    ty = ly - ((ly - ty) / scale) * newScale;
    scale = newScale;
    if (scale === 1) { tx = 0; ty = 0; }
    clamp();
    apply();
  }

  function zoomAtCenter(newScale) {
    const r = lbImg.getBoundingClientRect();
    zoomAt(newScale, r.left + r.width / 2, r.top + r.height / 2);
  }

  stage.addEventListener("wheel", (e) => {
    e.preventDefault();
    zoomAt(scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY);
  }, { passive: false });

  // Tap to zoom, drag to pan, swipe to change, pinch to zoom
  const pointers = new Map();
  let startPt = null, pinchStart = null;

  stage.addEventListener("pointerdown", (e) => {
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      startPt = { x: e.clientX, y: e.clientY, tx, ty, target: e.target };
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinchStart = { dist: Math.hypot(a.x - b.x, a.y - b.y), scale };
      startPt = null;
    }
  });

  stage.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 2 && pinchStart) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      stage.classList.add("is-dragging");
      zoomAt(pinchStart.scale * (dist / pinchStart.dist), (a.x + b.x) / 2, (a.y + b.y) / 2);
    } else if (startPt && scale > 1.01) {
      stage.classList.add("is-dragging");
      tx = startPt.tx + (e.clientX - startPt.x);
      ty = startPt.ty + (e.clientY - startPt.y);
      clamp();
      apply();
    }
  });

  function endPointer(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    stage.classList.remove("is-dragging");
    if (pointers.size < 2) pinchStart = null;
    if (!startPt || pointers.size > 0) return;

    const dx = e.clientX - startPt.x;
    const dy = e.clientY - startPt.y;

    if (Math.hypot(dx, dy) < 6) {
      if (scale > 1.01) resetZoom();
      else if (startPt.target === lbImg) zoomAt(2.5, e.clientX, e.clientY);
    } else if (scale <= 1.01 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      show(current + (dx < 0 ? 1 : -1));
    }
    startPt = null;
  }

  stage.addEventListener("pointerup", endPointer);
  stage.addEventListener("pointercancel", endPointer);


  /* ---------- Open from a link like .../#3 ---------- */

  const fromHash = parseInt(location.hash.slice(1), 10);
  if (fromHash >= 1 && fromHash <= N) setTimeout(() => open(fromHash - 1), 0);

  /* ---------- HUD ---------- */

  $("year").textContent = new Date().getFullYear();
  $("index-count").textContent = `(${pad(N)})`;
  const clock = () => ($("clock").textContent = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }));
  clock();
  setInterval(clock, 10000);

  const list = $("works-list");
  const listBtns = PAINTINGS.map((p, i) => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.type = "button";
    b.className = "work-btn";
    b.textContent = p.title;
    b.addEventListener("click", () => select(i));
    b.addEventListener("pointerenter", () => (hoverFromList = i));
    b.addEventListener("pointerleave", () => (hoverFromList = -1));
    li.appendChild(b);
    list.appendChild(li);
    return b;
  });

  function updateHud() {
    $("now-title").textContent = PAINTINGS[centre].title;
    $("now-num").textContent = `${pad(centre + 1)} / ${pad(N)}`;
    listBtns.forEach((b, i) => {
      b.classList.toggle("is-current", i === centre);
      b.setAttribute("aria-current", i === centre ? "true" : "false");
    });
  }

  $("now-open").addEventListener("click", () => open(centre));

  /* ---------- Index overlay ---------- */

  const index = $("index");
  const grid = $("index-grid");
  PAINTINGS.forEach((p, i) => {
    const li = document.createElement("li");
    li.innerHTML = `
      <button class="index-item" type="button">
        <span class="index-frame"><img loading="lazy" alt=""></span>
        <span class="index-meta"><span class="dim">${pad(i + 1)}</span><span class="t"></span></span>
      </button>`;
    li.querySelector("img").src = thumb(p);
    li.querySelector(".t").textContent = p.title;
    li.querySelector("button").setAttribute("aria-label", `Open ${p.title}`);
    li.querySelector("button").addEventListener("click", () => open(i));
    grid.appendChild(li);
  });

  function showIndex(on) {
    index.hidden = !on;
    $("nav-index").classList.toggle("is-active", on);
    $("nav-works").classList.toggle("is-active", !on);
    if (on) $("index-close").focus();
  }
  $("nav-index").addEventListener("click", () => showIndex(true));
  $("nav-works").addEventListener("click", () => showIndex(false));
  $("index-close").addEventListener("click", () => showIndex(false));
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !index.hidden && !lightbox.open) showIndex(false); });

  /* ---------- Loader ---------- */

  const loader = $("loader");
  let loaded = 0, shown = 0, revealed = false;
  function reveal() {
    if (revealed) return;
    revealed = true;
    loader.classList.add("is-done");
    document.body.classList.remove("is-loading");
    setTimeout(() => loader.remove(), 1300);
  }
  (function tick() {
    const target = (loaded / N) * 100;
    shown += (target - shown) * 0.15;
    if (target - shown < 0.5) shown = target;
    const el = $("loader-count");
    if (el) el.textContent = String(Math.round(shown)).padStart(3, "0");
    if (shown >= 100) setTimeout(reveal, reducedMotion ? 0 : 250);
    else if (!revealed) requestAnimationFrame(tick);
  })();
  setTimeout(reveal, 8000); // never keep people waiting on a slow image

  /* ---------- 3D room ---------- */

  const canvas = $("scene");
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  } catch {
    renderer = null;
  }

  if (!renderer || typeof THREE === "undefined") {
    // No 3D available: the index becomes the page
    canvas.remove();
    loaded = N;
    showIndex(true);
    $("index-close").hidden = true;
    updateHud();
    return;
  }

  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.setClearColor(0xffffff, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xffffff, 7, 17);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 60);
  camera.position.z = 2.2;

  // The room: a tall cylinder of faint grid lines around the viewer
  (function buildRoom() {
    const R = 10, top = 6, bottom = -6, pts = [];
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * Math.PI * 2;
      pts.push(Math.sin(a) * R, bottom, Math.cos(a) * R, Math.sin(a) * R, top, Math.cos(a) * R);
    }
    for (let y = bottom; y <= top; y += 2.4) {
      for (let k = 0; k < 96; k++) {
        const a1 = (k / 96) * Math.PI * 2, a2 = ((k + 1) / 96) * Math.PI * 2;
        pts.push(Math.sin(a1) * R, y, Math.cos(a1) * R, Math.sin(a2) * R, y, Math.cos(a2) * R);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xdedede, fog: true })));
  })();

  // A painting card, bent slightly like a sheet of paper curving toward you
  function cardGeometry(aspect) {
    const w = aspect, h = 1, bend = 2.4;
    const g = new THREE.PlaneGeometry(w, h, 32, 1);
    const pos = g.attributes.position;
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v), a = x / bend;
      pos.setX(v, Math.sin(a) * bend);
      pos.setZ(v, bend * (1 - Math.cos(a)));
    }
    g.computeVertexNormals();
    return g;
  }

  const loaderTex = new THREE.TextureLoader();
  const cards = PAINTINGS.map((p, i) => {
    const aspect = p.w && p.h ? p.w / p.h : 0.8;
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0 });
    const mesh = new THREE.Mesh(cardGeometry(aspect), mat);
    mesh.userData = { i, aspect, scale: 1, hover: 0, seed: Math.random() * 100 };
    loaderTex.load(thumb(p), (tex) => {
      tex.encoding = THREE.sRGBEncoding;
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      mat.map = tex;
      mat.needsUpdate = true;
      loaded++;
    }, undefined, () => loaded++);
    scene.add(mesh);
    return mesh;
  });

  // Swap in the full-size image for whichever painting is in the centre
  const fullTex = {};
  function loadFull(i) {
    if (fullTex[i]) return;
    fullTex[i] = true;
    loaderTex.load(PAINTINGS[i].file, (tex) => {
      tex.encoding = THREE.sRGBEncoding;
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      cards[i].material.map = tex;
      cards[i].material.needsUpdate = true;
    });
  }

  /* ---------- Layout targets ---------- */

  let spin = 0, spinVel = 0, zeroG = false, time = 0;
  const CZ = -3.1, CAM_Z = 2.2;     // centre painting depth, camera position
  let ringRX = 4.4, ringRZ = 2.3;   // orbit ellipse around the centre painting (narrower on phones)
  const tmp = new THREE.Object3D();
  const others = () => cards.filter((c) => c.userData.i !== centre);

  // Fixed random homes for zero gravity
  const floatHome = cards.map(() => ({
    pos: new THREE.Vector3((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 5.5, -1 - Math.random() * 7),
    rot: new THREE.Euler((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 1.2),
    spinRate: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.5),
  }));

  function target(card) {
    const d = card.userData;
    const t = time;
    if (d.i === centre) {
      tmp.position.set(0, Math.sin(t * 0.7) * 0.06, CZ);
      tmp.rotation.set(Math.sin(t * 0.5) * 0.03, Math.sin(t * 0.4) * 0.06, 0);
      return 2.5;
    }
    if (zeroG) {
      const h = floatHome[d.i];
      tmp.position.copy(h.pos);
      tmp.position.x += Math.sin(t * 0.21 + d.seed) * 0.6;
      tmp.position.y += Math.sin(t * 0.17 + d.seed * 2) * 0.5;
      tmp.rotation.set(h.rot.x + t * h.spinRate.x, h.rot.y + t * h.spinRate.y, h.rot.z + t * h.spinRate.z);
      return 1.15;
    }
    // The others orbit the centre painting on a tilted ellipse, always turned toward you
    const k = others().indexOf(card);
    const a = (k / (N - 1)) * Math.PI * 2 + spin + Math.PI / (N - 1);
    const y = (k % 2 ? 1.1 : -0.9) + Math.cos(a) * 0.35 + Math.sin(t * 0.6 + d.seed) * 0.08;
    tmp.position.set(Math.sin(a) * ringRX, y, CZ - Math.cos(a) * ringRZ);
    tmp.lookAt(0, y * 0.4, CAM_Z);
    tmp.rotateY(Math.sin(a) * 0.35);
    tmp.rotateZ(Math.sin(t * 0.3 + d.seed) * 0.06);
    return 1.35;
  }

  /* ---------- Input ---------- */

  const ray = new THREE.Raycaster();
  const ptr = new THREE.Vector2(-9, -9);
  let mx = 0, my = 0, hovered = -1, hoverFromList = -1;
  let drag = null;
  const label = $("cursor-label");
  const labelBody = label.querySelector(".cl-body");
  let cx = -999, cy = -999, lx = -999, ly = -999, shownInfo = -2;

  // Fill the hover card for painting i (or hide it with -1)
  function setInfo(i) {
    if (i === shownInfo) return;
    shownInfo = i;
    label.classList.toggle("is-on", i >= 0);
    if (i < 0) return;
    const p = PAINTINGS[i];
    $("cl-img").src = thumb(p);
    $("cl-num").textContent = `${pad(i + 1)} / ${pad(N)}`;
    $("cl-title").textContent = p.title;
    $("cl-action").textContent = i === centre ? "Click to view full size" : "Click to bring forward";
    labelBody.classList.remove("is-swap");
    labelBody.offsetWidth; // restart the slide-in
    labelBody.classList.add("is-swap");
  }

  canvas.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX, y: e.clientY, lastX: e.clientX, moved: 0 };
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener("pointermove", (e) => {
    mx = (e.clientX / innerWidth) * 2 - 1;
    my = (e.clientY / innerHeight) * 2 - 1;
    ptr.set(mx, -my);
    cx = e.clientX; cy = e.clientY;
    if (drag) {
      const dx = e.clientX - drag.lastX;
      drag.lastX = e.clientX;
      drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.x, e.clientY - drag.y));
      if (drag.moved > 5) {
        canvas.classList.add("is-dragging");
        spinVel = dx * 0.006;
        spin += spinVel;
      }
    }
  });

  const endDrag = (e) => {
    if (!drag) return;
    const wasClick = drag.moved <= 5;
    drag = null;
    canvas.classList.remove("is-dragging");
    if (wasClick) {
      ptr.set((e.clientX / innerWidth) * 2 - 1, -((e.clientY / innerHeight) * 2 - 1));
      const hit = pick();
      if (hit >= 0) hit === centre ? open(centre) : select(hit);
    }
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", () => { drag = null; canvas.classList.remove("is-dragging"); });
  canvas.addEventListener("pointerleave", () => { if (!drag) ptr.set(-9, -9); });

  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    spinVel += e.deltaY * 0.00025;
  }, { passive: false });

  addEventListener("keydown", (e) => {
    if (lightbox.open || !index.hidden) return;
    if (e.key === "ArrowRight") select(centre + 1);
    else if (e.key === "ArrowLeft") select(centre - 1);
  });

  $("zero-g").addEventListener("change", (e) => {
    zeroG = e.target.checked;
    $("hint-text").textContent = zeroG ? "Floating freely" : "Drag to explore";
  });

  function pick() {
    ray.setFromCamera(ptr, camera);
    const hits = ray.intersectObjects(cards);
    return hits.length ? hits[0].object.userData.i : -1;
  }

  function select(i) {
    centre = wrap(i);
    loadFull(centre);
    updateHud();
    shownInfo = -2; // refresh the hover card's hint
  }

  /* ---------- Render loop ---------- */

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Narrow screens pull the camera back a little so the ring still fits
    camera.fov = w < h ? 74 : 60;
    ringRX = w < h ? 2.5 : 4.4;
    ringRZ = w < h ? 1.7 : 2.3;
    camera.updateProjectionMatrix();
  }
  addEventListener("resize", resize);
  resize();

  let last = performance.now();
  const ease = (dt, rate) => 1 - Math.exp(-dt * rate);

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!reducedMotion) time += dt;

    // Spin: drag/wheel momentum, plus a slow drift when idle
    if (!drag) {
      spin += spinVel;
      spinVel *= Math.pow(0.04, dt);
      if (!reducedMotion && hovered < 0 && Math.abs(spinVel) < 0.0005) spin += dt * 0.06;
    }

    // Camera leans gently toward the pointer
    camera.rotation.y += (-mx * 0.09 - camera.rotation.y) * ease(dt, 3);
    camera.rotation.x += (-my * 0.06 - camera.rotation.x) * ease(dt, 3);

    hovered = drag && drag.moved > 5 ? -1 : coarse ? -1 : pick();
    const highlight = hoverFromList >= 0 ? hoverFromList : hovered;
    canvas.classList.toggle("is-hovering", hovered >= 0);
    setInfo(hovered);
    // The card eases after the cursor and flips side near the edges
    if (lx < -900) { lx = cx; ly = cy; }
    lx += (cx - lx) * ease(dt, 14);
    ly += (cy - ly) * ease(dt, 14);
    label.style.setProperty("--x", `${lx}px`);
    label.style.setProperty("--y", `${ly}px`);
    const fx = cx > innerWidth - 320 ? 1 : 0, fy = cy > innerHeight - 120 ? 1 : 0;
    label.style.setProperty("--fx", fx);
    label.style.setProperty("--fy", fy);
    label.style.setProperty("--ox", fx ? "100%" : "0%");
    label.style.setProperty("--oy", fy ? "100%" : "0%");

    const k = ease(dt, reducedMotion ? 60 : 4.5);
    cards.forEach((c) => {
      const d = c.userData;
      const s = target(c);
      d.hover += ((d.i === highlight ? 1 : 0) - d.hover) * ease(dt, 8);
      c.position.lerp(tmp.position, k);
      c.quaternion.slerp(tmp.quaternion, k);
      const scale = s * (1 + d.hover * 0.08);
      d.scale += (scale - d.scale) * k;
      c.scale.setScalar(d.scale);
      if (c.material.map) c.material.opacity += (1 - c.material.opacity) * ease(dt, 3);
    });

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  // Start every card at the centre so they spread out when the page opens
  cards.forEach((c) => { c.position.set(0, 0, -6); c.scale.setScalar(0.01); c.userData.scale = 0.01; });
  select(0);
  requestAnimationFrame(frame);
})();
