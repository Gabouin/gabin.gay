// Photos page: folders, then the photos of a folder, then one photo in big.
// The address says what to show: #barcelona or #barcelona/casa-vicens.

const foldersView = document.getElementById("folders-view");
const folderView = document.getElementById("folder-view");
const foldersEl = document.getElementById("folders");
const folderBack = document.getElementById("folder-back");
const folderName = document.getElementById("folder-name");
const rows = document.getElementById("photo-rows");
const viewer = document.getElementById("viewer");
const stage = document.getElementById("viewer-stage");
const track = document.getElementById("viewer-track");
const strip = document.getElementById("viewer-strip");
const captionText = document.getElementById("viewer-text");
const downloadBox = document.getElementById("viewer-download");
const downloadLink = document.getElementById("download-link");
const prevPhotoBtn = document.getElementById("viewer-prev");
const nextPhotoBtn = document.getElementById("viewer-next");

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

let openFolder = null;   // the folder on screen, null on the folders view
let folderPhotos = [];   // its photos
let currentPhoto = -1;   // index in folderPhotos, -1 when the viewer is closed
let foldersScroll = 0;


/* ---- small helpers ---- */

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
}

function formatDate(date) {
    if (!date) return "";
    const [year, month, day] = date.split("-");
    return [day && Number(day), month && MONTHS[month - 1], year].filter(Boolean).join(" ");
}

function altText(photo) {
    return photo.title || photo.place || "Photo";
}

// Title, place and date, camera and film. Empty lines are simply not there.
function infoLines(photo, tag) {
    return [
        ["name", photo.title],
        ["meta", [photo.place, formatDate(photo.date)].filter(Boolean).join(", ")],
        ["specs", [photo.camera, photo.film].filter(Boolean).join(", ")],
    ].filter(([, text]) => text).map(([className, text]) => el(tag, className, text));
}

function photoUrl(photo, version) {
    return `../images/photos/${photo.id}-${version}.webp`;
}

// Real width of the small and medium files, they are never enlarged.
function versionWidth(photo, height) {
    return Math.round(photo.width * Math.min(1, height / photo.height));
}

function makeImage(photo, version) {
    const image = el("img");
    image.decoding = "async";
    image.draggable = false;
    image.alt = altText(photo);
    image.addEventListener("error", () => image.classList.add("broken"));
    image.src = photoUrl(photo, version);
    return image;
}


// The Tab key goes on from here, but nothing stays lit up as if it was hovered.
function resumeFrom(link) {
    link.focus({ preventScroll: true });
    link.blur();
}


/* ---- folders ---- */

// Always the same "random" numbers for the same folder.
function seededRandom(text) {
    let seed = 7;
    for (const letter of text) seed = (seed * 31 + letter.charCodeAt(0)) >>> 0;
    return () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
    };
}

function makeStack(folder, covers) {
    const stack = el("span", "stack");
    const random = seededRandom(folder.id);
    random();
    const side = random() < 0.5 ? -1 : 1;

    // The first cover is on top, so it goes in last.
    covers.map((photo, i) => {
        const image = el("img", "stack-print");
        const ratio = photo.width / photo.height;
        const way = i === 1 ? -side : side;
        const turn = i === 0 ? way * (1 + random() * 3) : way * (6 + random() * 6);
        const x = i === 0 ? 0 : way * (7 + random() * 5);
        const spread = i === 0 ? 0 : way * (24 + random() * 6);

        image.style.setProperty("--w", Math.sqrt(ratio).toFixed(3));
        image.style.setProperty("--h", Math.sqrt(1 / ratio).toFixed(3));
        image.style.setProperty("--turn", `${turn.toFixed(1)}deg`);
        image.style.setProperty("--open-turn", `${(i === 0 ? -turn : turn * 1.4).toFixed(1)}deg`);
        image.style.setProperty("--x", `${x.toFixed(1)}%`);
        image.style.setProperty("--open-x", `${spread.toFixed(1)}%`);
        image.style.setProperty("--y", `${(random() * 6 - 3).toFixed(1)}%`);
        image.loading = "lazy";
        image.alt = "";
        image.addEventListener("error", () => { image.removeAttribute("src"); });
        image.src = photoUrl(photo, "small");
        return image;
    }).reverse().forEach(image => stack.appendChild(image));

    return stack;
}

