/**
 * Cloudflare Pages Functions (/api/list, /api/detail) 호출 클라이언트
 */
window.AppAPI = (function () {
  const listCache = new Map();
  const detailCache = new Map();

  async function fetchList(page = 1, { force = false } = {}) {
    const p = Math.max(1, Number(page) || 1);
    const cached = listCache.get(p);
    // 1페이지는 force일 때 항상 새로 조회, 일반 이동은 60초 메모리 캐시
    if (!force && cached && Date.now() - cached.ts < (p === 1 ? 60000 : 300000)) {
      return cached.data;
    }

    const qs = force ? `p=${p}&_t=${Date.now()}` : `p=${p}`;
    const res = await fetch(`/api/list?${qs}`, { cache: force ? "no-store" : "default" });
    if (!res.ok) {
      let msg = `목록 불러오기 실패 (${res.status})`;
      try {
        const j = await res.json();
        if (j.error) msg = j.error;
      } catch {}
      throw new Error(msg);
    }
    const data = await res.json();
    listCache.set(p, { ts: Date.now(), data });
    return data;
  }

  async function fetchDetail(uid, { force = false } = {}) {
    const id = Number(uid);
    const cached = detailCache.get(id);
    if (!force && cached && Date.now() - cached.ts < 900000) {
      return cached.data;
    }

    const qs = force ? `uid=${id}&_t=${Date.now()}` : `uid=${id}`;
    const res = await fetch(`/api/detail?${qs}`);
    if (!res.ok) {
      let msg = `상세 내용 불러오기 실패 (${res.status})`;
      try {
        const j = await res.json();
        if (j.error) msg = j.error;
      } catch {}
      throw new Error(msg);
    }
    const data = await res.json();
    detailCache.set(id, { ts: Date.now(), data });
    return data;
  }

  function clearCache() {
    listCache.clear();
    detailCache.clear();
  }

  return { fetchList, fetchDetail, clearCache };
})();
