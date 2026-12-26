const $ = id => document.getElementById(id);
const editor = $("editor");
const FIELDS = ["title", "place", "folder", "date", "camera", "film"];
const FONT = /[^!"'(),\-./0-9:;?A-Za-z_\s‘’‚“”„]/gu; // what my font can't draw

let state = { folders: [], r2Missing: [] };
let selected = new Set();
let lastClicked = null;
let dragged = null; // { photo, folder } or { folder }

const allPhotos = () => state.folders.flatMap(f => f.photos);
const picked = () => allPhotos().filter(p => selected.has(p.id));
const folderOf = photo => state.folders.find(f => f.photos.includes(photo));
const nameOf = photo => photo.title || photo.id;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
}

function say(text, error) {
    $("message").textContent = text;
    $("message").classList.toggle("error", Boolean(error));
}

async function ask(action, body) {
    const res = await fetch(`/api/${action}`, body && { method: "POST", body: JSON.stringify(body) });
    const answer = await res.json();
    if (!res.ok) throw new Error(answer.error);
    return answer;
}

async function refresh() {
    state = await ask("state");
    const known = new Set(allPhotos().map(p => p.id));
    selected = new Set([...selected].filter(id => known.has(id)));
    render();
}

// Do something, show the result, and always show the real state after.
async function act(done, task) {
    try {
        say("Working...");
        const answer = await task();
        await refresh();
        say(done);
        return answer;
    } catch (error) {
        await refresh().catch(() => {});
        say(error.message === "Failed to fetch" ? "The admin is stopped. Run npm run photos again." : error.message, true);
        return null;
    }
}


/* ---- dialog ---- */

function confirmWith({ title, text = "", list = [], yes, input }) {
    $("dialog-title").textContent = title;
    $("dialog-text").textContent = text;
    $("dialog-list").replaceChildren(...list.map(line => el("li", "", line)));
    $("dialog-yes").textContent = yes || "";
    $("dialog-yes").hidden = !yes;
    $("dialog-no").textContent = yes ? "Cancel" : "Close";
    $("dialog-field").hidden = input === undefined;
    $("dialog-input").value = input || "";
    const dialog = $("dialog");
    dialog.returnValue = "";
    dialog.showModal();
    $("dialog-no").focus();
    return new Promise(resolve => {
        dialog.addEventListener("close", () => {
            resolve(dialog.returnValue === "yes" ? { input: $("dialog-input").value } : null);
        }, { once: true });
    });
}
// Enter in the message field must not press Cancel, the first button.
$("dialog-input").addEventListener("keydown", e => {
    if (e.key === "Enter") { e.preventDefault(); $("dialog-yes").focus(); }
});


/* ---- folders and photos ---- */

function render() {
    const focused = document.activeElement && document.activeElement.dataset.key;
    $("folders").replaceChildren(...state.folders.map(renderFolder));
    if (!allPhotos().length) $("folders").append(el("p", "", "No photos yet."));
    $("reset-folders").hidden = !state.foldersHandOrdered;
    const missing = allPhotos().filter(p => p.published && !p.original && p.hasFile);
    $("send-all").hidden = state.r2Missing.length > 0 || !missing.length;
    $("send-all").textContent = `Send ${plural(missing.length, "missing original")}`;
    renderEditor();
    if (focused) document.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
}

