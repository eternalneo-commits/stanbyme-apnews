/**
 * 학습 스튜디오 렌더러 (예습 · 받아쓰기 칩/입력 · 해석 · 표현 플래시카드 · 쉐도잉 읽기)
 */
window.AppStudy = (function () {
  let detail = null;
  let dictMode = "chip";
  let langMode = "both";
  let userValues = [];
  let chipOrder = [];
  let activeBlank = 0;
  let checked = false;
  let cardIndex = 0;
  let cardFlipped = false;
  let onToast = () => {};
  let onVocabChanged = () => {};

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function normalize(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/[.,!?;:'"’“”\-]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function init({ toastFn, vocabChangedFn }) {
    onToast = toastFn || onToast;
    onVocabChanged = vocabChangedFn || onVocabChanged;
    dictMode = window.AppStorage.getState().dictMode || "chip";
    langMode = window.AppStorage.getState().langMode || "both";

    document.querySelectorAll(".mode-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === dictMode);
      btn.addEventListener("click", () => {
        dictMode = btn.dataset.mode;
        window.AppStorage.setSetting("dictMode", dictMode);
        document.querySelectorAll(".mode-btn").forEach((b) =>
          b.classList.toggle("active", b.dataset.mode === dictMode)
        );
        renderDictation();
      });
    });

    document.querySelectorAll(".lang-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.lang === langMode);
      btn.addEventListener("click", () => {
        langMode = btn.dataset.lang;
        window.AppStorage.setSetting("langMode", langMode);
        document.querySelectorAll(".lang-btn").forEach((b) =>
          b.classList.toggle("active", b.dataset.lang === langMode)
        );
        renderTranslate();
      });
    });

    document.getElementById("btn-dict-hint").addEventListener("click", giveHint);
    document.getElementById("btn-dict-check").addEventListener("click", checkAnswers);
    document.getElementById("btn-dict-reveal").addEventListener("click", revealAnswers);
    document.getElementById("btn-dict-reset").addEventListener("click", resetDictation);
    document.getElementById("btn-read-toggle-ko").addEventListener("click", (e) => {
      const box = document.getElementById("read-bg-box");
      box.hidden = !box.hidden;
      e.currentTarget.textContent = box.hidden ? "한글 배경 함께 보기" : "한글 배경 숨기기";
    });
  }

  function load(data) {
    detail = data;
    const answers = data.dictation?.answers || [];
    userValues = answers.map(() => "");
    chipOrder = shuffle(answers.map((text, origIdx) => ({ text, origIdx })));
    activeBlank = 0;
    checked = false;
    cardIndex = 0;
    cardFlipped = false;

    renderPrep();
    renderDictation();
    renderTranslate();
    renderVocab();
    renderRead();
  }

  function renderPrep() {
    document.getElementById("prep-thumb").src = detail.thumbnail || "";
    document.getElementById("prep-title").textContent = detail.title || "";
    document.getElementById("prep-background").textContent =
      detail.background || "배경 설명이 없습니다.";
  }

  function renderDictation() {
    if (!detail) return;
    const answers = detail.dictation?.answers || [];
    const template = detail.dictation?.template || "";
    const scriptEl = document.getElementById("dictation-script");
    const chipWrap = document.getElementById("chip-bank-wrap");
    const scoreEl = document.getElementById("dictation-score");

    scoreEl.textContent = `0 / ${answers.length}`;
    if (checked) {
      const ok = answers.filter((a, i) => normalize(userValues[i]) === normalize(a)).length;
      scoreEl.textContent = `${ok} / ${answers.length}`;
    }

    // !1!, !2! ... 위치에 맞춰 슬롯/인풋 생성
    const parts = template.split(/(!\d+!)/g);
    const html = parts
      .map((part) => {
        const m = part.match(/^!(\d+)!$/);
        if (!m) return escapeHtml(part);
        const idx = Number(m[1]) - 1;
        const val = userValues[idx] || "";
        const isCorrect = checked && normalize(val) === normalize(answers[idx]);
        const isWrong = checked && normalize(val) !== normalize(answers[idx]);
        const cls = isCorrect ? "correct" : isWrong ? "wrong" : "";

        if (dictMode === "input") {
          return `<input class="blank-input ${cls}" data-blank="${idx}" type="text" value="${escapeHtml(val)}" placeholder="(${idx + 1})" autocomplete="off" spellcheck="false" />`;
        }
        const activeCls = idx === activeBlank ? "active-slot" : "";
        const filledCls = val ? "filled" : "";
        const display = val ? escapeHtml(val) : `<span class="blank-num">(${idx + 1}) 빈칸</span>`;
        return `<button type="button" class="blank-slot ${activeCls} ${filledCls} ${cls}" data-blank="${idx}">${display}</button>`;
      })
      .join("");

    scriptEl.innerHTML = html;

    if (dictMode === "input") {
      chipWrap.hidden = true;
      scriptEl.querySelectorAll(".blank-input").forEach((inp) => {
        inp.addEventListener("input", (e) => {
          const i = Number(e.target.dataset.blank);
          userValues[i] = e.target.value;
          activeBlank = i;
          checked = false;
          e.target.classList.remove("correct", "wrong");
        });
        inp.addEventListener("focus", (e) => {
          activeBlank = Number(e.target.dataset.blank);
        });
      });
    } else {
      chipWrap.hidden = false;
      scriptEl.querySelectorAll(".blank-slot").forEach((slot) => {
        slot.addEventListener("click", (e) => {
          const i = Number(e.currentTarget.dataset.blank);
          if (activeBlank === i && userValues[i]) {
            // 이미 선택된 채워진 빈칸 다시 터치 -> 비우기
            userValues[i] = "";
            checked = false;
          } else {
            activeBlank = i;
          }
          renderDictation();
        });
      });
      renderChipBank();
    }
  }

  function renderChipBank() {
    const bankEl = document.getElementById("chip-bank");
    const usedSet = new Set(userValues.map((v) => normalize(v)).filter(Boolean));
    bankEl.innerHTML = "";
    chipOrder.forEach((chip) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "answer-chip";
      const used = usedSet.has(normalize(chip.text));
      if (used) btn.classList.add("used");
      btn.textContent = chip.text;
      btn.addEventListener("click", () => {
        const answers = detail.dictation?.answers || [];
        let target = activeBlank;
        if (target < 0 || target >= answers.length || userValues[target]) {
          const nextEmpty = userValues.findIndex((v) => !v);
          target = nextEmpty !== -1 ? nextEmpty : activeBlank;
        }
        userValues[target] = chip.text;
        checked = false;
        // 다음 빈칸 자동 이동
        const nextEmpty = userValues.findIndex((v, idx) => idx > target && !v);
        if (nextEmpty !== -1) activeBlank = nextEmpty;
        else {
          const firstEmpty = userValues.findIndex((v) => !v);
          if (firstEmpty !== -1) activeBlank = firstEmpty;
        }
        renderDictation();
      });
      bankEl.appendChild(btn);
    });
  }

  function giveHint() {
    if (!detail) return;
    const answers = detail.dictation?.answers || [];
    let idx = activeBlank;
    if (idx < 0 || idx >= answers.length) idx = 0;
    const ans = answers[idx] || "";
    const words = ans.split(/\s+/);
    const hint = words.map((w) => w[0] + "•".repeat(Math.max(1, w.length - 1))).join(" ");
    onToast(`힌트 (${idx + 1}번, ${words.length}단어): ${hint}`);
  }

  function checkAnswers() {
    if (!detail) return;
    const answers = detail.dictation?.answers || [];
    checked = true;
    const correct = answers.filter((a, i) => normalize(userValues[i]) === normalize(a)).length;
    window.AppStorage.setScore(detail.uid, correct, answers.length);
    renderDictation();
    if (correct === answers.length && answers.length > 0) {
      onToast(`완벽해요! ${correct}/${answers.length} 정답 🎉`);
    } else {
      onToast(`채점 결과: ${correct} / ${answers.length} 정답`);
    }
  }

  function revealAnswers() {
    if (!detail) return;
    userValues = (detail.dictation?.answers || []).slice();
    checked = true;
    renderDictation();
    onToast("전체 정답을 표시했습니다.");
  }

  function resetDictation() {
    if (!detail) return;
    const answers = detail.dictation?.answers || [];
    userValues = answers.map(() => "");
    chipOrder = shuffle(answers.map((text, origIdx) => ({ text, origIdx })));
    activeBlank = 0;
    checked = false;
    renderDictation();
    onToast("받아쓰기를 초기화했습니다.");
  }

  function renderTranslate() {
    if (!detail) return;
    const listEl = document.getElementById("sentence-list");
    const sentences = detail.sentences || [];
    if (sentences.length === 0) {
      listEl.innerHTML = `<div class="empty-state">문장별 해석 데이터가 없습니다.</div>`;
      return;
    }

    listEl.innerHTML = sentences
      .map((s) => {
        const showEn = langMode === "both" || langMode === "en";
        const showKo = langMode === "both" || langMode === "ko";
        const exprHtml =
          s.expressions && s.expressions.length > 0
            ? `<div class="sentence-exprs">${s.expressions
                .map(
                  (ex) =>
                    `<span class="expr-tag"><strong>${escapeHtml(ex.term)}</strong>${escapeHtml(ex.meaning)}</span>`
                )
                .join("")}</div>`
            : "";
        return `
          <article class="sentence-card">
            ${showEn ? `<p class="sentence-en">${escapeHtml(s.en)}</p>` : ""}
            ${showKo ? `<p class="sentence-ko">${escapeHtml(s.ko)}</p>` : ""}
            ${exprHtml}
          </article>`;
      })
      .join("");
  }

  function renderVocab() {
    if (!detail) return;
    const exprs = detail.expressions || [];
    const flashEl = document.getElementById("flashcard-area");
    const gridEl = document.getElementById("expr-grid");
    const progEl = document.getElementById("expr-progress");

    const knownCount = exprs.filter(
      (ex) => window.AppStorage.getVocabStatus(ex.term) === "known"
    ).length;
    progEl.textContent = `${knownCount} / ${exprs.length} 암기`;

    if (exprs.length === 0) {
      flashEl.innerHTML = "";
      gridEl.innerHTML = `<div class="empty-state">추출된 핵심 표현이 없습니다.</div>`;
      return;
    }

    const cur = exprs[cardIndex % exprs.length];
    const curStatus = window.AppStorage.getVocabStatus(cur.term);
    flashEl.innerHTML = `
      <div class="flashcard" id="active-flashcard">
        <span class="meta-chip muted">${(cardIndex % exprs.length) + 1} / ${exprs.length}</span>
        <div class="flashcard-term">${escapeHtml(cur.term)}</div>
        ${
          cardFlipped
            ? `<div class="flashcard-meaning">${escapeHtml(cur.meaning || "(뜻 없음)")}</div>`
            : `<div class="flashcard-hint">카드를 터치하면 뜻이 보입니다</div>`
        }
      </div>
      <div class="flashcard-controls">
        <button class="pill-btn" id="fc-prev">← 이전</button>
        <button class="pill-btn warning ${curStatus === "learning" ? "active" : ""}" id="fc-learning">다시 보기</button>
        <button class="pill-btn success-outline ${curStatus === "known" ? "active" : ""}" id="fc-known">✓ 외웠어요</button>
        <button class="pill-btn" id="fc-next">다음 →</button>
      </div>
    `;

    document.getElementById("active-flashcard").addEventListener("click", () => {
      cardFlipped = !cardFlipped;
      renderVocab();
    });
    document.getElementById("fc-prev").addEventListener("click", () => {
      cardIndex = (cardIndex - 1 + exprs.length) % exprs.length;
      cardFlipped = false;
      renderVocab();
    });
    document.getElementById("fc-next").addEventListener("click", () => {
      cardIndex = (cardIndex + 1) % exprs.length;
      cardFlipped = false;
      renderVocab();
    });
    document.getElementById("fc-known").addEventListener("click", () => {
      window.AppStorage.setVocab(cur, "known", { uid: detail.uid, title: detail.title });
      onVocabChanged();
      cardIndex = (cardIndex + 1) % exprs.length;
      cardFlipped = false;
      renderVocab();
    });
    document.getElementById("fc-learning").addEventListener("click", () => {
      window.AppStorage.setVocab(cur, "learning", { uid: detail.uid, title: detail.title });
      onVocabChanged();
      onToast("복습장에 '다시 보기'로 저장했습니다.");
      renderVocab();
    });

    gridEl.innerHTML = "";
    exprs.forEach((ex) => {
      const st = window.AppStorage.getVocabStatus(ex.term);
      const card = document.createElement("div");
      card.className = `expr-card ${st === "known" ? "known" : ""}`;
      card.innerHTML = `
        <div class="expr-card-term">${escapeHtml(ex.term)}</div>
        <div class="expr-card-meaning">${escapeHtml(ex.meaning)}</div>
        <div class="expr-card-footer">
          <button class="pill-btn small warning ${st === "learning" ? "active" : ""}" data-act="learning">다시 보기</button>
          <button class="pill-btn small success-outline ${st === "known" ? "active" : ""}" data-act="known">✓ 외움</button>
        </div>
      `;
      card.querySelector('[data-act="learning"]').addEventListener("click", () => {
        const next = st === "learning" ? null : "learning";
        window.AppStorage.setVocab(ex, next, { uid: detail.uid, title: detail.title });
        onVocabChanged();
        renderVocab();
      });
      card.querySelector('[data-act="known"]').addEventListener("click", () => {
        const next = st === "known" ? null : "known";
        window.AppStorage.setVocab(ex, next, { uid: detail.uid, title: detail.title });
        onVocabChanged();
        renderVocab();
      });
      gridEl.appendChild(card);
    });
  }

  function renderRead() {
    if (!detail) return;
    document.getElementById("read-script").textContent =
      detail.fullScript || detail.dictation?.template || "";
    const bgBox = document.getElementById("read-bg-box");
    bgBox.textContent = detail.background || "";
    bgBox.hidden = true;
    document.getElementById("btn-read-toggle-ko").textContent = "한글 배경 함께 보기";
  }

  return { init, load, renderVocab };
})();
