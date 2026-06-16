/* ----------------------------- API helpers ----------------------------- */
const api = {
  async get(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error((await r.json()).error || r.statusText);
    return r.json();
  },
  async send(method, url, body) {
    const r = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) throw new Error((await r.json()).error || r.statusText);
    return r.status === 204 ? null : r.json();
  },
};

/* ------------------------------- State ---------------------------------- */
const state = {
  notebooks: [],
  notes: [],
  activeNotebookId: null, // null = all notes
  activeNoteId: null,
  search: "",
};

let quill;
let saveTimer = null;

/* ------------------------------- Elements ------------------------------- */
const el = {
  notebookList: document.getElementById("notebookList"),
  newNotebookForm: document.getElementById("newNotebookForm"),
  newNotebookInput: document.getElementById("newNotebookInput"),
  newNoteBtn: document.getElementById("newNoteBtn"),
  currentNotebookName: document.getElementById("currentNotebookName"),
  searchInput: document.getElementById("searchInput"),
  noteList: document.getElementById("noteList"),
  emptyState: document.getElementById("emptyState"),
  editorWrap: document.getElementById("editorWrap"),
  titleInput: document.getElementById("titleInput"),
  saveState: document.getElementById("saveState"),
  pinBtn: document.getElementById("pinBtn"),
  deleteBtn: document.getElementById("deleteBtn"),
};

/* ------------------------------- Rendering ------------------------------ */
function renderNotebooks() {
  el.notebookList.innerHTML = "";

  const allItem = document.createElement("div");
  allItem.className = "notebook-item" + (state.activeNotebookId === null ? " active" : "");
  allItem.innerHTML = `<span>📚 모든 노트</span>`;
  allItem.onclick = () => selectNotebook(null);
  el.notebookList.appendChild(allItem);

  for (const nb of state.notebooks) {
    const item = document.createElement("div");
    item.className =
      "notebook-item" + (state.activeNotebookId === nb.id ? " active" : "");
    item.innerHTML = `
      <span>📖 ${escapeHtml(nb.name)}</span>
      <span class="count">${nb.note_count}</span>
      <button class="del" title="삭제">✕</button>`;
    item.querySelector("span").onclick = () => selectNotebook(nb.id);
    item.onclick = (e) => {
      if (!e.target.classList.contains("del")) selectNotebook(nb.id);
    };
    item.querySelector(".del").onclick = async (e) => {
      e.stopPropagation();
      if (!confirm(`'${nb.name}' 노트북과 안의 노트를 모두 삭제할까요?`)) return;
      await api.send("DELETE", `/api/notebooks/${nb.id}`);
      if (state.activeNotebookId === nb.id) state.activeNotebookId = null;
      await loadNotebooks();
      await loadNotes();
    };
    el.notebookList.appendChild(item);
  }
}

function renderNoteList() {
  el.noteList.innerHTML = "";
  if (!state.notes.length) {
    el.noteList.innerHTML = `<li class="note-item" style="color:var(--muted)">노트가 없습니다.</li>`;
    return;
  }
  for (const note of state.notes) {
    const li = document.createElement("li");
    li.className = "note-item" + (state.activeNoteId === note.id ? " active" : "");
    li.innerHTML = `
      <div class="note-title">${note.is_pinned ? '<span class="pin">★</span> ' : ""}${
      escapeHtml(note.title) || "제목 없음"
    }</div>
      <div class="note-preview">${escapeHtml(stripHtml(note.content)) || "내용 없음"}</div>
      <div class="note-date">${formatDate(note.updated_at)}</div>`;
    li.onclick = () => selectNote(note.id);
    el.noteList.appendChild(li);
  }
}

function renderEditor() {
  const note = state.notes.find((n) => n.id === state.activeNoteId);
  if (!note) {
    el.editorWrap.classList.add("hidden");
    el.emptyState.classList.remove("hidden");
    return;
  }
  el.emptyState.classList.add("hidden");
  el.editorWrap.classList.remove("hidden");
  el.titleInput.value = note.title;
  quill.root.innerHTML = note.content || "";
  el.pinBtn.textContent = note.is_pinned ? "★" : "☆";
  el.pinBtn.classList.toggle("active", !!note.is_pinned);
}

/* ------------------------------- Actions -------------------------------- */
async function loadNotebooks() {
  state.notebooks = await api.get("/api/notebooks");
  renderNotebooks();
}