function renderFolder(folder) {
    const section = el("section", "folder");
    const head = el("div", "folder-head");
    const name = el("h2", "", folder.name);
    const isReal = folder.id !== "somewhere";
    if (isReal) {
        name.tabIndex = 0;
        name.draggable = true;
        name.dataset.key = `folder:${folder.id}`;
        name.addEventListener("dragstart", e => { dragged = { folder }; e.dataTransfer.setData("text/plain", folder.name); });
        name.addEventListener("keydown", e => {
            if (!e.shiftKey || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
            e.preventDefault();
            moveFolder(folder, state.folders.indexOf(folder) + (e.key === "ArrowUp" ? -1 : 1));
        });
    }
    const live = folder.photos.filter(p => p.published).length;
    const drafts = folder.photos.length - live;
    head.append(name, el("span", "", [live && plural(live, "photo"), drafts && plural(drafts, "draft")].filter(Boolean).join(", ")));

    const button = (text, onClick) => {
        const b = el("button", "link", text);
        b.addEventListener("click", onClick);
        head.append(b);
    };
    button("Select all", () => { selected = new Set(folder.photos.map(p => p.id)); render(); });
    if (isReal) button("Rename", () => renameFolder(folder, name));
    if (folder.handOrdered) button("Default order", () => act("Newest photos first again.", () => ask("order", { folder: folder.id, ids: null })));
    if (folder.handCovers) button("Default covers", () => act("The first photos are the covers again.", () => ask("folder", { id: folder.id, covers: null })));

    const list = el("div", "photos");
    folder.photos.forEach(photo => list.append(renderPhoto(photo, folder)));
    section.append(head, list);

    section.addEventListener("dragover", e => {
        if (!dragged || dragged.photo || !isReal) return;
        e.preventDefault();
        section.classList.add("over");
    });
    section.addEventListener("dragleave", () => section.classList.remove("over"));
    section.addEventListener("drop", e => {
        section.classList.remove("over");
        if (!dragged || dragged.photo || !isReal) return;
        e.preventDefault();
        moveFolder(dragged.folder, state.folders.indexOf(folder));
    });
    return section;
}

function renderPhoto(photo, folder) {
    const card = el("button", "photo");
    card.type = "button";
    card.draggable = true;
    card.dataset.key = `photo:${photo.id}`;
    card.title = nameOf(photo);
    card.setAttribute("aria-pressed", selected.has(photo.id));
    card.setAttribute("aria-label", nameOf(photo) + (photo.published ? "" : ", draft"));
    const image = el("img");
    image.loading = "lazy";
    image.alt = "";
    image.width = Math.round(142 * photo.width / photo.height);
    image.src = `/web/${photo.id}-small.webp`;
    card.append(image);
    if (!photo.published) {
        card.classList.add("draft");
        card.append(el("span", "tag", "draft"));
    }
    const cover = folder.covers.indexOf(photo.id);
    if (cover >= 0) card.append(el("span", "tag cover", `cover ${cover + 1}`));

    card.addEventListener("click", e => {
        const order = allPhotos().map(p => p.id);
        if (e.shiftKey && lastClicked && order.includes(lastClicked)) {
            const [a, b] = [order.indexOf(lastClicked), order.indexOf(photo.id)].sort((x, y) => x - y);
            order.slice(a, b + 1).forEach(id => selected.add(id));
        } else if (!selected.delete(photo.id)) {
            selected.add(photo.id);
        }
        lastClicked = photo.id;
        render();
    });
    card.addEventListener("keydown", e => {
        if (!e.shiftKey || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
        e.preventDefault();
        movePhoto(photo, folder, folder.photos.indexOf(photo) + (e.key === "ArrowLeft" ? -1 : 1));
    });
    card.addEventListener("dragstart", e => { dragged = { photo, folder }; e.dataTransfer.setData("text/plain", nameOf(photo)); });
    card.addEventListener("dragover", e => {
        if (!dragged || dragged.folder !== folder || !dragged.photo) return;
        e.preventDefault();
        card.classList.add("over");
    });
    card.addEventListener("dragleave", () => card.classList.remove("over"));
    card.addEventListener("drop", e => {
        card.classList.remove("over");
        if (!dragged || dragged.folder !== folder || !dragged.photo) return;
        e.preventDefault();
        e.stopPropagation();
        movePhoto(dragged.photo, folder, folder.photos.indexOf(photo));
    });
    return card;
}

function moved(list, item, to) {
    const rest = list.filter(x => x !== item);
    rest.splice(to, 0, item);
    return rest.map(x => x.id);
}

function movePhoto(photo, folder, to) {
    if (to < 0 || to >= folder.photos.length || folder.photos[to] === photo) return;
    act("Moved.", () => ask("order", { folder: folder.id, ids: moved(folder.photos, photo, to) }));
}

function moveFolder(folder, to) {
    const folders = state.folders.filter(f => f.id !== "somewhere");
    if (to < 0 || to >= folders.length || folders[to] === folder) return;
    act("Moved.", () => ask("order", { ids: moved(folders, folder, to) }));
}

function renameFolder(folder, heading) {
    const input = el("input");
    input.value = folder.name;
    input.setAttribute("aria-label", "Folder name");
    heading.replaceWith(input);
    input.focus();
    input.select();
    let over = false;
    const finish = save => {
        if (over) return;
        over = true;
        const name = input.value.trim();
        if (!save || name === folder.name) { render(); return; }
        const odd = oddLetters(name);
        act(odd ? `Renamed. ${fontWarning(odd)}` : "Renamed. The address of the folder stays the same.", () => ask("folder", { id: folder.id, name }));
    };
    input.addEventListener("blur", () => finish(true));
    input.addEventListener("keydown", e => {
        if (e.key === "Enter") finish(true);
        if (e.key === "Escape") finish(false);
    });
}

$("reset-folders").addEventListener("click", () => act("Newest folders first again.", () => ask("order", { ids: null })));

document.addEventListener("dragend", () => { dragged = null; });


/* ---- editor ---- */

function oddLetters(text) {
    return [...new Set(text.match(FONT) || [])].join(" ");
}

function fontWarning(letters) {
    return `Your font does not have ${letters}, so another font draws it on the site. Your text is not changed.`;
}

function valueOf(photo, field) {
    if (field === "folder") return photo.folder ? folderOf(photo).name : "";
    return photo[field] || "";
}

function renderEditor() {
    const photos = picked();
    editor.hidden = !photos.length;
    $("no-selection").hidden = photos.length > 0;
    if (!photos.length) return;

    const one = photos.length === 1 ? photos[0] : null;
    $("editor-title").textContent = one ? nameOf(one) : `${photos.length} photos selected`;
    $("editor-image").hidden = !one;
    if (one) $("editor-image").src = `/web/${one.id}-medium.webp`;
    $("title-field").hidden = !one;

    for (const field of FIELDS) {
        const values = new Set(photos.map(p => valueOf(p, field)));
        const input = editor.elements[field];
        input.value = values.size === 1 ? [...values][0] : "";
        input.dataset.saved = input.value;
        input.placeholder = values.size > 1 ? "(different values)" : field === "date" ? "2026-01-19, 2026-01 or 2026" : "";
    }
    const lists = { places: "place", dates: "date", cameras: "camera", films: "film" };
    for (const [id, field] of Object.entries(lists)) fillList(id, allPhotos().map(p => p[field]));
    fillList("folder-names", state.folders.map(f => f.name));

    const dated = photos.filter(p => p.exifDate && p.exifDate !== p.date);
    $("use-date").hidden = !dated.length || photos.every(p => p.date);
    $("use-date").textContent = one ? `Use ${one.exifDate}, the date in the file (for film it is the scan)` : "Use the date in each file (for film it is the scan)";

    const odd = oddLetters(photos.map(p => ["title", "place", "camera", "film"].map(f => p[f] || "").join("")).join("") + photos.map(p => folderOf(p).name).join(""));
    $("font-warning").hidden = !odd;
    $("font-warning").textContent = odd && fontWarning(odd);

    $("make-published").hidden = photos.every(p => p.published);
    $("make-draft").hidden = !photos.some(p => p.published);
    $("cover").hidden = !one || !one.published || !one.folder;
    if (one && !$("cover").hidden) {
        const chosen = folderOf(one).handCovers && folderOf(one).covers.includes(one.id);
        $("cover").textContent = folderOf(one).covers[0] === one.id && chosen ? "Already the first cover" : "Use as first cover";
        $("cover").disabled = folderOf(one).covers[0] === one.id && chosen;
    }

    const sent = photos.filter(p => p.original).length;
    $("original-state").textContent = one
        ? (sent ? `Original on R2: ${one.original}` : "Original not sent")
            + (!sent && state.r2Missing.length ? ". R2 is not set up yet, see docs/photos.md" : "")
        : `Originals sent: ${sent} of ${photos.length}`;
    $("send").hidden = state.r2Missing.length > 0 || !photos.some(p => p.published && !p.original && p.hasFile);
    $("unsend").hidden = state.r2Missing.length > 0 || !sent;
}

function fillList(id, values) {
    $(id).replaceChildren(...[...new Set(values.filter(Boolean))].sort().map(value => {
        const option = el("option");
        option.value = value;
        return option;
    }));
}

editor.addEventListener("submit", e => e.preventDefault());
editor.addEventListener("change", e => {
    const input = e.target;
    if (!FIELDS.includes(input.name) || input.value === input.dataset.saved) return;
    const ids = picked().map(p => p.id);
    act("Saved.", () => ask("edit", { ids, fields: { [input.name]: input.value } }));
});

$("use-date").addEventListener("click", () => {
    const photos = picked().filter(p => p.exifDate && !p.date);
    act("Saved.", async () => {
        for (const p of photos) await ask("edit", { ids: [p.id], fields: { date: p.exifDate } });
    });
});

async function setStatus(published) {
    const answer = await act(published ? "Ready. Press Publish to send it to the site." : "Back to draft. Press Publish to take it off the site.", async () => {
        const result = await ask("status", { ids: [...selected], published });
        selected = new Set(result.ids);
        return result;
    });
    return answer;
}
$("make-published").addEventListener("click", () => setStatus(true));
$("make-draft").addEventListener("click", () => setStatus(false));

// Press it on three photos, the last one ends up on top.
$("cover").addEventListener("click", () => {
    const [photo] = picked();
    const folder = folderOf(photo);
    const covers = [photo.id, ...folder.covers.filter(id => id !== photo.id)].slice(0, 3);
    act("It is on top of the pile now.", () => ask("folder", { id: folder.id, covers }));
});

$("delete").addEventListener("click", async () => {
    const photos = picked();
    const yes = await confirmWith({
        title: `Delete ${plural(photos.length, "photo")}?`,
        text: "The files go to photos-library/trash/ on this computer.",
        list: photos.map(nameOf),
        yes: "Delete",
    });
    if (!yes) return;
    const answer = await act("Deleted.", () => ask("delete", { ids: photos.map(p => p.id) }));
    if (answer && answer.keys.length) await removeFromR2(answer.keys);
});

async function removeFromR2(keys) {
    const yes = await confirmWith({
        title: "Delete from R2 too?",
        text: "People will not be able to download the original any more. This can't be undone on R2.",
        list: keys,
        yes: "Delete from R2",
    });
    if (yes) await act("Deleted from R2.", async () => { for (const key of keys) await ask("unsend", { key }); });
}

async function sendOriginals(photos) {
    await act(`${plural(photos.length, "original")} sent. Press Publish to show the download link.`, async () => {
        for (const [i, photo] of photos.entries()) {
            say(`Sending ${i + 1} of ${photos.length}: ${nameOf(photo)}`);
            await ask("send", { id: photo.id });
        }
    });
}
const sendable = photos => photos.filter(p => p.published && !p.original && p.hasFile);
$("send").addEventListener("click", () => sendOriginals(sendable(picked())));
$("send-all").addEventListener("click", () => sendOriginals(sendable(allPhotos())));
$("unsend").addEventListener("click", () => removeFromR2(picked().map(p => p.original).filter(Boolean)));


/* ---- adding photos ---- */

function upload(file, line) {
    const bar = el("progress");
    const note = el("span", "", "waiting");
    bar.max = 1;
    bar.value = 0;
    line.append(bar, note);
    return () => new Promise(resolve => {
        const request = new XMLHttpRequest();
        const finish = (error, id) => {
            bar.remove();
            note.textContent = error || "added as a draft";
            note.classList.toggle("error", Boolean(error));
            resolve(id);
        };
        request.open("POST", `/api/upload?name=${encodeURIComponent(file.name)}`);
        request.upload.addEventListener("progress", e => {
            bar.value = e.loaded / e.total;
            note.textContent = e.loaded === e.total ? "making the light versions" : "copying";
        });
        request.addEventListener("load", () => {
            let answer = {};
            try { answer = JSON.parse(request.responseText); } catch { /* shown below */ }
            finish(request.status === 200 ? "" : answer.error || "This photo could not be added.", answer.id);
        });
        request.addEventListener("error", () => finish("The admin stopped answering."));
        request.send(file);
    });
}

let uploading = Promise.resolve();
function addFiles(files) {
    if (!files.length) return;
    const tasks = files.map(file => {
        const line = el("li", "", file.name);
        $("uploads").append(line);
        return upload(file, line);
    });
    uploading = uploading.then(async () => {
        const added = [];
        for (const task of tasks) {
            const id = await task();
            if (id) added.push(id);
        }
        if (added.length) selected = new Set(added);
        await refresh();
        say(`${added.length} of ${plural(files.length, "photo")} added.`, added.length < files.length);
    }).catch(error => say(error.message, true));
}

$("add").addEventListener("click", () => $("files").click());
$("files").addEventListener("change", () => { addFiles([...$("files").files]); $("files").value = ""; });

const hasFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes("Files");
document.addEventListener("dragover", e => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    document.body.classList.add("dropping");
});
document.addEventListener("dragleave", e => { if (!e.relatedTarget) document.body.classList.remove("dropping"); });
document.addEventListener("drop", e => {
    document.body.classList.remove("dropping");
    if (!hasFiles(e)) return;
    e.preventDefault();
    $("uploads").replaceChildren();
    addFiles([...e.dataTransfer.files]);
});


/* ---- publishing ---- */

$("publish").addEventListener("click", async () => {
    let changes;
    try {
        changes = await ask("changes", {});
    } catch (error) {
        say(error.message, true);
        return;
    }
    if (!changes.lines.length && !changes.waiting.length) {
        say("Nothing new to publish.");
        return;
    }
    const notes = [`It goes to the branch ${changes.branch || "(none)"} on GitHub.`];
    if (changes.branch !== "main") notes.push("This is not main, so the site itself will not change yet.");
    const older = changes.waiting.length ? ["These commits are not on GitHub yet and go with it:", ...changes.waiting] : [];
    const answer = await confirmWith({
        title: "Publish?",
        text: notes.join("\n"),
        list: [...changes.lines, ...older],
        yes: "Publish",
        input: changes.lines.length ? changes.message : undefined,
    });
    if (!answer) return;
    $("publish").disabled = true;
    const done = await act("", () => ask("publish", { message: answer.input, token: changes.token }));
    $("publish").disabled = false;
    if (done) say(`Published on ${done.branch}: ${done.commit}${done.branch === "main" ? "\nThe site updates in a minute or two." : ""}`);
});

refresh().catch(error => say(error.message, true));
