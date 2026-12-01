// eat.pl 잇플 맛집 검색. k-skill-proxy 를 서버에서 호출하고, 화면에 필요한 필드만 남긴다.
// 대회 약관 제9조의2 제3항: 받은 데이터는 화면 표시에만 쓰고 별도로 쌓지 않는다.
// 그래서 이 모듈은 결과를 저장하지 않는다(투표판에는 가게 이름과 상세 주소만 남긴다).
//
// EATPL_DEMO=1 이면 네트워크 없이 지어낸 예시 데이터로 돈다(테스트·오프라인 확인용).
// 예시 데이터의 링크는 잇플 홈(실제 공개 주소)으로 보낸다. 가짜 상세 주소를 만들지 않는다.

import { DEMO_ITEMS } from './demo-data.js';

const DEFAULT_PROXY = 'https://k-skill-proxy.nomadamas.org';
const TIMEOUT_MS = 15000;

// 상세 페이지 주소는 응답값을 그대로 쓴다(변형·조합 금지). 잇플 도메인이 아니면 버린다.
export const EATPL_URL_RE = /^https:\/\/web\.paybooc\.ai\/[A-Za-z0-9/_-]+$/;

export class UpstreamError extends Error {
  constructor(message, code = 'upstream') {
    super(message);
    this.code = code;
  }
}

export function isDemo(env = process.env) {
  return env.EATPL_DEMO === '1';
}

function str(v, max = 120) {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function num(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function hhmm(v) {
  return typeof v === 'string' && /^\d{4}$/.test(v) ? v : '';
}

// 응답 한 건을 화면용으로 줄인다. 상세 링크가 없거나 잇플 주소가 아니면 null.
export function normalizeItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const merUrl = str(raw.merUrl, 300);
  if (!EATPL_URL_RE.test(merUrl)) return null;
  const merNm = str(raw.merNm, 80);
  if (!merNm) return null;
  const rk = raw.vistCstmrRnkList && typeof raw.vistCstmrRnkList === 'object' ? raw.vistCstmrRnkList : {};
  return {
    merNm,
    merAddr: str(raw.merAddr, 160),
    category: str(raw.merTpbuzNm, 30),
    allRank: num(raw.allSaleRnk),
    areaRank: num(raw.ccgSaleRnk),
    local: raw.loclPrsnPpltYn === true,
    foreign: raw.frnrVsitYn === true,
    group: raw.empyVsitYn === true,
    start: hhmm(raw.srtTime),
    end: hhmm(raw.endTime),
    closedDays: Array.isArray(raw.hldyDwk) ? raw.hldyDwk.filter((d) => typeof d === 'string').slice(0, 7) : [],
    busyDay: str(raw.congestionDwk, 4),
    busyTime: str(raw.congestionTizn, 6),
    crowd: [rk.rk01, rk.rk02, rk.rk03].map((v) => str(v, 12)).filter(Boolean),
    merUrl,
  };
}

/**
 * @param {{location?: string, category?: string, name?: string}} q
 * @returns {Promise<{items: object[], attribution: string, demo: boolean}>}
 */
export async function searchEatpl(q, { env = process.env, fetchImpl = fetch } = {}) {
  const location = str(q.location, 60);
  const category = str(q.category, 30);
  const name = str(q.name, 40);
  if (!location && !category && !name) throw new UpstreamError('지역이나 업종을 하나 이상 넣어 주세요.', 'bad_request');

  if (isDemo(env)) {
    const items = DEMO_ITEMS.filter((it) => (!category || it.merTpbuzNm === category) && (!name || it.merNm.includes(name)))
      .map(normalizeItem)
      .filter(Boolean);
    return { items, attribution: 'eat.pl 잇플 · BC카드 결제 데이터 기반 (데모: 지어낸 예시)', demo: true };
  }

  const base = (env.KSKILL_PROXY_BASE_URL || DEFAULT_PROXY).replace(/\/+$/, '');
  const url = new URL(base + '/v1/bccard-eatpl/search');
  if (location) url.searchParams.set('location', location);
  if (category) url.searchParams.set('merTpbuzNm', category);
  if (name) url.searchParams.set('merNm', name);

  let res;
  try {
    res = await fetchImpl(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new UpstreamError('맛집 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  if (res.status === 400) throw new UpstreamError('검색 조건을 다시 확인해 주세요.', 'bad_request');
  if (!res.ok) throw new UpstreamError('맛집 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
  let body;
  try {
    body = await res.json();
  } catch {
    throw new UpstreamError('맛집 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
  }
  const list = Array.isArray(body?.items) ? body.items : Array.isArray(body?.data) ? body.data : [];
  return {
    items: list.slice(0, 100).map(normalizeItem).filter(Boolean),
    attribution: 'eat.pl 잇플 · BC카드 결제 데이터 기반',
    demo: false,
  };
}
