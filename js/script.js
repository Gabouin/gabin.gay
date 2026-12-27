// Runs on every page: the flowers, the garden, the last commit, and what the
// long pages need (contents list, photos in big).

const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
const root = document.documentElement;


/* ---- flowers floating on the page ---- */

const MIN_SPEED = 4;
const MAX_SPEED = 14;
const MAX_THROW = 5000;
const flowers = [];
let flowersBox = null;
let columnBox = null; // the text the flowers go around, on the pages to read
let boxW = 0;
let boxH = 0;

function measure() {
  const before = boxH;
  boxW = flowersBox.clientWidth;
  boxH = flowersBox.clientHeight;
  // Images that load late make the page longer, the flowers follow.
  if (before && before !== boxH) {
    for (const f of flowers) if (!f.dragging) f.y *= boxH / before;
  }
  const column = document.querySelector(".project-text, .article-text");
  columnBox = null;
  if (column) {
    const r = column.getBoundingClientRect();
    const top = r.top + window.scrollY;
    columnBox = { left: r.left - 20, right: r.right + 20, top, bottom: top + r.height };
  }
}

function place(f) {
  f.el.style.transform = `translate(${f.x}px, ${f.y}px) rotate(${f.angle}deg)`;
}

function addFlower(el, x, y) {
  const way = Math.random() * Math.PI * 2;
  const speed = MIN_SPEED + Math.random() * (MAX_SPEED - MIN_SPEED);
  const f = {
    el, x, y,
    w: el.offsetWidth, h: el.offsetHeight,
    vx: Math.cos(way) * speed, vy: Math.sin(way) * speed,
    angle: 0, spin: (Math.random() - 0.5) * 50,
    dragging: false,
  };
  el.classList.add("floating");
  el.draggable = false;
  el.addEventListener("pointerdown", e => grab(f, e));
  flowers.push(f);
  place(f);
  return f;
}

function grab(f, e) {
  if (e.button) return;
  e.preventDefault();
  f.dragging = true;
  f.el.classList.add("dragging");
  try { f.el.setPointerCapture(e.pointerId); } catch {}

  const offsetX = e.clientX + window.scrollX - f.x;
  const offsetY = e.clientY + window.scrollY - f.y;
  let lastX = e.clientX, lastY = e.clientY, lastT = performance.now();
  f.vx = f.vy = 0;

  function onMove(ev) {
    const now = performance.now();
    const dt = Math.max((now - lastT) / 1000, 0.008);
    f.vx = f.vx * 0.4 + ((ev.clientX - lastX) / dt) * 0.6;
    f.vy = f.vy * 0.4 + ((ev.clientY - lastY) / dt) * 0.6;
    lastX = ev.clientX; lastY = ev.clientY; lastT = now;
    f.x = ev.clientX + window.scrollX - offsetX;
    f.y = ev.clientY + window.scrollY - offsetY;
    place(f);
  }

  function onUp() {
    f.dragging = false;
    f.el.classList.remove("dragging");
    const speed = Math.hypot(f.vx, f.vy);
    if (performance.now() - lastT > 120 || speed < MIN_SPEED) {
      const way = Math.random() * Math.PI * 2;
      f.vx = Math.cos(way) * MIN_SPEED;
      f.vy = Math.sin(way) * MIN_SPEED;
    } else if (speed > MAX_THROW) {
      f.vx *= MAX_THROW / speed;
      f.vy *= MAX_THROW / speed;
    }
    // A thrown flower turns the way it was thrown.
    if (speed > 200) f.spin = Math.sign(f.vx || 1) * Math.min(400, speed / 4);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
  }

  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
}