async function loadNotes() {
  const params = new URLSearchParams();
  if (state.activeNotebookId) params.set("notebook", state.activeNotebookId);
  if (state.search) params.set("q", state.search);
  state.notes = await api.get("/api/notes?" + params.toString());
  el.currentNotebookName.textContent =
    state.activeNotebookId === null
      ? "모든 노트"
      : state.notebooks.find((n) => n.id === state.activeNotebookId)?.name || "노트";
  renderNoteList();
  // Keep editor in sync (selected note may have vanished).
  if (!state.notes.find((n) => n.id === state.activeNoteId)) {
    state.activeNoteId = null;
  }
  renderEditor();
}

function selectNotebook(id) {
  state.activeNotebookId = id;
  state.activeNoteId = null;
  renderNotebooks();
  loadNotes();
}

async function selectNote(id) {
  flushSave(); // persist any pending edits before switching
  state.activeNoteId = id;
  renderNoteList();
  renderEditor();
}

async function createNote() {
  const note = await api.send("POST", "/api/notes", {
    notebook_id: state.activeNotebookId,
    title: "",
    content: "",
  });
  await loadNotebooks();
  await loadNotes();
  await selectNote(note.id);
  el.titleInput.focus();
}

async function deleteActiveNote() {
  if (!state.activeNoteId) return;
  if (!confirm("이 노트를 삭제할까요?")) return;
  await api.send("DELETE", `/api/notes/${state.activeNoteId}`);
  state.activeNoteId = null;
  await loadNotebooks();
  await loadNotes();
}

async function togglePin() {
  const note = state.notes.find((n) => n.id === state.activeNoteId);
  if (!note) return;
  await api.send("PATCH", `/api/notes/${note.id}`, { is_pinned: note.is_pinned ? 0 : 1 });
  await loadNotes();
}

/* ----------------------------- Autosave --------------------------------- */
function scheduleSave() {
  if (!state.activeNoteId) return;
  el.saveState.textContent = "편집 중…";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 700);
}

async function flushSave() {
  clearTimeout(saveTimer);
  if (!state.activeNoteId) return;
  const note = state.notes.find((n) => n.id === state.activeNoteId);
  if (!note) return;
  const title = el.titleInput.value;
  const content = quill.root.innerHTML;
  if (title === note.title && content === note.content) return;
  const updated = await api.send("PATCH", `/api/notes/${note.id}`, { title, content });
  Object.assign(note, updated);
  el.saveState.textContent = "저장됨 ✓";
  renderNoteList();
}

/* -------------------------------- Utils --------------------------------- */
function escapeHtml(s = "") {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}
function stripHtml(html = "") {
  const tmp = document.createElement("div");
  tmp.innerHTML = html;
  return (tmp.textContent || "").trim();
}
function formatDate(iso) {
  if (!iso) return "";
  // SQLite datetime('now') is UTC without timezone marker — treat as UTC.
  const d = new Date(iso.replace(" ", "T") + "Z");
  return d.toLocaleString("ko-KR", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/* ------------------------------- Wire up -------------------------------- */
function init() {
  quill = new Quill("#editor", {
    theme: "snow",
    placeholder: "여기에 메모를 작성하세요…",
    modules: {
      toolbar: [
        [{ header: [1, 2, 3, false] }],
        ["bold", "italic", "underline", "strike"],
        [{ list: "ordered" }, { list: "bullet" }],
        [{ color: [] }, { background: [] }],
        ["blockquote", "code-block", "link"],
        ["clean"],
      ],
    },
  });

  quill.on("text-change", scheduleSave);
  el.titleInput.addEventListener("input", scheduleSave);

  el.newNoteBtn.onclick = createNote;
  el.deleteBtn.onclick = deleteActiveNote;
  el.pinBtn.onclick = togglePin;

  el.newNotebookForm.onsubmit = async (e) => {
    e.preventDefault();
    const name = el.newNotebookInput.value.trim();
    if (!name) return;
    await api.send("POST", "/api/notebooks", { name });
    el.newNotebookInput.value = "";
    await loadNotebooks();
  };

  let searchTimer;
  el.searchInput.addEventListener("input", (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.search = e.target.value.trim();
      loadNotes();
    }, 250);
  });

  // Save before the tab closes.
  window.addEventListener("beforeunload", flushSave);

  loadNotebooks().then(loadNotes);
}

init();