photoFolders.forEach(folder => {
    const inside = photos.filter(p => p.folder === folder.id);
    const covers = folder.covers.map(id => inside.find(p => p.id === id)).filter(Boolean);

    const link = el("a", "folder");
    link.href = `#${folder.id}`;
    link.append(
        makeStack(folder, covers),
        el("span", "folder-label", folder.name),
        el("span", "folder-count", inside.length === 1 ? "1 photo" : `${inside.length} photos`),
    );
    link.addEventListener("click", e => {
        if (opensNewTab(e)) return;
        e.preventDefault();
        const box = link.querySelector(".stack").getBoundingClientRect();
        goTo(folder.id, "folders", { x: box.left + box.width / 2, y: box.top + box.height / 2 });
    });
    foldersEl.appendChild(link);
});


/* ---- photos of a folder ---- */

function rowHeight() {
    if (window.innerWidth <= 600) return 170;
    if (window.innerWidth <= 1024) return 240;
    return 320;
}

// Fill each row with the number of photos that brings it closest to the wanted
// height, then stretch it to touch both sides. The last row keeps the height.
function layoutRows() {
    const width = rows.clientWidth;
    if (!openFolder || !width) return;
    const wanted = rowHeight();
    const gap = window.innerWidth <= 600 ? 8 : 14;
    const ratios = folderPhotos.map(p => p.width / p.height);

    let top = 0;
    let start = 0;
    while (start < ratios.length) {
        let end = start;
        let sum = 0;
        let height = Infinity;
        let full = false;
        while (end < ratios.length) {
            const nextSum = sum + ratios[end];
            const nextHeight = (width - gap * (end - start)) / nextSum;
            if (nextHeight <= wanted) {
                full = true;
                if (end === start || wanted / nextHeight < height / wanted) {
                    sum = nextSum;
                    height = nextHeight;
                    end++;
                }
                break;
            }
            sum = nextSum;
            height = nextHeight;
            end++;
        }
        if (!full) height = Math.min(height, wanted);
        height = Math.round(height);

        // A folder with a single short row looks better in the middle.
        const rowWidth = sum * height + gap * (end - start - 1);
        let x = !full && start === 0 ? Math.max(0, (width - rowWidth) / 2) : 0;
        for (let i = start; i < end; i++) {
            const right = full && i === end - 1 ? width : x + ratios[i] * height;
            const item = rows.children[i];
            item.style.left = `${Math.round(x)}px`;
            item.style.top = `${top}px`;
            item.style.width = `${Math.round(right) - Math.round(x)}px`;
            item.style.height = `${height}px`;
            item.firstChild.sizes = `${Math.round(right - x)}px`;
            x = right + gap;
        }
        top += height + gap;
        start = end;
    }
    rows.style.height = `${Math.max(0, top - gap)}px`;
}

new ResizeObserver(layoutRows).observe(rows);

function makePhotoLink(photo, index) {
    const link = el("a", "photo");
    link.href = `#${photo.folder}/${photo.id}`;

    const image = el("img");
    image.loading = "lazy";
    image.decoding = "async";
    image.alt = altText(photo);
    image.addEventListener("error", () => image.classList.add("broken"));
    image.srcset = `${photoUrl(photo, "small")} ${versionWidth(photo, 320)}w, `
        + `${photoUrl(photo, "medium")} ${versionWidth(photo, 640)}w`;
    link.appendChild(image);

    const lines = infoLines(photo, "span");
    if (lines.length) {
        const info = el("span", "photo-info");
        info.setAttribute("aria-hidden", "true");
        info.append(...lines);
        link.appendChild(info);
    }

    link.addEventListener("click", e => {
        if (opensNewTab(e)) return;
        e.preventDefault();
        goTo(`${photo.folder}/${photo.id}`, "folder");
    });
    return link;
}

function showFolder(folder, from) {
    if (!openFolder) foldersScroll = window.scrollY;
    openFolder = folder;
    folderPhotos = photos.filter(p => p.folder === folder.id);

    folderName.textContent = folder.name;
    rows.replaceChildren(...folderPhotos.map(makePhotoLink));
    strip.replaceChildren(...folderPhotos.map(makeStripButton));

    document.body.classList.add("folder-open");
    foldersView.hidden = true;
    folderView.hidden = false;
    layoutRows();
    window.scrollTo(0, 0);
    if (from) {
        folderName.focus({ preventScroll: true });
        spreadFrom(from);
    }
}

