/**
 * localStorage 기반 학습 기록 및 설정 관리
 */
window.AppStorage = (function () {
  const KEY = "stanbyme_apnews_state_v1";

  const defaults = {
    theme: "dark",
    fontSize: "md",
    speed: 1,
    dictMode: "chip",
    langMode: "both",
    lastUid: null,
    doneUids: {},      // { [uid]: true }
    bookmarks: {},     // { [uid]: { uid, title, date, thumbnail } }
    scores: {},        // { [uid]: { correct, total } }
    vocab: {},         // { [termLower]: { term, meaning, status: 'known'|'learning', uid, title } }
  };

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return structuredClone(defaults);
      const parsed = JSON.parse(raw);
      return {
        ...structuredClone(defaults),
        ...parsed,
        doneUids: parsed.doneUids || {},
        bookmarks: parsed.bookmarks || {},
        scores: parsed.scores || {},
        vocab: parsed.vocab || {},
      };
    } catch {
      return structuredClone(defaults);
    }
  }

  let state = load();

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }

  return {
    getState() {
      return state;
    },
    setSetting(k, v) {
      state[k] = v;
      save();
    },
    isDone(uid) {
      return !!state.doneUids[String(uid)];
    },
    toggleDone(uid) {
      const k = String(uid);
      if (state.doneUids[k]) delete state.doneUids[k];
      else state.doneUids[k] = true;
      save();
      return !!state.doneUids[k];
    },
    setDone(uid, val) {
      const k = String(uid);
      if (val) state.doneUids[k] = true;
      else delete state.doneUids[k];
      save();
    },
    isBookmarked(uid) {
      return !!state.bookmarks[String(uid)];
    },
    toggleBookmark(item) {
      const k = String(item.uid);
      if (state.bookmarks[k]) {
        delete state.bookmarks[k];
        save();
        return false;
      }
      state.bookmarks[k] = {
        uid: item.uid,
        title: item.title,
        date: item.date || "",
        thumbnail: item.thumbnail || "",
      };
      save();
      return true;
    },
    setScore(uid, correct, total) {
      state.scores[String(uid)] = { correct, total, updatedAt: Date.now() };
      save();
    },
    getScore(uid) {
      return state.scores[String(uid)] || null;
    },
    getVocabStatus(term) {
      const k = String(term || "").toLowerCase();
      return state.vocab[k]?.status || null;
    },
    setVocab(expr, status, meta) {
      const k = String(expr.term || "").toLowerCase();
      if (!k) return;
      if (!status) {
        delete state.vocab[k];
      } else {
        state.vocab[k] = {
          term: expr.term,
          meaning: expr.meaning || "",
          status,
          uid: meta?.uid || null,
          title: meta?.title || "",
          updatedAt: Date.now(),
        };
      }
      save();
    },
    getAllVocab() {
      return Object.values(state.vocab).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    },
    getVocabCount() {
      return Object.keys(state.vocab).length;
    },
  };
})();
