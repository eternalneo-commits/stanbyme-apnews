/**
 * 하단 고정 오디오 플레이어 컨트롤러 (배속, ±초 점프, 전체 반복, A-B 구간 반복)
 */
window.AppPlayer = (function () {
  let audio, barEl, titleEl, curEl, durEl, fillEl, trackEl, abRegionEl;
  let btnPlay, btnLoop, btnA, btnB, btnClear;
  let loopAll = false;
  let pointA = null;
  let pointB = null;
  let onToast = () => {};

  function fmt(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function updateAbUI() {
    btnA.classList.toggle("active", pointA !== null);
    btnB.classList.toggle("active", pointB !== null);
    btnA.textContent = pointA !== null ? `A ${fmt(pointA)}` : "A";
    btnB.textContent = pointB !== null ? `B ${fmt(pointB)}` : "B";
    btnClear.hidden = pointA === null && pointB === null;

    if (pointA !== null && pointB !== null && audio.duration > 0) {
      const start = Math.min(pointA, pointB);
      const end = Math.max(pointA, pointB);
      abRegionEl.hidden = false;
      abRegionEl.style.left = `${(start / audio.duration) * 100}%`;
      abRegionEl.style.width = `${((end - start) / audio.duration) * 100}%`;
    } else {
      abRegionEl.hidden = true;
    }
  }

  function setSpeed(rate) {
    const r = Number(rate) || 1;
    audio.playbackRate = r;
    document.querySelectorAll(".speed-btn").forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.speed) === r);
    });
    window.AppStorage.setSetting("speed", r);
  }

  function init({ toastFn }) {
    onToast = toastFn || onToast;
    audio = document.getElementById("audio-el");
    barEl = document.getElementById("player-bar");
    titleEl = document.getElementById("player-title");
    curEl = document.getElementById("time-cur");
    durEl = document.getElementById("time-dur");
    fillEl = document.getElementById("progress-fill");
    trackEl = document.getElementById("progress-track");
    abRegionEl = document.getElementById("progress-ab-region");
    btnPlay = document.getElementById("btn-play");
    btnLoop = document.getElementById("btn-loop");
    btnA = document.getElementById("btn-ab-a");
    btnB = document.getElementById("btn-ab-b");
    btnClear = document.getElementById("btn-ab-clear");

    const savedSpeed = window.AppStorage.getState().speed || 1;
    setSpeed(savedSpeed);

    btnPlay.addEventListener("click", togglePlay);
    document.getElementById("btn-rw5").addEventListener("click", () => seekBy(-5));
    document.getElementById("btn-rw3").addEventListener("click", () => seekBy(-3));
    document.getElementById("btn-ff5").addEventListener("click", () => seekBy(5));

    btnLoop.addEventListener("click", () => {
      loopAll = !loopAll;
      audio.loop = loopAll;
      btnLoop.classList.toggle("active", loopAll);
      onToast(loopAll ? "전체 반복 켜짐" : "전체 반복 꺼짐");
    });

    btnA.addEventListener("click", () => {
      pointA = audio.currentTime || 0;
      if (pointB !== null && pointB <= pointA) pointB = null;
      updateAbUI();
      onToast(`구간 시작 A: ${fmt(pointA)}`);
    });

    btnB.addEventListener("click", () => {
      if (pointA === null) {
        onToast("먼저 시작점 A를 설정하세요.");
        return;
      }
      pointB = audio.currentTime || 0;
      if (pointB <= pointA + 0.5) {
        onToast("끝점 B는 A보다 뒤여야 합니다.");
        pointB = null;
        updateAbUI();
        return;
      }
      updateAbUI();
      audio.currentTime = pointA;
      audio.play().catch(() => {});
      onToast(`A-B 구간 반복: ${fmt(pointA)} ~ ${fmt(pointB)}`);
    });

    btnClear.addEventListener("click", () => {
      pointA = null;
      pointB = null;
      updateAbUI();
      onToast("구간 반복 해제");
    });

    document.querySelectorAll(".speed-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        setSpeed(btn.dataset.speed);
        onToast(`재생 속도 ${btn.dataset.speed}x`);
      });
    });

    trackEl.addEventListener("click", (e) => {
      if (!audio.duration) return;
      const rect = trackEl.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      audio.currentTime = ratio * audio.duration;
    });

    audio.addEventListener("play", () => {
      btnPlay.textContent = "❚❚";
    });
    audio.addEventListener("pause", () => {
      btnPlay.textContent = "▶";
    });
    audio.addEventListener("loadedmetadata", () => {
      durEl.textContent = fmt(audio.duration);
      audio.playbackRate = window.AppStorage.getState().speed || 1;
      updateAbUI();
    });
    audio.addEventListener("timeupdate", () => {
      if (pointA !== null && pointB !== null && audio.currentTime >= pointB) {
        audio.currentTime = pointA;
      }
      curEl.textContent = fmt(audio.currentTime);
      if (audio.duration > 0) {
        fillEl.style.width = `${(audio.currentTime / audio.duration) * 100}%`;
      }
    });
    audio.addEventListener("error", () => {
      onToast("오디오를 재생할 수 없습니다.");
    });
  }

  function loadTrack(title, mp3Url) {
    if (!mp3Url) return;
    barEl.hidden = false;
    titleEl.textContent = title || "AP News";
    if (audio.src !== mp3Url) {
      pointA = null;
      pointB = null;
      updateAbUI();
      audio.src = mp3Url;
      audio.playbackRate = window.AppStorage.getState().speed || 1;
      fillEl.style.width = "0%";
      curEl.textContent = "0:00";
      durEl.textContent = "0:00";
    }
  }

  function play() {
    if (!audio.src) return;
    audio.play().catch(() => onToast("재생 버튼을 다시 터치해주세요."));
  }

  function pause() {
    audio.pause();
  }

  function togglePlay() {
    if (!audio.src) return;
    if (audio.paused) play();
    else pause();
  }

  function seekBy(delta) {
    if (!audio.src) return;
    const target = Math.max(0, Math.min(audio.duration || 9999, (audio.currentTime || 0) + delta));
    audio.currentTime = target;
  }

  return { init, loadTrack, play, pause, togglePlay, seekBy, setSpeed };
})();
