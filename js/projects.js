// Projects page. The texts, images and links are in projects-data.js.

const HACKATIME_USER = "U0A2SJ7B739";
const lessMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(className, text, url) {
  const link = el("a", `button ${className}`, text);
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener";
  return link;
}


/* ---- time spent, from Hackatime ---- */

async function fetchSeconds(name) {
  const url = `https://hackatime.hackclub.com/api/v1/users/${HACKATIME_USER}/stats`
    + `?features=projects&filter_by_project=${encodeURIComponent(name)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(res.status);
  const json = await res.json();
  return json.data.total_seconds;
}

function timeSpent(names) {
  const line = el("p", "time-spent", "Loading...");
  Promise.all(names.map(fetchSeconds))
    .then(all => {
      const s = all.reduce((a, b) => a + b, 0);
      line.textContent = `Designed in ${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
    })
    .catch(() => line.remove());
  return line;
}


/* ---- big projects ---- */

const playing = new IntersectionObserver(entries => {
  for (const { target: video, isIntersecting } of entries) {
    if (!isIntersecting) { video.pause(); continue; }
    if (!video.src) video.src = video.dataset.src;
    video.play().catch(() => {}); // refused by the browser: the image stays
  }
}, { rootMargin: "100px" });

function makePicture(p) {
  const picture = el("div", "big-picture");
  const image = el("img");
  image.src = p.image;
  image.alt = p.title;
  picture.appendChild(image);
  if (p.video && !lessMotion.matches) {
    const video = el("video");
    Object.assign(video, { muted: true, loop: true, playsInline: true, preload: "none" });
    video.dataset.src = p.video;
    video.setAttribute("aria-hidden", "true");
    video.addEventListener("playing", () => video.classList.add("ready"));
    picture.appendChild(video);
    playing.observe(video);
  }
  return picture;
}

projects.forEach(p => {
  const card = el("article", `big-project look-${p.look || "plain"}`);
  card.id = p.id;

  const info = el("div", "big-info");
  info.append(el("h2", "", p.title), el("p", "", p.description));
  if (p.hackatime) info.appendChild(timeSpent(p.hackatime));

  const links = el("div", "buttons");
  if (p.page) {
    // This link covers the whole box, the two others stay above it.
    const page = el("a", "page-link", "Project page");
    page.href = p.page;
    page.setAttribute("aria-label", `${p.title}: project page`);
    links.appendChild(page);
    card.classList.add("has-page");
  }
  if (p.demo) links.appendChild(button("yellow", "Test it out!", p.demo));
  if (p.repo) links.appendChild(button("blue", "Github repo", p.repo));
  info.appendChild(links);

  card.append(makePicture(p), info);
  document.getElementById("big-projects").appendChild(card);
});


/* ---- small projects, on their shelves ---- */

smallProjects.forEach(p => {
  const item = el("li", "shelf-item");
  item.id = p.id;

  const object = el("div", "shelf-object");
  const image = el("img");
  image.src = p.image;
  image.alt = p.title;
  image.loading = "lazy";
  object.appendChild(image);

  const text = el("div", "shelf-text");
  text.append(el("h3", "", p.title), el("p", "", p.description));
  if (p.hackatime) text.appendChild(timeSpent(p.hackatime));
  const links = el("div", "buttons");
  if (p.demo) links.appendChild(button("yellow", "Demo", p.demo));
  if (p.repo) links.appendChild(button("blue", "Repo", p.repo));
  text.appendChild(links);

  item.append(object, text);
  document.getElementById("project-grid").appendChild(item);
});

// The projects are added here, so the browser could not go to #hackpad by itself.
const wanted = location.hash && document.getElementById(location.hash.slice(1));
if (wanted) {
  wanted.classList.add("wanted");
  window.addEventListener("load", () => wanted.scrollIntoView({ block: "center" }));
}
