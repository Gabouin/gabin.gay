window.addEventListener('load', () => {
  const MIN_SPEED = 2;
  const MAX_SPEED = 10;
  const MAX_THROW = 5000;

  const flowers = [...document.querySelectorAll('.flower')].map(el => {
    const r = el.getBoundingClientRect();

    el.style.position = 'absolute';
    el.style.left = '0';
    el.style.top = '0';
    el.style.right = 'auto';
    el.draggable = false;

    const angle = Math.random() * Math.PI * 2;
    const speed = MIN_SPEED + Math.random() * (MAX_SPEED - MIN_SPEED);

    return {
      el,
      x: r.left + window.scrollX,
      y: r.top + window.scrollY,
      w: r.width,
      h: r.height,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      angle: 0,
      spin: (Math.random() - 0.5) * 60,
      dragging: false
    };
  });

  // The photos page switches between a short and a long view. scrollHeight counts
  // the flowers too, so there a flower left at the bottom would keep it long.
  const isGallery = document.body.classList.contains('gallery-page');

  function pageHeight() {
    const root = document.documentElement;
    return isGallery ? Math.max(root.offsetHeight, root.clientHeight) : root.scrollHeight;
  }

  function place(f) {
    f.el.style.transform =
      `translate(${f.x}px, ${f.y}px) rotate(${f.angle}deg)`;
  }

  // Lazy-loaded images make the page taller after load; the flowers' %-based
  // positions were frozen against the short page, so rescale them as it grows
  // (and as it shrinks, on the photos page).
  let prevH = pageHeight();
  function followHeight() {
    const newH = pageHeight();
    if ((newH > prevH || isGallery) && prevH > 0) {
      const k = newH / prevH;
      for (const f of flowers) if (!f.dragging) f.y *= k;
      if (isGallery && newH !== prevH) flowers.forEach(place);
    }
    prevH = newH;
  }
  new ResizeObserver(followHeight).observe(document.body);

  let last = performance.now();

  function tick(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;

    // No flowers inside a folder: they wait for the folders to come back.
    if (document.body.classList.contains('folder-open')) {
      requestAnimationFrame(tick);
      return;
    }

    // The observer runs after this frame, too late: the flowers would hit the
    // new bottom of the page before being moved up.
    if (isGallery) followHeight();

    const W = document.documentElement.clientWidth;
    const H = pageHeight();

    for (const f of flowers) {
      f.w = f.el.offsetWidth;
      f.h = f.el.offsetHeight;

      if (!f.dragging) {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.angle += f.spin * dt;

        if (f.x < 0)       { f.x = 0;       f.vx =  Math.abs(f.vx); f.spin = -f.spin; }
        if (f.x + f.w > W) { f.x = W - f.w; f.vx = -Math.abs(f.vx); f.spin = -f.spin; }
        if (f.y < 0)       { f.y = 0;       f.vy =  Math.abs(f.vy); f.spin = -f.spin; }
        if (f.y + f.h > H) { f.y = H - f.h; f.vy = -Math.abs(f.vy); f.spin = -f.spin; }

        const speed = Math.hypot(f.vx, f.vy);
        if (speed > MAX_SPEED) {
          const slow = Math.pow(0.4, dt);
          f.vx *= slow;
          f.vy *= slow;
        }
      }

      place(f);
    }

    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  for (const f of flowers) {
    f.el.addEventListener('pointerdown', e => {
      f.dragging = true;
      f.el.classList.add('dragging');
      f.el.setPointerCapture(e.pointerId);

      const offsetX = e.clientX + window.scrollX - f.x;
      const offsetY = e.clientY + window.scrollY - f.y;
      let lastX = e.clientX, lastY = e.clientY, lastT = performance.now();

      function onMove(ev) {
        const t = performance.now();
        const dtMove = Math.max((t - lastT) / 1000, 0.001);

        f.vx = (ev.clientX - lastX) / dtMove;
        f.vy = (ev.clientY - lastY) / dtMove;
        lastX = ev.clientX; lastY = ev.clientY; lastT = t;

        f.x = ev.clientX + window.scrollX - offsetX;
        f.y = ev.clientY + window.scrollY - offsetY;
      }

      function onUp() {
        f.dragging = false;
        f.el.classList.remove('dragging');

        const speed = Math.hypot(f.vx, f.vy);
        if (speed > MAX_THROW) {
          f.vx *= MAX_THROW / speed;
          f.vy *= MAX_THROW / speed;
        } else if (speed < MIN_SPEED) {
          const a = Math.random() * Math.PI * 2;
          f.vx = Math.cos(a) * MIN_SPEED;
          f.vy = Math.sin(a) * MIN_SPEED;
        }

        f.el.removeEventListener('pointermove', onMove);
        f.el.removeEventListener('pointerup', onUp);
        f.el.removeEventListener('pointercancel', onUp);
      }

      f.el.addEventListener('pointermove', onMove);
      f.el.addEventListener('pointerup', onUp);
      f.el.addEventListener('pointercancel', onUp);
    });
  }
});

let isCardAnimating = false;

async function swapCard(renderNewContent, direction = 1) {
  const cardEl = document.getElementById('project-card');
  if (!cardEl || isCardAnimating) return;
  isCardAnimating = true;

  const d = direction < 0 ? -1 : 1;

  try {
    await cardEl.animate([
      { opacity: 1, transform: 'translateX(0) scale(1)', filter: 'blur(0px)' },
      { opacity: 0, transform: `translateX(${-30 * d}px) scale(0.98)`, filter: 'blur(4px)' }
    ], {
      duration: 300,
      easing: 'cubic-bezier(0.4, 0, 1, 1)',
      fill: 'forwards'
    }).finished;

    renderNewContent(cardEl);

    await cardEl.animate([
      { opacity: 0, transform: `translateX(${30 * d}px) scale(0.98)`, filter: 'blur(4px)' },
      { opacity: 1, transform: 'translateX(0) scale(1)', filter: 'blur(0px)' }
    ], {
      duration: 650,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards'
    }).finished;
  } finally {
    cardEl.getAnimations().forEach(a => a.cancel());
    isCardAnimating = false;
    if (typeof updateNavState === 'function') {
      updateNavState();
    }
  }
}

function timeAgo(dateString) {
  const seconds = Math.floor((Date.now() - new Date(dateString)) / 1000);

  const units = [
    ["y", 31536000],
    ["mo", 2592000],
    ["d", 86400],
    ["h", 3600],
    ["min", 60],
  ];

  for (const [label, size] of units) {
    const value = Math.floor(seconds / size);
    if (value >= 1) return `${value}${label} ago`;
  }
  return "just now";
}

const REPO = "Gabouin/gabin.gay"; 

fetch(`https://api.github.com/repos/${REPO}/commits?per_page=1`)
  .then(async (res) => {
    const [last] = await res.json();

  
    const link = res.headers.get("Link");
    const match = link && link.match(/page=(\d+)>; rel="last"/);
    const count = match ? match[1] : 1;

    const message = last.commit.message.split("\n")[0];
    const sha = last.sha.slice(0, 7);
    const ago = timeAgo(last.commit.committer.date);

    document.getElementById("commit-info").innerHTML =
      `<a href="${last.html_url}" target="_blank" rel="noopener">${sha}</a> - "${message}" - ${ago}`;
  })
  .catch(() => {
    document.getElementById("commit-info").textContent = "";
  });

const toggle = document.getElementById("ImgToggle");

// The choice is kept from one page to the next. Each page with flowers also reads
// it in its <head>, so they don't show up for a moment before hiding.
function setFlowersHidden(hidden) {
  document.documentElement.classList.toggle("images-hidden", hidden);
  toggle.setAttribute("aria-label", hidden ? "Show flowers" : "Hide flowers");
}

function flowersHidden() {
  try {
    return localStorage.getItem("flowers") === "off";
  } catch {
    return document.documentElement.classList.contains("images-hidden");
  }
}

toggle.addEventListener("click", () => {
  const hidden = !document.documentElement.classList.contains("images-hidden");
  setFlowersHidden(hidden);
  try {
    localStorage.setItem("flowers", hidden ? "off" : "on");
  } catch {} // storage blocked: it only works on this page
});

// Also after Back, when the browser brings a page back as it was left.
window.addEventListener("pageshow", () => setFlowersHidden(flowersHidden()));

// The small summary on the side of the project pages and the articles. It is made
// from the titles of the page, so there is nothing to change here for a new page.
function addSummary() {
  const text = document.querySelector(".project-text, .article-shell");
  const titles = text ? [...text.querySelectorAll("h2, h3")] : [];
  if (titles.length < 2) return;

  const nav = document.createElement("nav");
  const list = document.createElement("ul");
  nav.className = "summary";
  nav.setAttribute("aria-label", "On this page");
  nav.appendChild(list);

  const links = titles.map((el, i) => {
    if (!el.id) {
      const id = el.textContent.toLowerCase().replace(/['\u2019]/g, "")
        .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `part-${i + 1}`;
      el.id = document.getElementById(id) ? `${id}-${i + 1}` : id;
    }
    const item = document.createElement("li");
    const link = document.createElement("a");
    if (el.tagName === "H3") item.className = "summary-small";
    link.href = `#${el.id}`;
    link.textContent = el.textContent;
    item.appendChild(link);
    list.appendChild(item);
    return link;
  });

  text.before(nav);
  document.body.classList.add("has-summary");

  // Underlines the title of the part being read. After a click it's the clicked one,
  // until the next scroll: the last parts can be too short to reach the top.
  let clicked = -1;
  function showCurrent() {
    const root = document.documentElement;
    let current = titles.findLastIndex((el) => el.getBoundingClientRect().top < innerHeight * 0.35);
    if (scrollY > 0 && scrollY + innerHeight >= root.scrollHeight - 2) current = titles.length - 1;
    if (clicked >= 0) current = clicked;
    links.forEach((link, i) => {
      if (i === current) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
  }
  links.forEach((link, i) => link.addEventListener("click", () => { clicked = i; showCurrent(); }));
  for (const type of ["wheel", "touchmove", "keydown", "pointerdown"]) {
    window.addEventListener(type, () => { clicked = -1; }, { passive: true });
  }
  window.addEventListener("scroll", showCurrent, { passive: true });
  window.addEventListener("resize", showCurrent);
  showCurrent();

  // A link to one part (.../pixl/#the-story): its title only got its name just now.
  const target = titles.find((el) => `#${el.id}` === location.hash);
  if (target) target.scrollIntoView();
}
addSummary();
