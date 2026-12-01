// 프레임워크와 무관한 API 처리부. Vercel 함수(api/*.js)와 로컬 서버(server.js)가 같이 쓴다.
// 모든 응답: { status, body }. 오류 body 에는 기계용 code 와 사용자 문구 message 를 싣는다.

import { searchEatpl, UpstreamError, isDemo } from './eatpl.js';
import { resolveArea } from './place.js';
import { createPoll, loadPoll, tally, castVote, PollError } from './polls.js';
import { getStore } from './store.js';

function fail(err) {
  if (err instanceof PollError) return { status: err.status, body: { code: err.code, message: err.message } };
  if (err instanceof UpstreamError) {
    return { status: err.code === 'bad_request' ? 400 : 502, body: { code: err.code, message: err.message } };
  }
  console.error('[handler]', err);
  return { status: 500, body: { code: 'internal', message: '잠시 문제가 생겼어요. 다시 시도해 주세요.' } };
}

const pickStr = (v) => (Array.isArray(v) ? v[0] : v) ?? '';

function storeOf(ctx) {
  const store = ctx.store || getStore(ctx.env);
  if (!store) throw new PollError('투표판 저장소가 아직 연결되지 않았어요. 맛집 찾기는 그대로 쓸 수 있어요.', 'store_missing', 503);
  return store;
}

export async function handleSearch(query, ctx = {}) {
  try {
    const area = await resolveArea(pickStr(query.q), ctx);
    const category = String(pickStr(query.category)).slice(0, 30);
    if (!area.location && !category) {
      return { status: 400, body: { code: 'bad_request', message: '동네나 역 이름을 넣어 주세요.' } };
    }
    const result = await searchEatpl({ location: area.location, category }, ctx);
    return {
      status: 200,
      body: { area: area.label, location: area.location, category, ...result },
    };
  } catch (err) {
    return fail(err);
  }
}

// 투표판을 열 때마다 같은 조건으로 다시 조회해 최신 정보를 붙인다(데이터를 쌓지 않기 위해).
async function withDetails(poll, ctx) {
  try {
    const { items, attribution, demo } = await searchEatpl({ location: poll.location, category: poll.category }, ctx);
    const byKey = new Map(items.map((it) => [it.merNm + '|' + it.merUrl, it]));
    const byUrl = new Map(items.map((it) => [it.merUrl, it]));
    return {
      picks: poll.picks.map((p) => byKey.get(p.merNm + '|' + p.merUrl) || (demo ? null : byUrl.get(p.merUrl)) || { ...p, missing: true }),
      attribution,
      detailsError: false,
    };
  } catch {
    return { picks: poll.picks.map((p) => ({ ...p, missing: true })), attribution: 'eat.pl 잇플 · BC카드 결제 데이터 기반', detailsError: true };
  }
}

export async function handlePollGet(query, ctx = {}) {
  try {
    const store = storeOf(ctx);
    const poll = await loadPoll(store, String(pickStr(query.id)));
    const [t, d] = await Promise.all([tally(store, poll, String(pickStr(query.voter))), withDetails(poll, ctx)]);
    return {
      status: 200,
      body: {
        id: poll.id,
        title: poll.title,
        area: poll.areaLabel,
        category: poll.category,
        createdAt: poll.createdAt,
        ...d,
        ...t,
      },
    };
  } catch (err) {
    return fail(err);
  }
}

export async function handlePollCreate(body, ctx = {}) {
  try {
    const store = storeOf(ctx);
    const poll = await createPoll(store, body);
    return { status: 201, body: { id: poll.id } };
  } catch (err) {
    return fail(err);
  }
}

export async function handleVote(body, ctx = {}) {
  try {
    const store = storeOf(ctx);
    const r = await castVote(store, {
      pollId: String(body?.pollId ?? ''),
      voterId: body?.voterId,
      choice: body?.choice,
    });
    return { status: 200, body: { counts: r.counts, total: r.total, mine: r.mine } };
  } catch (err) {
    return fail(err);
  }
}

export function handleHealth(ctx = {}) {
  const env = ctx.env || process.env;
  return { status: 200, body: { demo: isDemo(env), store: getStore(env)?.kind ?? 'none' } };
}