// The photos come out of the pile that was clicked.
function spreadFrom(from) {
    if (reducedMotion.matches) return;
    for (const item of rows.children) {
        const box = item.getBoundingClientRect();
        if (box.top > window.innerHeight) break;
        const x = from.x - (box.left + box.width / 2);
        const y = from.y - (box.top + box.height / 2);
        const covers = openFolder.covers.includes(folderPhotos[[...rows.children].indexOf(item)].id);
        item.animate([
            { transform: `translate(${x}px, ${y}px) scale(0.6) rotate(${covers ? -5 : 5}deg)`, opacity: covers ? 1 : 0 },
            { transform: "none", opacity: 1 },
        ], { duration: 380, easing: "cubic-bezier(.3,.7,.2,1)" });
    }
    for (const item of [folderBack, folderName]) {
        item.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380 });
    }
}

function showFolders() {
    if (!openFolder) return;
    const closed = openFolder;
    openFolder = null;
    folderPhotos = [];
    folderView.hidden = true;
    foldersEl.classList.add("still");
    foldersView.hidden = false;
    document.body.classList.remove("folder-open");
    rows.replaceChildren();
    strip.replaceChildren();
    window.scrollTo(0, foldersScroll);

    const link = foldersEl.children[photoFolders.indexOf(closed)];
    if (link) resumeFrom(link);
    if (!reducedMotion.matches) {
        foldersView.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
    }
}

// After Back the mouse is often still on the folder that was clicked: the pile
// stays closed until the mouse really moves.
window.addEventListener("pointermove", e => {
    if (e.movementX || e.movementY) foldersEl.classList.remove("still");
});

folderBack.addEventListener("click", e => {
    if (opensNewTab(e)) return;
    e.preventDefault();
    leave("folders", "");
});


/* ---- one photo in big ---- */

const slides = new Map(); // index -> slide, only the photo and its neighbours

function makeSlide(index) {
    const photo = folderPhotos[index];
    const slide = el("div", "slide");
    const frame = el("div", "slide-photo");
    slide.style.left = `${index * 100}%`;

    // What the grid already loaded shows right away, the sharp one covers it later.
    const inGrid = rows.children[index].firstChild;
    const preview = makeImage(photo, "small");
    if (inGrid.complete && inGrid.naturalWidth) preview.src = inGrid.currentSrc;
    const sharp = makeImage(photo, "large");
    preview.alt = "";
    sharp.classList.add("waiting");
    sharp.decode()
        .then(() => sharp.classList.remove("waiting"))
        .catch(() => { if (sharp.naturalWidth) sharp.classList.remove("waiting"); });

    frame.setAttribute("role", "img");
    frame.setAttribute("aria-label", altText(photo));
    frame.append(preview, sharp);
    slide.appendChild(frame);
    sizeSlide(slide, photo);
    return slide;
}

function sizeSlide(slide, photo) {
    const sideways = window.innerHeight <= 500 && window.innerWidth > window.innerHeight;
    const side = sideways ? 56 : window.innerWidth <= 600 ? 10 : 90;
    const largest = Math.min(1, 2048 / Math.max(photo.width, photo.height));
    const scale = Math.min(
        largest,
        (stage.clientWidth - side * 2) / photo.width,
        stage.clientHeight / photo.height,
    );
    slide.firstChild.style.width = `${Math.round(photo.width * scale)}px`;
    slide.firstChild.style.height = `${Math.round(photo.height * scale)}px`;
}

new ResizeObserver(() => {
    if (currentPhoto < 0) return;
    slides.forEach((slide, index) => sizeSlide(slide, folderPhotos[index]));
}).observe(stage);

function moveTrack(pixels, sliding) {
    track.classList.toggle("sliding", sliding);
    track.style.transform = `translateX(calc(${-currentPhoto * 100}% + ${pixels}px))`;
}

function makeStripButton(photo, index) {
    const button = el("button", "strip-photo");
    button.type = "button";
    button.tabIndex = -1;
    button.setAttribute("aria-label", altText(photo));
    button.style.aspectRatio = `${photo.width} / ${photo.height}`;
    const image = el("img");
    image.loading = "lazy";
    image.decoding = "async";
    image.alt = "";
    image.addEventListener("error", () => image.classList.add("broken"));
    image.src = photoUrl(photo, "small");
    button.appendChild(image);
    button.addEventListener("click", () => switchTo(index));
    return button;
}