function bounce(f) {
  if (f.x < 0) { f.x = 0; f.vx = Math.abs(f.vx); f.spin = -f.spin; }
  if (f.x + f.w > boxW) { f.x = boxW - f.w; f.vx = -Math.abs(f.vx); f.spin = -f.spin; }
  if (f.y < 0) { f.y = 0; f.vy = Math.abs(f.vy); f.spin = -f.spin; }
  if (f.y + f.h > boxH) { f.y = boxH - f.h; f.vy = -Math.abs(f.vy); f.spin = -f.spin; }

  // Next to a text there has to be room for a flower, otherwise it can't avoid it.
  const c = columnBox;
  if (!c || f.y + f.h < c.top || f.y > c.bottom) return;
  if (f.x + f.w <= c.left || f.x >= c.right) return;
  const toLeft = f.x + f.w / 2 < (c.left + c.right) / 2;
  if (toLeft && c.left > f.w) { f.x = c.left - f.w; f.vx = -Math.abs(f.vx); }
  else if (boxW - c.right > f.w) { f.x = c.right; f.vx = Math.abs(f.vx); }
}

let lastFrame = 0;
function tick(now) {
  const dt = Math.min((now - lastFrame) / 1000, 0.05);
  lastFrame = now;
  requestAnimationFrame(tick);
  // Nothing to move inside a photo folder or when they are turned off.
  if (document.body.classList.contains("folder-open") || root.classList.contains("images-hidden")) return;

  for (const f of flowers) {
    if (f.dragging) continue;
    const speed = Math.hypot(f.vx, f.vy);
    if (calm.matches && speed <= MAX_SPEED) continue; // they only move when thrown
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.angle += f.spin * dt;
    bounce(f);
    if (speed > MAX_SPEED) {
      const slow = Math.pow(0.3, dt);
      f.vx *= slow;
      f.vy *= slow;
    }
    if (Math.abs(f.spin) > 25) f.spin *= Math.pow(0.4, dt);
    place(f);
  }
}

function startFlowers() {
  flowersBox = document.querySelector(".flowers");
  if (!flowersBox) return;
  measure();
  for (const el of [...flowersBox.querySelectorAll(".flower")]) {
    if (!el.offsetWidth) continue; // not shown on this screen
    addFlower(el, el.offsetLeft, el.offsetTop);
  }
  new ResizeObserver(() => {
    measure();
    for (const f of flowers) {
      f.w = f.el.offsetWidth;
      f.h = f.el.offsetHeight;
      if (!f.dragging) { bounce(f); place(f); }
    }
  }).observe(flowersBox);
  requestAnimationFrame(t => { lastFrame = t; tick(t); });
}
window.addEventListener("load", startFlowers);


/* ---- the garden at the bottom: pick a flower, another one grows ---- */

document.querySelectorAll(".plant").forEach(plant => {
  const head = plant.querySelector("img");
  head.addEventListener("pointerdown", e => {
    if (e.button || !flowersBox || plant.classList.contains("picked")) return;
    const r = head.getBoundingClientRect();
    const el = head.cloneNode();
    el.className = "flower floating";
    el.loading = "eager";
    el.style.setProperty("--size", `${head.offsetWidth}px`);
    flowersBox.appendChild(el);
    const f = addFlower(el, r.left + window.scrollX, r.top + window.scrollY);
    grab(f, e);

    plant.classList.add("picked");
    setTimeout(() => plant.classList.replace("picked", "growing"), 2500);
    setTimeout(() => plant.classList.remove("growing"), 4200);

    // Not more than 30 flowers on a page, the oldest picked one leaves first.
    if (flowers.length > 30) flowers.splice(0, 1)[0].el.remove();
  });
});


/* ---- flowers on or off ---- */

const toggle = document.getElementById("ImgToggle");

// The choice is kept from one page to the next. Each page also reads it in its
// <head>, so they don't show up for a moment before hiding.
function setFlowersHidden(hidden) {
  root.classList.toggle("images-hidden", hidden);
  toggle.setAttribute("aria-label", hidden ? "Show flowers" : "Hide flowers");
}

