/**
 * Cloudflare Pages Function: GET /api/list?p=1
 * 해커스 AP뉴스 받아쓰기 목록 페이지를 실시간 조회하여 JSON으로 반환합니다.
 */

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Content-Type": "application/json; charset=utf-8",
};

const HACKERS_BASE = "https://www.hackers.co.kr/apnews-dictation";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

function json(data, status = 200, cacheSeconds = 0) {
  const headers = { ...CORS_HEADERS };
  headers["Cache-Control"] =
    cacheSeconds > 0
      ? `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds}`
      : "no-store";
  return new Response(JSON.stringify(data), { status, headers });
}

export function extractRscPayload(html) {
  const chunks = [];
  const re = /self\.__next_f\.push\(\[1,"((?:\\.|[^"\\])*)"\]\)/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    try {
      chunks.push(JSON.parse(`"${m[1]}"`));
    } catch {
      // Skip malformed chunk
    }
  }
  return chunks.join("");
}

function decodeHtmlEntities(str) {
  if (!str) return "";
  return String(str)
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function parseListFromRsc(rsc, requestedPage) {
  const idx = rsc.indexOf('"id":"bbslist"');
  if (idx === -1) {
    throw new Error("목록 영역(bbslist)을 찾지 못했습니다.");
  }
  const section = rsc.slice(idx, idx + 45000);

  // 총 게시물 수 / 페이지 정보: ["366","개(",1,"/",37,"페이지)"]
  let totalCount = 0;
  let currentPage = requestedPage;
  let totalPages = 1;
  const pageMatch = section.match(
    /"children":\["(\d+)","개\(",(\d+),"\/",(\d+),"페이지\)"\]/
  );
  if (pageMatch) {
    totalCount = Number(pageMatch[1]);
    currentPage = Number(pageMatch[2]);
    totalPages = Number(pageMatch[3]);
  }

  // 행(tr) 단위 분리: ["$","tr","8945",{"children":[...]}]
  const items = [];
  const rowStarts = [];
  const trRe = /\["\$","tr","(\d+)",\{"children":/g;
  let rm;
  while ((rm = trRe.exec(section)) !== null) {
    rowStarts.push({ uid: Number(rm[1]), index: rm.index });
  }

  for (let i = 0; i < rowStarts.length; i++) {
    const start = rowStarts[i].index;
    const end = i + 1 < rowStarts.length ? rowStarts[i + 1].index : section.length;
    const rowChunk = section.slice(start, end);
    const uid = rowStarts[i].uid;

    // 썸네일 이미지
    const imgMatch = rowChunk.match(
      /https:\/\/cdn\.hackers\.co\.kr\/files\/apnewsdictation\/[^"\\]+/
    );
    const thumbnail = imgMatch ? imgMatch[0] : "";

    // 제목
    const titleMatch = rowChunk.match(
      /"marginLeft":"6px","lineHeight":"50px"\},"children":\["((?:\\.|[^"\\])*)"/
    );
    const title = titleMatch
      ? decodeHtmlEntities(JSON.parse(`"${titleMatch[1]}"`)).trim()
      : `AP News #${uid}`;

    // 게시 번호 (최신 글은 ">>")
    const numMatch = rowChunk.match(/"children":\[\["\$","td",null,\{"children":(\d+)\}/);
    const number = numMatch ? Number(numMatch[1]) : null;
    const isCurrent = rowChunk.includes('"className":"now"');
    const isNew = rowChunk.includes('"className":"new"');

    // 날짜
    const dateMatch = rowChunk.match(/"children":"(\d{4}-\d{2}-\d{2})"/);
    const date = dateMatch ? dateMatch[1] : "";

    // 제출수 / 조회수
    const hitMatch = rowChunk.match(/"className":"hit b","children":(\d+)/);
    const views = hitMatch ? Number(hitMatch[1]) : 0;

    const submitMatches = [...rowChunk.matchAll(/"className":"name","children":(\d+)/g)];
    const submits = submitMatches.length > 0 ? Number(submitMatches[0][1]) : 0;

    items.push({
      uid,
      number: number ?? (isCurrent && totalCount ? totalCount : null),
      title,
      date,
      thumbnail,
      submits,
      views,
      isToday: (currentPage === 1 && i === 0) || isNew,
      isNew,
    });
  }

  return {
    page: currentPage,
    totalCount,
    totalPages,
    items,
  };
}

export async function onRequest(context) {
  if (context.request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(context.request.url);
  const rawPage = Number(url.searchParams.get("p") || "1");
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  try {
    const targetUrl = `${HACKERS_BASE}?p=${page}`;
    const res = await fetch(targetUrl, {
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8",
      },
    });

    if (!res.ok) {
      return json({ error: `해커스 목록 조회 실패 (HTTP ${res.status})` }, 502);
    }

    const html = await res.text();
    const rsc = extractRscPayload(html);
    const data = parseListFromRsc(rsc, page);

    // 1페이지(오늘 뉴스)는 매 실행마다 최신성을 위해 짧게(60초), 과거 페이지는 10분 캐시
    const cacheSeconds = page === 1 ? 60 : 600;
    return json(
      {
        ...data,
        fetchedAt: new Date().toISOString(),
      },
      200,
      cacheSeconds
    );
  } catch (err) {
    return json(
      { error: "목록 데이터를 파싱하지 못했습니다.", detail: String(err?.message || err) },
      500
    );
  }
}
