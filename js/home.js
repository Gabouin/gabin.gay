// Home page: the last projects and the photos come from the same lists as their
// own pages, so a new one shows up here by itself.

/* ---- last projects ---- */

const homeProjects = document.getElementById("home-projects");
const projectsBase = new URL("projects/", location.href.split("#")[0]);

projects.slice(0, 3).forEach(p => {
  const link = document.createElement("a");
  link.className = `home-project look-${p.look || "plain"}`;
  link.href = new URL(p.page || `#${p.id}`, projectsBase);

  const picture = document.createElement("span");
  picture.className = "home-project-picture";
  const image = document.createElement("img");
  image.src = new URL(p.image, projectsBase);
  image.alt = "";
  image.loading = "lazy";
  picture.appendChild(image);

  if (p.video && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const video = document.createElement("video");
    Object.assign(video, { muted: true, loop: true, playsInline: true, preload: "none" });
    video.setAttribute("aria-hidden", "true");
    video.addEventListener("playing", () => video.classList.add("ready"));
    picture.appendChild(video);
    // Loaded only when it is on the screen, and paused when it is not anymore.
    new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return video.pause();
      if (!video.src) video.src = new URL(p.video, projectsBase);
      video.play().catch(() => {});
    }).observe(picture);
  }

  const title = document.createElement("h3");
  title.textContent = p.title;
  const text = document.createElement("p");
  text.textContent = p.description;
  link.append(picture, title, text);
  homeProjects.appendChild(link);
});


/* ---- photos drying on the line ---- */

const line = document.getElementById("home-photos");
// The covers of every folder, one folder after the other.
const hung = [0, 1, 2]
  .flatMap(i => photoFolders.map(folder => folder.covers[i]))
  .map(id => photos.find(p => p.id === id))
  .filter(Boolean);

hung.forEach((photo, i) => {
  const item = document.createElement("li");
  const link = document.createElement("a");
  link.href = `photos/#${photo.folder}/${photo.id}`;
  link.draggable = false;
  link.style.setProperty("--ratio", (photo.width / photo.height).toFixed(3));
  link.style.setProperty("--swing", `${[-2.2, 1.6, -1, 2.4, -1.800][i % 5]}deg`);
  link.style.setProperty("--late", `${-(i * 1.3) % 6}s`);
  const image = document.createElement("img");
  image.src = `images/photos/${photo.id}-medium.webp`;
  image.alt = photo.title || photo.place || "Photo";
  image.loading = "lazy";
  image.draggable = false;
  const name = document.createElement("span");
  name.textContent = photo.title || photo.place || "";
  name.setAttribute("aria-hidden", "true");
  link.append(image, name);
  item.appendChild(link);
  line.appendChild(item);
});

// With a mouse, the line can be pulled.
const pull = line.parentElement;
pull.addEventListener("pointerdown", e => {
  if (e.pointerType !== "mouse" || e.button) return;
  const startX = e.clientX;
  const startScroll = pull.scrollLeft;
  let moved = false;
  function onMove(ev) {
    if (!moved && Math.abs(ev.clientX - startX) < 5) return;
    moved = true;
    pull.classList.add("pulled");
    pull.scrollLeft = startScroll - (ev.clientX - startX);
  }
  function onUp() {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    pull.classList.remove("pulled");
    if (moved) window.addEventListener("click", stopClick, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", stopClick, true), 50);
  }
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
});

function stopClick(e) {
  e.preventDefault();
  e.stopPropagation();
}


/* ---- the projects on the desk can be moved around with a mouse ---- */

const desk = document.querySelector(".hero");
let topThing = 10;

document.querySelectorAll(".thing").forEach(thing => {
  let x = 0, y = 0, vx = 0, vy = 0, sliding = 0;
  const put = () => { thing.style.translate = `${x}px ${y}px`; };

  // Stay on the desk.
  function keepIn() {
    const d = desk.getBoundingClientRect();
    const t = thing.getBoundingClientRect();
    if (t.left < d.left) { x += d.left - t.left; vx = Math.abs(vx) * 0.6; }
    if (t.right > d.right) { x -= t.right - d.right; vx = -Math.abs(vx) * 0.6; }
    if (t.top < d.top) { y += d.top - t.top; vy = Math.abs(vy) * 0.6; }
    if (t.bottom > d.bottom) { y -= t.bottom - d.bottom; vy = -Math.abs(vy) * 0.6; }
    put();
  }

  thing.addEventListener("dragstart", e => e.preventDefault());
  thing.addEventListener("pointerdown", e => {
    if (e.pointerType !== "mouse" || e.button) return;
    cancelAnimationFrame(sliding);
    const fromX = e.clientX - x, fromY = e.clientY - y;
    const startX = e.clientX, startY = e.clientY;
    let lastX = e.clientX, lastY = e.clientY, lastT = performance.now(), moved = false;
    vx = vy = 0;
    thing.style.zIndex = ++topThing;

    function onMove(ev) {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 5) return;
      moved = true;
      thing.classList.add("held");
      const now = performance.now();
      const dt = Math.max((now - lastT) / 1000, 0.008);
      vx = vx * 0.4 + ((ev.clientX - lastX) / dt) * 0.6;
      vy = vy * 0.4 + ((ev.clientY - lastY) / dt) * 0.6;
      lastX = ev.clientX; lastY = ev.clientY; lastT = now;
      x = ev.clientX - fromX;
      y = ev.clientY - fromY;
      put();
    }
    function onUp() {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      thing.classList.remove("held");
      if (!moved) return;
      window.addEventListener("click", stopClick, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", stopClick, true), 50);
      if (performance.now() - lastT > 120) vx = vy = 0;
      let before = performance.now();
      const slide = now => {
        const dt = Math.min((now - before) / 1000, 0.05);
        before = now;
        x += vx * dt;
        y += vy * dt;
        vx *= Math.pow(0.02, dt);
        vy *= Math.pow(0.02, dt);
        keepIn();
        if (Math.hypot(vx, vy) > 8) sliding = requestAnimationFrame(slide);
      };
      sliding = requestAnimationFrame(slide);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  });
});