function centerStrip(smooth) {
    const button = strip.children[currentPhoto];
    strip.scrollTo({
        left: button.offsetLeft + button.offsetWidth / 2 - strip.clientWidth / 2,
        behavior: smooth && !reducedMotion.matches ? "smooth" : "auto",
    });
}

function showPhoto(index) {
    const opening = currentPhoto < 0;
    const neighbour = Math.abs(index - currentPhoto) === 1;
    const photo = folderPhotos[index];

    if (opening) openViewer();
    const before = strip.children[currentPhoto];
    if (before) {
        before.classList.remove("active");
        before.removeAttribute("aria-current");
        before.tabIndex = -1;
    }
    currentPhoto = index;

    for (const [i, slide] of slides) {
        if (Math.abs(i - index) > 1) {
            slide.remove();
            slides.delete(i);
        }
    }
    for (const i of [index, index + 1, index - 1]) {
        if (!folderPhotos[i] || slides.has(i)) continue;
        slides.set(i, makeSlide(i));
        track.appendChild(slides.get(i));
    }
    slides.forEach((slide, i) => slide.setAttribute("aria-hidden", i !== index));
    moveTrack(0, !opening && neighbour);

    captionText.replaceChildren(...infoLines(photo, "p"));
    downloadBox.hidden = !(photo.original && photoOriginals);
    if (!downloadBox.hidden) downloadLink.href = photoOriginals + encodeURIComponent(photo.original);

    // Don't lose the keyboard focus when the arrow under it goes away.
    const focused = document.activeElement;
    prevPhotoBtn.hidden = index === 0;
    nextPhotoBtn.hidden = index === folderPhotos.length - 1;
    if (focused && focused.hidden) viewer.focus();

    const button = strip.children[index];
    button.classList.add("active");
    button.setAttribute("aria-current", "true");
    button.tabIndex = 0;
    centerStrip(!opening);
}

function openViewer() {
    const root = document.documentElement;
    const scrollbar = window.innerWidth - root.clientWidth;
    root.classList.add("viewer-open");
    if (scrollbar) root.style.paddingRight = `${scrollbar}px`;
    slides.clear();
    track.replaceChildren();
    viewer.showModal();
    viewer.focus();
}

function closeViewer() {
    if (currentPhoto < 0) return;
    const thumbnail = rows.children[currentPhoto];
    const before = strip.children[currentPhoto];
    if (before) before.classList.remove("active");
    currentPhoto = -1;
    drag = null;
    viewer.close();
    document.documentElement.classList.remove("viewer-open");
    document.documentElement.style.paddingRight = "";
    if (thumbnail) {
        resumeFrom(thumbnail);
        thumbnail.scrollIntoView({ block: "nearest" });
    }
}

// From one photo to another: the address changes, but Back still closes the photo.
function switchTo(index) {
    if (currentPhoto < 0 || !folderPhotos[index] || index === currentPhoto) return;
    const photo = folderPhotos[index];
    history.replaceState(history.state, "", `#${photo.folder}/${photo.id}`);
    showPhoto(index);
}

function closePhoto() {
    if (currentPhoto >= 0) leave("folder", `#${openFolder.id}`);
}

prevPhotoBtn.addEventListener("click", () => switchTo(currentPhoto - 1));
nextPhotoBtn.addEventListener("click", () => switchTo(currentPhoto + 1));
document.getElementById("viewer-close").addEventListener("click", closePhoto);

viewer.tabIndex = -1;
viewer.addEventListener("cancel", e => {
    e.preventDefault();
    closePhoto();
});
viewer.addEventListener("close", () => {
    if (!viewer.open) closePhoto();
});

viewer.addEventListener("keydown", e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowLeft") switchTo(currentPhoto - 1);
    else if (e.key === "ArrowRight") switchTo(currentPhoto + 1);
    else return;
    e.preventDefault();
});

let justSwiped = false;
viewer.addEventListener("click", e => {
    if (justSwiped) return;
    if (!e.target.closest(".slide-photo, .viewer-caption, button")) closePhoto();
});


/* ---- swipe: the photo follows the finger ---- */

let drag = null;