function flowersHidden() {
  try {
    return localStorage.getItem("flowers") === "off";
  } catch {
    return root.classList.contains("images-hidden");
  }
}

toggle.addEventListener("click", () => {
  const hidden = !root.classList.contains("images-hidden");
  setFlowersHidden(hidden);
  try {
    localStorage.setItem("flowers", hidden ? "off" : "on");
  } catch {} // storage blocked: it only works on this page
});

// Also after Back, when the browser brings a page back as it was left.
window.addEventListener("pageshow", () => setFlowersHidden(flowersHidden()));


/* ---- last commit ---- */

const REPO = "Gabouin/gabin.gay";

function timeAgo(dateString) {
  const seconds = Math.floor((Date.now() - new Date(dateString)) / 1000);
  const units = [["y", 31536000], ["mo", 2592000], ["d", 86400], ["h", 3600], ["min", 60]];
  for (const [label, size] of units) {
    const value = Math.floor(seconds / size);
    if (value >= 1) return `${value}${label} ago`;
  }
  return "just now";
}

const commitInfo = document.getElementById("commit-info");
if (commitInfo) {
  fetch(`https://api.github.com/repos/${REPO}/commits?per_page=1`)
    .then(res => (res.ok ? res.json() : Promise.reject(res.status)))
    .then(([last]) => {
      const link = document.createElement("a");
      link.href = last.html_url;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = last.sha.slice(0, 7);
      const message = last.commit.message.split("\n")[0];
      commitInfo.replaceChildren(link, ` - "${message}" - ${timeAgo(last.commit.committer.date)}`);
    })
    .catch(() => {}); // GitHub didn't answer: no line
}


/* ---- pages to read: the list of the parts on the side ---- */

const contents = document.getElementById("contents");
const reading = document.querySelector(".project-text, .article-text");

if (contents && reading) {
  const titles = [...reading.querySelectorAll("h2")];
  const links = titles.map(title => {
    title.id ||= title.textContent.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const link = document.createElement("a");
    link.href = `#${title.id}`;
    link.textContent = title.textContent;
    return link;
  });
  if (links.length > 1) {
    contents.append(...links);
    const follow = () => {
      let now = -1;
      titles.forEach((title, i) => {
        if (title.getBoundingClientRect().top < window.innerHeight * 0.35) now = i;
      });
      links.forEach((link, i) => {
        link.classList.toggle("active", i === now);
        if (i === now) link.setAttribute("aria-current", "true");
        else link.removeAttribute("aria-current");
      });
    };
    window.addEventListener("scroll", follow, { passive: true });
    follow();
  }
  // The ids are made here, so the browser could not go to the part by itself.
  const wanted = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (wanted) wanted.scrollIntoView();
}


/* ---- pages to read: click an image to see it in big ---- */

const images = reading ? [...reading.querySelectorAll("img")] : [];
if (images.length) {
  const zoom = document.createElement("dialog");
  zoom.className = "zoom";
  zoom.setAttribute("aria-label", "Image");
  const big = document.createElement("img");
  const close = document.createElement("button");
  close.type = "button";
  close.className = "zoom-close";
  close.setAttribute("aria-label", "Close");
  close.innerHTML = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6.200 5.800c6.100 7.300 12.700 13.500 19.900 20.600M26.300 6.100C19.400 12.300 12.900 18.700 5.700 26" /></svg>';
  zoom.append(big, close);
  document.body.appendChild(zoom);
  zoom.addEventListener("click", () => zoom.close());

  images.forEach(image => {
    const parent = image.closest("a");
    const opener = parent || document.createElement("button");
    if (!parent) {
      opener.type = "button";
      image.replaceWith(opener);
      opener.appendChild(image);
    }
    opener.classList.add("zoomable");
    opener.addEventListener("click", e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      big.src = parent ? parent.href : image.currentSrc || image.src;
      big.alt = image.alt;
      zoom.showModal();
    });
  });
}
