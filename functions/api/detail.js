/**
 * Cloudflare Pages Function: GET /api/detail?uid=8945
 * 해커스 AP뉴스 받아쓰기 개별 뉴스의 MP3, 빈칸 본문, 정답, 배경설명, 문장별 해석/표현을 실시간 파싱합니다.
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

function extractRscPayload(html) {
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

function stripTags(html) {
  return decodeHtmlEntities(
    String(html || "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n")
      .replace(/<[^>]+>/g, "")
  )
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function resolveRscTextRef(rsc, ref) {
  if (typeof ref !== "string") return "";
  if (!ref.startsWith("$")) return ref;
  const id = ref.slice(1);
  const re = new RegExp(`(?:^|\\n)${id}:T([0-9a-f]+),`);
  const m = re.exec(rsc);
  if (!m) return "";
  const byteLen = parseInt(m[1], 16);
  const rest = rsc.slice(m.index + m[0].length);
  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8", { fatal: false });
  const bytes = encoder.encode(rest);
  return decoder.decode(bytes.slice(0, byteLen));
}

function extractBalancedJsonObject(str, startIdx) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = startIdx; i < str.length; i++) {
    const ch = str[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return str.slice(startIdx, i + 1);
      }
    }
  }
  return null;
}

function parseExpressions(rawExprBlock) {
  const clean = stripTags(rawExprBlock);
  const lines = clean
    .split(/\n+/)
    .flatMap((l) => l.split(/(?=[•·])/))
    .map((l) => l.replace(/^[\s•·\-*]+/, "").trim())
    .filter(Boolean);

  return lines.map((line) => {
    // "(한글)" 형태가 expression 뜻으로 시작하는 경우 괄호 앞까지 영문으로 분리
    let splitIdx = line.search(/\([가-힣]/);
    if (splitIdx === -1) {
      splitIdx = line.search(/[가-힣]/);
    }
    if (splitIdx > 0) {
      return {
        term: line.slice(0, splitIdx).trim().replace(/[:\-–—]+$/, "").trim(),
        meaning: line.slice(splitIdx).trim(),
      };
    }
    return { term: line, meaning: "" };
  });
}

function parseExamExplain(html) {
  if (!html) return [];
  const cleaned = html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<title[\s\S]*?<\/title>/gi, "")
    .replace(/<meta[^>]*>/gi, "");

  // <p ...> 블록별로 분리
  let blocks = cleaned
    .split(/<p[^>]*>/i)
    .map((b) => b.replace(/<\/p>/gi, "").trim())
    .filter(Boolean);

  // 오래된 글처럼 하나의 <p> 안에 style17이 여러 개 있는 경우 분할
  blocks = blocks.flatMap((block) => {
    const count = (block.match(/class=["']?style17["']?/gi) || []).length;
    if (count <= 1) return [block];
    return block
      .split(/(?=<span[^>]*class=["']?style17["']?)/i)
      .map((b) => b.trim())
      .filter(Boolean);
  });

  const sentences = [];
  for (const block of blocks) {
    const enMatch = block.match(/<span[^>]*class=["']?style17["']?[^>]*>([\s\S]*?)<\/span>/i);
    if (!enMatch) continue;

    const en = stripTags(enMatch[1]).replace(/\s+/g, " ").trim();
    if (!en) continue;

    // 핵심 표현(style15) 모두 추출
    const exprMatches = [
      ...block.matchAll(/<span[^>]*class=["']?style15["']?[^>]*>([\s\S]*?)<\/span>/gi),
    ];
    const expressions = [];
    for (const em of exprMatches) {
      expressions.push(...parseExpressions(em[1]));
    }

    // 한글 해석은 style17, style15 스팬을 제거한 나머지 텍스트
    let koRaw = block
      .replace(/<span[^>]*class=["']?style17["']?[^>]*>[\s\S]*?<\/span>/gi, "")
      .replace(/<span[^>]*class=["']?style15["']?[^>]*>[\s\S]*?<\/span>/gi, "");
    const ko = stripTags(koRaw).replace(/\s+/g, " ").trim();

    sentences.push({ en, ko, expressions });
  }

  return sentences;
}

function parseDetailFromRsc(rsc, uid) {
  const marker = `{"uid":${uid},"contents":`;
  const startIdx = rsc.indexOf(marker);
  if (startIdx === -1) {
    throw new Error(`uid=${uid} 상세 데이터를 찾지 못했습니다.`);
  }

  const rawJson = extractBalancedJsonObject(rsc, startIdx);
  if (!rawJson) {
    throw new Error(`uid=${uid} JSON 경계를 찾지 못했습니다.`);
  }

  const obj = JSON.parse(rawJson);

  // MP3 URL 추출 (상세 객체 앞쪽의 mp3 속성 우선)
  let mp3 = "";
  const beforeChunk = rsc.slice(Math.max(0, startIdx - 400), startIdx);
  const mp3Local = beforeChunk.match(
    /"mp3":"(https:\/\/cdn\.hackers\.co\.kr\/files\/apnewsdictation\/[^"]+\.mp3)"/
  );
  if (mp3Local) {
    mp3 = mp3Local[1];
  } else {
    const mp3Any = rsc.match(
      /https:\/\/cdn\.hackers\.co\.kr\/files\/apnewsdictation\/[^"\\]+\.mp3/
    );
    mp3 = mp3Any ? mp3Any[0] : "";
  }

  // 날짜 추출 (있으면)
  let date = "";
  const dateRowMatch = rsc.match(
    new RegExp(`"tr","${uid}"[\\s\\S]{0,1200}?"children":"(\\d{4}-\\d{2}-\\d{2})"`)
  );
  if (dateRowMatch) {
    date = dateRowMatch[1];
  } else {
    const koDate = rsc.match(/(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일/);
    if (koDate) {
      date = `${koDate[1]}-${koDate[2].padStart(2, "0")}-${koDate[3].padStart(2, "0")}`;
    }
  }

  const template = stripTags(obj.contents || "").replace(/\s+/g, " ").trim();
  const answers = String(obj.answer || "")
    .split("-")
    .map((a) => decodeHtmlEntities(a).trim())
    .filter(Boolean);

  const background = stripTags(obj.translateHtml || "");
  const examExplainHtml = resolveRscTextRef(rsc, obj.examExplain);
  const sentences = parseExamExplain(examExplainHtml);

  // 전체 완성 스크립트 (빈칸에 정답을 채워넣은 버전)
  let fullScript = template;
  answers.forEach((ans, idx) => {
    fullScript = fullScript.replace(`!${idx + 1}!`, ans);
  });

  // 중복 제거된 핵심 표현 전체 목록
  const allExpressions = [];
  const seen = new Set();
  for (const s of sentences) {
    for (const ex of s.expressions) {
      const key = ex.term.toLowerCase();
      if (key && !seen.has(key)) {
        seen.add(key);
        allExpressions.push(ex);
      }
    }
  }

  return {
    uid: Number(obj.uid || uid),
    title: decodeHtmlEntities(obj.subject || "").trim(),
    date,
    mp3,
    thumbnail: obj.imgFile || "",
    background,
    dictation: {
      template,
      answers,
    },
    fullScript,
    sentences,
    expressions: allExpressions,
  };
}

export async function onRequest(context) {
  if (context.request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const url = new URL(context.request.url);
  const uid = Number(url.searchParams.get("uid") || "");
  if (!Number.isFinite(uid) || uid <= 0) {
    return json({ error: "유효한 uid 파라미터가 필요합니다." }, 400);
  }

  try {
    const targetUrl = `${HACKERS_BASE}?uid=${Math.floor(uid)}`;
    const res = await fetch(targetUrl, {
      headers: {
        "User-Agent": UA,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8",
      },
    });

    if (!res.ok) {
      return json({ error: `해커스 상세 조회 실패 (HTTP ${res.status})` }, 502);
    }

    const html = await res.text();
    const rsc = extractRscPayload(html);
    const data = parseDetailFromRsc(rsc, Math.floor(uid));

    // 상세 콘텐츠는 거의 바뀌지 않으므로 30분 엣지 캐시
    return json(
      {
        ...data,
        fetchedAt: new Date().toISOString(),
      },
      200,
      1800
    );
  } catch (err) {
    return json(
      { error: "상세 데이터를 파싱하지 못했습니다.", detail: String(err?.message || err) },
      500
    );
  }
}
