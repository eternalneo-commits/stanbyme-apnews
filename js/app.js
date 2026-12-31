/**
 * StanbyME AP News 메인 앱 컨트롤러
 */
(function () {
  let currentView = "home";
  let currentPage = 1;
  let totalPages = 1;
  let totalCount = 0;
  let currentItems = [];
  let todayItem = null;
  let currentFilter = "all";
  let currentVocabFilter = "all";
  let activeDetail = null;
  let toastTimer = null;

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
  }

  function updateVocabBadge() {
    document.getElementById("vocab-count-badge").textContent = String(
      window.AppStorage.getVocabCount()
    );
  }

  function exitWebOSApp() {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: "STANBYME_EXIT" }, "*");
    }
    if (window.webOSSystem && typeof window.webOSSystem.platformBack === "function") {
      window.webOSSystem.platformBack();
    } else if (window.PalmSystem && typeof window.PalmSystem.platformBack === "function") {
      window.PalmSystem.platformBack();
    } else {
      window.close();
    }
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    document.getElementById("btn-theme").textContent = theme === "dark" ? "☀️" : "🌙";
    window.AppStorage.setSetting("theme", theme);
  }

  function applyFont(size) {
    document.documentElement.setAttribute("data-font", size);
    const label = size === "md" ? "Aa" : size === "lg" ? "Aa+" : "Aa++";
    document.getElementById("btn-font").textContent = label;
    window.AppStorage.setSetting("fontSize", size);
  }

  function switchView(view) {
    currentView = view;
    document.getElementById("view-home").hidden = view !== "home";
    document.getElementById("view-study").hidden = view !== "study";
    document.getElementById("view-vocab").hidden = view !== "vocab";
    document.getElementById("topbar-study-info").hidden = view !== "study";
    if (view === "vocab") renderVocabNotebook();
    if (view === "home") renderList();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function loadPage(page = 1, { force = false } = {}) {
    const gridEl = document.getElementById("news-grid");
    const heroEl = document.getElementById("hero-container");
    document.getElementById("sync-status").textContent = "불러오는 중...";

    try {
      const data = await window.AppAPI.fetchList(page, { force });
      currentPage = data.page || page;
      totalPages = data.totalPages || 1;
      totalCount = data.totalCount || 0;
      currentItems = data.items || [];

      if (currentPage === 1 && currentItems.length > 0) {
        todayItem = currentItems[0];
        renderHero(todayItem);
      }

      document.getElementById("count-all").textContent = String(totalCount || currentItems.length);
      document.getElementById("header-subtitle").textContent =
        `공개 ${totalCount}개 실시간 연동`;
      document.getElementById("input-jump-page").max = String(totalPages);
      document.getElementById("input-jump-page").placeholder = String(currentPage);

      const now = new Date();
      document.getElementById("sync-status").textContent =
        `${currentPage}/${totalPages} 페이지 · ${now.getHours()}:${String(now.getMinutes()).padStart(2, "0")} 갱신`;

      renderList();
      renderPagination();
    } catch (err) {
      if (!todayItem) {
        heroEl.innerHTML = `<span>목록을 불러오지 못했습니다: ${escapeHtml(err.message)}</span>`;
      }
      gridEl.innerHTML = `<div class="empty-state">실시간 조회 실패: ${escapeHtml(err.message)}<br/><br/><button class="pill-btn primary" onclick="location.reload()">다시 시도</button></div>`;
      document.getElementById("sync-status").textContent = "오류";
    }
  }

  function renderHero(item) {
    const heroEl = document.getElementById("hero-container");
    heroEl.className = "hero-card";
    const done = window.AppStorage.isDone(item.uid);
    const lastUid = window.AppStorage.getState().lastUid;

    heroEl.innerHTML = `
      <img class="hero-thumb" src="${escapeHtml(item.thumbnail)}" alt="${escapeHtml(item.title)}" />
      <div class="hero-body">
        <div class="hero-badges">
          <span class="badge-today">오늘의 AP 뉴스</span>
          <span class="meta-chip">${escapeHtml(item.date || "")}</span>
          <span class="meta-chip muted">#${item.number || item.uid}</span>
          ${done ? `<span class="meta-chip done">✓ 학습 완료</span>` : ""}
        </div>
        <h1 class="hero-title">${escapeHtml(item.title)}</h1>
        <div class="hero-actions">
          <button id="hero-start-btn" class="primary-btn">▶ 바로 학습하기</button>
          ${
            lastUid && Number(lastUid) !== Number(item.uid)
              ? `<button id="hero-resume-btn" class="secondary-btn">이어서 학습 (#${lastUid})</button>`
              : ""
          }
        </div>
      </div>
    `;

    document.getElementById("hero-start-btn").addEventListener("click", () => openStudy(item));
    const resumeBtn = document.getElementById("hero-resume-btn");
    if (resumeBtn) {
      resumeBtn.addEventListener("click", () => openStudy({ uid: lastUid, title: `AP News #${lastUid}` }));
    }
  }

  function getFilteredItems() {
    if (currentFilter === "bookmark") {
      return Object.values(window.AppStorage.getState().bookmarks).sort(
        (a, b) => Number(b.uid) - Number(a.uid)
      );
    }
    if (currentFilter === "done") {
      return currentItems.filter((it) => window.AppStorage.isDone(it.uid));
    }
    if (currentFilter === "todo") {
      return currentItems.filter((it) => !window.AppStorage.isDone(it.uid));
    }
    return currentItems;
  }

  function renderList() {
    const gridEl = document.getElementById("news-grid");
    const items = getFilteredItems();

    if (items.length === 0) {
      gridEl.innerHTML = `<div class="empty-state">조건에 맞는 뉴스가 없습니다.</div>`;
      return;
    }

    gridEl.innerHTML = "";
    items.forEach((item) => {
      const done = window.AppStorage.isDone(item.uid);
      const bm = window.AppStorage.isBookmarked(item.uid);
      const score = window.AppStorage.getScore(item.uid);

      const card = document.createElement("button");
      card.type = "button";
      card.className = "news-card";
      card.innerHTML = `
        <div class="news-card-img-wrap">
          <img class="news-card-img" src="${escapeHtml(item.thumbnail)}" alt="" loading="lazy" />
          <span class="news-card-num">#${item.number || item.uid}</span>
          <div class="news-card-badges">
            ${done ? `<span class="card-pill">완료</span>` : ""}
            ${bm ? `<span class="card-pill bm">★</span>` : ""}
          </div>
        </div>
        <div class="news-card-body">
          <div class="news-card-title">${escapeHtml(item.title)}</div>
          <div class="news-card-meta">
            <span>${escapeHtml(item.date || "")}</span>
            <span>${score ? `받아쓰기 ${score.correct}/${score.total}` : item.views ? `조회 ${item.views}` : ""}</span>
          </div>
        </div>
      `;
      card.addEventListener("click", () => openStudy(item));
      gridEl.appendChild(card);
    });
  }

  function renderPagination() {
    const nav = document.getElementById("pagination");
    if (currentFilter === "bookmark") {
      nav.innerHTML = "";
      return;
    }
    nav.innerHTML = "";

    const addBtn = (label, target, disabled = false, active = false) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `page-btn ${active ? "active" : ""}`;
      b.textContent = label;
      b.disabled = disabled;
      b.addEventListener("click", () => {
        if (!disabled && target !== currentPage) loadPage(target);
      });
      nav.appendChild(b);
    };

    addBtn("«", 1, currentPage <= 1);
    addBtn("‹", Math.max(1, currentPage - 1), currentPage <= 1);

    const start = Math.max(1, currentPage - 3);
    const end = Math.min(totalPages, start + 6);
    for (let p = start; p <= end; p++) {
      addBtn(String(p), p, false, p === currentPage);
    }

    addBtn("›", Math.min(totalPages, currentPage + 1), currentPage >= totalPages);
    addBtn("»", totalPages, currentPage >= totalPages);
  }

  async function openStudy(item) {
    switchView("study");
    window.AppStorage.setSetting("lastUid", item.uid);

    document.getElementById("study-header-title").textContent = item.title || "";
    document.getElementById("study-badge-date").textContent = item.date || "";
    document.getElementById("study-badge-uid").textContent = `UID ${item.uid}`;
    document.getElementById("study-loading").hidden = false;
    document.getElementById("study-content").hidden = true;
    document.getElementById("study-error").hidden = true;

    updateStudyActionButtons(item);
    switchStudyTab("prep");

    try {
      const detail = await window.AppAPI.fetchDetail(item.uid);
      activeDetail = { ...item, ...detail };
      document.getElementById("study-header-title").textContent = activeDetail.title;
      document.getElementById("study-badge-date").textContent = activeDetail.date || item.date || "";
      updateStudyActionButtons(activeDetail);

      window.AppStudy.load(activeDetail);
      window.AppPlayer.loadTrack(activeDetail.title, activeDetail.mp3);

      document.getElementById("study-loading").hidden = true;
      document.getElementById("study-content").hidden = false;
    } catch (err) {
      document.getElementById("study-loading").hidden = true;
      const errEl = document.getElementById("study-error");
      errEl.textContent = `불러오기 실패: ${err.message}`;
      errEl.hidden = false;
    }
  }

  function updateStudyActionButtons(item) {
    const bmBtn = document.getElementById("btn-bookmark");
    const doneBtn = document.getElementById("btn-mark-done");
    const isBm = window.AppStorage.isBookmarked(item.uid);
    const isDone = window.AppStorage.isDone(item.uid);

    bmBtn.textContent = isBm ? "★ 북마크됨" : "☆ 북마크";
    bmBtn.classList.toggle("warning", true);
    bmBtn.classList.toggle("active", isBm);

    doneBtn.textContent = isDone ? "✓ 학습 완료됨" : "✓ 학습 완료";
    doneBtn.classList.toggle("active", isDone);
  }

  function switchStudyTab(tabName) {
    document.querySelectorAll(".study-tab").forEach((b) =>
      b.classList.toggle("active", b.dataset.tab === tabName)
    );
    document.querySelectorAll(".tab-panel").forEach((p) =>
      p.classList.toggle("active", p.dataset.panel === tabName)
    );
  }

  function renderVocabNotebook() {
    const gridEl = document.getElementById("vocab-notebook-grid");
    let items = window.AppStorage.getAllVocab();
    if (currentVocabFilter !== "all") {
      items = items.filter((v) => v.status === currentVocabFilter);
    }

    if (items.length === 0) {
      gridEl.innerHTML = `<div class="empty-state">저장된 표현이 없습니다. 뉴스 학습의 '4. 표현 익히기'에서 카드를 체크해 보세요!</div>`;
      return;
    }

    gridEl.innerHTML = "";
    items.forEach((v) => {
      const card = document.createElement("div");
      card.className = `expr-card ${v.status === "known" ? "known" : ""}`;
      card.innerHTML = `
        <div class="expr-card-term">${escapeHtml(v.term)}</div>
        <div class="expr-card-meaning">${escapeHtml(v.meaning)}</div>
        <div class="meta-chip muted" style="align-self:flex-start; font-size:12px;">${escapeHtml(v.title || (v.uid ? `UID ${v.uid}` : ""))}</div>
        <div class="expr-card-footer">
          <button class="pill-btn small ${v.status === "known" ? "success-outline active" : "warning active"}" data-act="toggle">
            ${v.status === "known" ? "✓ 외움" : "다시 보기"}
          </button>
          <button class="pill-btn small" data-act="del">삭제</button>
        </div>
      `;
      card.querySelector('[data-act="toggle"]').addEventListener("click", () => {
        const next = v.status === "known" ? "learning" : "known";
        window.AppStorage.setVocab(v, next, { uid: v.uid, title: v.title });
        updateVocabBadge();
        renderVocabNotebook();
      });
      card.querySelector('[data-act="del"]').addEventListener("click", () => {
        window.AppStorage.setVocab(v, null);
        updateVocabBadge();
        renderVocabNotebook();
      });
      gridEl.appendChild(card);
    });
  }

  function bindEvents() {
    document.getElementById("btn-home").addEventListener("click", () => switchView("home"));
    document.getElementById("btn-back-list").addEventListener("click", () => switchView("home"));
    document.getElementById("btn-vocab").addEventListener("click", () => switchView("vocab"));
    document.getElementById("btn-exit").addEventListener("click", exitWebOSApp);

    document.getElementById("btn-theme").addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme");
      applyTheme(cur === "dark" ? "light" : "dark");
    });

    document.getElementById("btn-font").addEventListener("click", () => {
      const order = ["md", "lg", "xl"];
      const cur = document.documentElement.getAttribute("data-font") || "md";
      applyFont(order[(order.indexOf(cur) + 1) % order.length]);
    });

    document.getElementById("btn-refresh").addEventListener("click", () => {
      window.AppAPI.clearCache();
      loadPage(1, { force: true });
      showToast("최신 뉴스를 다시 불러옵니다.");
    });

    document.getElementById("btn-jump-page").addEventListener("click", () => {
      const val = Number(document.getElementById("input-jump-page").value);
      if (val >= 1 && val <= totalPages) loadPage(val);
      else showToast(`1 ~ ${totalPages} 사이 페이지를 입력하세요.`);
    });

    document.querySelectorAll(".filter-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        currentFilter = btn.dataset.filter;
        document.querySelectorAll(".filter-tab").forEach((b) =>
          b.classList.toggle("active", b.dataset.filter === currentFilter)
        );
        renderList();
        renderPagination();
      });
    });

    document.querySelectorAll(".study-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchStudyTab(btn.dataset.tab));
    });

    document.querySelectorAll(".vocab-filter-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        currentVocabFilter = btn.dataset.vfilter;
        document.querySelectorAll(".vocab-filter-btn").forEach((b) =>
          b.classList.toggle("active", b.dataset.vfilter === currentVocabFilter)
        );
        renderVocabNotebook();
      });
    });

    document.getElementById("btn-prep-play").addEventListener("click", () => {
      window.AppPlayer.play();
    });
    document.getElementById("btn-go-dictation").addEventListener("click", () => {
      switchStudyTab("dictation");
    });

    document.getElementById("btn-bookmark").addEventListener("click", () => {
      if (!activeDetail) return;
      const saved = window.AppStorage.toggleBookmark(activeDetail);
      updateStudyActionButtons(activeDetail);
      showToast(saved ? "북마크에 추가했습니다." : "북마크에서 해제했습니다.");
    });

    document.getElementById("btn-mark-done").addEventListener("click", () => {
      if (!activeDetail) return;
      const done = window.AppStorage.toggleDone(activeDetail.uid);
      updateStudyActionButtons(activeDetail);
      if (todayItem && Number(todayItem.uid) === Number(activeDetail.uid)) renderHero(todayItem);
      showToast(done ? "학습 완료로 표시했습니다! ✓" : "학습 완료를 해제했습니다.");
    });

    // webOS 리모컨 Back(461) / ESC
    window.addEventListener("keydown", (e) => {
      if (e.keyCode === 461 || e.key === "Escape") {
        e.preventDefault();
        if (currentView !== "home") {
          switchView("home");
        } else {
          exitWebOSApp();
        }
      }
    });
  }

  function bootstrap() {
    const st = window.AppStorage.getState();
    applyTheme(st.theme || "dark");
    applyFont(st.fontSize || "md");
    updateVocabBadge();

    window.AppPlayer.init({ toastFn: showToast });
    window.AppStudy.init({ toastFn: showToast, vocabChangedFn: updateVocabBadge });
    bindEvents();

    // 앱 실행 시마다 항상 1페이지(오늘 뉴스 + 전체 개수) 실시간 조회
    loadPage(1, { force: true });
  }

  document.addEventListener("DOMContentLoaded", bootstrap);
})();
