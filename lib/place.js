// "서면역", "강남역", "부산 사상구" 같은 입력을 잇플 지역 검색어("부산 부산진구 부전동")로 바꾼다.
// 주소처럼 생긴 입력은 그대로 쓰고, 역·건물·학교 이름이면 카카오 로컬 검색(k-skill-proxy 경유)으로 주소를 찾는다.

const DEFAULT_PROXY = 'https://k-skill-proxy.nomadamas.org';
const SIDO = /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)/;
const REGION_TOKEN = /^(\S+(특별시|광역시|특별자치시|특별자치도|도|시|군|구|읍|면|동|가|리)|서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)$/;

export function cleanQuery(q) {
  return typeof q === 'string' ? q.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
}

// 모든 토큰이 행정구역 이름이면 주소로 본다. "서면역", "부산대" 는 아니다.
export function looksLikeRegion(q) {
  const tokens = cleanQuery(q).split(' ').filter(Boolean);
  if (!tokens.length) return false;
  return tokens.every((t) => REGION_TOKEN.test(t) && !/역$/.test(t));
}

// "부산 부산진구 부전동 573-1" -> "부산 부산진구 부전동"
export function regionFromAddress(addr) {
  const tokens = cleanQuery(addr).split(' ');
  const out = [];
  for (const t of tokens) {
    if (/^(산)?\d/.test(t) || t === '산') break;
    out.push(t);
    if (out.length >= 4) break;
  }
  if (!out.length || !SIDO.test(out[0])) return '';
  return out.join(' ');
}

/**
 * @returns {Promise<{location: string, label: string, source: 'input'|'kakao'}>}
 */
export async function resolveArea(query, { env = process.env, fetchImpl = fetch } = {}) {
  const q = cleanQuery(query);
  if (!q) return { location: '', label: '', source: 'input' };
  if (looksLikeRegion(q) || env.EATPL_DEMO === '1') return { location: q, label: q, source: 'input' };

  const base = (env.KSKILL_PROXY_BASE_URL || DEFAULT_PROXY).replace(/\/+$/, '');
  const url = new URL(base + '/v1/kakao-map/search/keyword');
  url.searchParams.set('query', q);
  try {
    const res = await fetchImpl(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
    if (res.ok) {
      const body = await res.json();
      const docs = Array.isArray(body?.documents) ? body.documents : [];
      for (const d of docs.slice(0, 5)) {
        const region = regionFromAddress(typeof d?.address_name === 'string' ? d.address_name : '');
        if (region) return { location: region, label: `${q} (${region})`, source: 'kakao' };
      }
    }
  } catch {
    // 카카오 조회가 안 되면 입력 그대로 잇플에 넘긴다(부분 일치 검색).
  }
  return { location: q, label: q, source: 'input' };
}