function isZoomed() {
    return window.visualViewport && window.visualViewport.scale > 1.05;
}

stage.addEventListener("pointerdown", e => {
    justSwiped = false;
    if (e.pointerType === "mouse") return;
    if (!e.isPrimary || isZoomed()) {
        if (drag) moveTrack(0, true);
        drag = null;
        return;
    }
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, speed: 0, time: e.timeStamp, moving: false };
});

stage.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!drag.moving) {
        if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - drag.y)) return;
        drag.moving = true;
        stage.setPointerCapture(e.pointerId);
    }
    const elapsed = Math.max(1, e.timeStamp - drag.time);
    drag.speed = drag.speed * 0.4 + ((dx - drag.dx) / elapsed) * 0.6;
    drag.dx = dx;
    drag.time = e.timeStamp;

    const stuck = dx > 0 ? currentPhoto === 0 : currentPhoto === folderPhotos.length - 1;
    moveTrack(stuck ? dx * 0.25 : dx, false);
});

function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const { dx, moving } = drag;
    const speed = e.timeStamp - drag.time > 100 ? 0 : drag.speed;
    drag = null;
    if (!moving) return;
    justSwiped = true;

    const far = Math.abs(dx) > stage.clientWidth * 0.25;
    const fast = Math.abs(speed) > 0.4 && Math.sign(speed) === Math.sign(dx);
    const target = currentPhoto - Math.sign(dx);
    if (e.type === "pointerup" && (far || fast) && folderPhotos[target]) switchTo(target);
    else moveTrack(0, true);
}
stage.addEventListener("pointerup", endDrag);
stage.addEventListener("pointercancel", endDrag);


/* ---- wheel and trackpad: one gesture, one photo ---- */

// A trackpad keeps sending smaller and smaller moves after the fingers left. So
// after a photo changed, wait for a pause or for a clear new push.
const wheel = { ready: true, sum: 0, last: 0, size: 0, fired: 0 };

viewer.addEventListener("wheel", e => {
    if (e.ctrlKey) return; // pinch to zoom
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 20 : 1;
    const delta = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * unit;
    const size = Math.abs(delta);
    const now = performance.now();

    const paused = now - wheel.last > 160;
    const newPush = !wheel.ready && now - wheel.fired > 350 && size > wheel.size * 1.6 + 8;
    if (paused || newPush) {
        wheel.ready = true;
        wheel.sum = 0;
    }
    wheel.last = now;
    wheel.size = size;
    if (!wheel.ready) return;

    wheel.sum += delta;
    if (Math.abs(wheel.sum) < 25) return;
    wheel.ready = false;
    wheel.fired = now;
    switchTo(currentPhoto + Math.sign(wheel.sum));
}, { passive: false });


/* ---- addresses and history ---- */

function opensNewTab(e) {
    return e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;
}

function goTo(address, from, origin) {
    history.pushState({ from }, "", `#${address}`);
    showAddress(origin);
}

// Go back when we came from there. After a direct link there is nothing of ours
// to go back to, so replace the address and stay on the site.
function leave(to, address) {
    if (history.state && history.state.from === to) {
        history.back();
        return;
    }
    history.replaceState(null, "", address || location.pathname + location.search);
    showAddress();
}

function readAddress() {
    try {
        return decodeURIComponent(location.hash.slice(1)).split("/");
    } catch {
        return ["?"];
    }
}

function showAddress(origin) {
    const [folderId, photoId] = readAddress();
    const photo = photoId && photos.find(p => p.id === photoId);
    // A photo that moved keeps working with its old address.
    const folder = photoFolders.find(f => f.id === (photo ? photo.folder : folderId));

    if (!folder || (photoId && !photo)) {
        if (location.hash) history.replaceState(null, "", location.pathname + location.search);
        closeViewer();
        showFolders();
        return;
    }
    if (photo && photo.folder !== folderId) {
        history.replaceState(history.state, "", `#${photo.folder}/${photo.id}`);
    }
    if (openFolder !== folder) {
        closeViewer();
        showFolder(folder, origin);
    }
    if (photo) {
        const index = folderPhotos.indexOf(photo);
        if (index !== currentPhoto) showPhoto(index);
    } else {
        closeViewer();
    }
}

history.scrollRestoration = "manual";
window.addEventListener("popstate", () => showAddress());
showAddress();
