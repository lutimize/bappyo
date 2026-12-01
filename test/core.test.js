import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeItem, searchEatpl, EATPL_URL_RE } from '../lib/eatpl.js';
import { looksLikeRegion, regionFromAddress, resolveArea } from '../lib/place.js';
import { createMemoryStore } from '../lib/store.js';
import { createPoll, castVote, loadPoll, tally, validateCreate, MAX_VOTERS } from '../lib/polls.js';
import { handleSearch, handlePollCreate, handlePollGet, handleVote, handleHealth } from '../lib/handlers.js';
import { fmtRank, fmtHours, openNow } from '../public/format.js';

const RAW = {
  merNm: '테스트국수', merAddr: '부산 남구 어딘가로 1 (대연동)', merTpbuzNm: '국수/면/만두',
  allSaleRnk: 0.17, ccgSaleRnk: 1.01, loclPrsnPpltYn: true,
  merUrl: 'https://web.paybooc.ai/mer/web/profile/nUMkTxClOPepho1Bw4nzOw',
  srtTime: '1019', endTime: '2054', frnrVsitYn: false, empyVsitYn: true, hldyDwk: ['월'],
  congestionDwk: '토', congestionTizn: '저녁', vistCstmrRnkList: { rk01: '50대여성', rk02: '30대여성', rk03: '40대여성' },
  merTpno: '051-000-0000', xaxsVal: '1', yaxsVal: '2',
};
const fakeFetch = (payload, status = 200) => async () => ({ ok: status < 400, status, json: async () => payload });

test('normalizeItem keeps the eat.pl URL exactly and drops unused fields', () => {
  const it = normalizeItem(RAW);
  assert.equal(it.merUrl, RAW.merUrl);
  assert.equal(it.allRank, 0.17);
  assert.deepEqual(it.crowd, ['50대여성', '30대여성', '40대여성']);
  assert.equal('merTpno' in it, false);
  assert.equal('xaxsVal' in it, false);
});

test('normalizeItem rejects non-eat.pl links', () => {
  assert.equal(normalizeItem({ ...RAW, merUrl: 'https://evil.example/x' }), null);
  assert.equal(normalizeItem({ ...RAW, merUrl: 'https://web.paybooc.ai/x?utm=1' }), null);
  assert.equal(normalizeItem({ ...RAW, merUrl: '' }), null);
  assert.ok(EATPL_URL_RE.test('https://web.paybooc.ai/place/eatpl-home'));
});

test('searchEatpl calls the proxy with location and category and reads items', async () => {
  let called;
  const fetchImpl = async (url) => {
    called = url;
    return { ok: true, status: 200, json: async () => ({ items: [RAW, { merNm: 'x' }] }) };
  };
  const r = await searchEatpl({ location: '부산 남구 대연동', category: '국수/면/만두' }, { env: {}, fetchImpl });
  assert.equal(called.pathname, '/v1/bccard-eatpl/search');
  assert.equal(called.searchParams.get('location'), '부산 남구 대연동');
  assert.equal(called.searchParams.get('merTpbuzNm'), '국수/면/만두');
  assert.equal(r.items.length, 1);
  assert.equal(r.demo, false);
});

test('upstream failure becomes a 502 with a machine code', async () => {
  const res = await handleSearch({ q: '부산 남구', category: '' }, { env: {}, fetchImpl: fakeFetch({}, 503) });
  assert.equal(res.status, 502);
  assert.equal(res.body.code, 'upstream');
});

test('demo mode needs no network', async () => {
  const r = await searchEatpl({ location: '아무데나' }, {
    env: { EATPL_DEMO: '1' },
    fetchImpl: () => { throw new Error('no network'); },
  });
  assert.ok(r.items.length >= 5);
  assert.equal(r.demo, true);
});

test('region detection', () => {
  assert.equal(looksLikeRegion('부산 사상구'), true);
  assert.equal(looksLikeRegion('대연동'), true);
  assert.equal(looksLikeRegion('서면역'), false);
  assert.equal(looksLikeRegion('부산대'), false);
  assert.equal(regionFromAddress('부산 부산진구 부전동 573-1'), '부산 부산진구 부전동');
  assert.equal(regionFromAddress('서울 강남구 역삼동 산 12'), '서울 강남구 역삼동');
  assert.equal(regionFromAddress('엉뚱한 값'), '');
});

test('resolveArea uses Kakao for station names and falls back to the raw text', async () => {
  const ok = await resolveArea('서면역', { env: {}, fetchImpl: fakeFetch({ documents: [{ address_name: '부산 부산진구 부전동 573-1' }] }) });
  assert.equal(ok.location, '부산 부산진구 부전동');
  const down = await resolveArea('서면역', { env: {}, fetchImpl: async () => { throw new Error('down'); } });
  assert.equal(down.location, '서면역');
});

test('display formats', () => {
  assert.equal(fmtRank(0.04), '0.04');
  assert.equal(fmtRank(1.0), '1');
  assert.equal(fmtRank(null), null);
  assert.equal(fmtHours('1814', '0556'), '18:14~다음날 05:56');
  assert.equal(fmtHours('1019', '2054'), '10:19~20:54');
  // 2026-11-23 (월) 12:00 KST = 03:00 UTC
  const noonMon = Date.UTC(2026, 10, 23, 3, 0);
  assert.equal(openNow({ start: '1019', end: '2054', closedDays: [] }, noonMon), true);
  assert.equal(openNow({ start: '1019', end: '2054', closedDays: ['월'] }, noonMon), false);
  assert.equal(openNow({ start: '1800', end: '0200', closedDays: [] }, noonMon), false);
  assert.equal(openNow({ start: '', end: '' }, noonMon), null);
});

const PICKS = [
  { merNm: 'A집', merUrl: 'https://web.paybooc.ai/mer/web/profile/aaaa' },
  { merNm: 'B집', merUrl: 'https://web.paybooc.ai/mer/web/profile/bbbb' },
];

test('poll validation', () => {
  assert.throws(() => validateCreate({ picks: [PICKS[0]] }), /2~5/);
  assert.throws(() => validateCreate({ picks: [PICKS[0], PICKS[0]] }), /두 번/);
  assert.throws(() => validateCreate({ picks: [PICKS[0], { merNm: 'x', merUrl: 'https://evil.example/' }] }), /올바르지/);
  assert.throws(() => validateCreate({ title: '가'.repeat(31), picks: PICKS }), /30자/);
  assert.equal(validateCreate({ title: '  금요일\r\n점심 ', picks: PICKS }).title, '금요일 점심');
  assert.equal(validateCreate({ picks: PICKS }).title, '오늘 어디서 먹을까요?');
});

test('poll create, vote, change vote, tally', async () => {
  const store = createMemoryStore();
  const p = await createPoll(store, { title: '점심', location: '부산 남구', picks: PICKS });
  assert.match(p.id, /^[A-Za-z0-9_-]{8}$/);
  await castVote(store, { pollId: p.id, voterId: 'voter-aaaa1', choice: 0 });
  await castVote(store, { pollId: p.id, voterId: 'voter-bbbb2', choice: 1 });
  const r = await castVote(store, { pollId: p.id, voterId: 'voter-aaaa1', choice: 1 });
  assert.deepEqual(r.counts, [0, 2]);
  assert.equal(r.mine, 1);
  await assert.rejects(castVote(store, { pollId: p.id, voterId: 'voter-aaaa1', choice: 5 }), /다시/);
  await assert.rejects(castVote(store, { pollId: p.id, voterId: 'x', choice: 0 }), /올바르지/);
  await assert.rejects(loadPoll(store, 'nope'), /없는/);
  const t = await tally(store, await loadPoll(store, p.id), 'voter-bbbb2');
  assert.equal(t.total, 2);
});

test('poll voter cap', async () => {
  const store = createMemoryStore();
  const p = await createPoll(store, { picks: PICKS });
  for (let i = 0; i < MAX_VOTERS; i++) await store.hset(`poll:${p.id}:votes`, `v${String(i).padStart(8, '0')}`, '0');
  await assert.rejects(castVote(store, { pollId: p.id, voterId: 'newvoter-1', choice: 0 }), /가득/);
});

test('on Vercel without Redis, polls are refused (503) instead of silently using per-instance memory', async () => {
  const env = { VERCEL: '1', EATPL_DEMO: '1' };
  const c = await handlePollCreate({ picks: PICKS }, { env });
  assert.equal(c.status, 503);
  assert.equal(c.body.code, 'store_missing');
  const s = await handleSearch({ q: '서면역' }, { env });
  assert.equal(s.status, 200);
  assert.equal(handleHealth({ env }).body.store, 'none');
  assert.equal(handleHealth({ env: { VERCEL: '1', KV_REST_API_URL: 'https://x.upstash.io', KV_REST_API_TOKEN: 't' } }).body.store, 'redis');
});

test('handlers end to end in demo mode', async () => {
  const env = { EATPL_DEMO: '1' };
  const store = createMemoryStore();
  const s = await handleSearch({ q: '서면역' }, { env });
  assert.equal(s.status, 200);
  const picks = s.body.items.slice(0, 3).map(({ merNm, merUrl }) => ({ merNm, merUrl }));
  const c = await handlePollCreate({ title: '팀 점심', location: s.body.location, category: '', areaLabel: s.body.area, picks }, { env, store });
  assert.equal(c.status, 201);
  const v = await handleVote({ pollId: c.body.id, voterId: 'voter-12345', choice: 2 }, { env, store });
  assert.deepEqual(v.body.counts, [0, 0, 1]);
  const g = await handlePollGet({ id: c.body.id, voter: 'voter-12345' }, { env, store });
  assert.equal(g.status, 200);
  assert.equal(g.body.picks.length, 3);
  assert.equal(g.body.picks[2].merNm, picks[2].merNm);
  assert.equal(g.body.picks[2].missing, undefined);
  assert.equal(g.body.mine, 2);
  const missing = await handlePollGet({ id: 'zzzzzzzz' }, { env, store });
  assert.equal(missing.status, 404);
});

test('Redis (Upstash REST) store speaks the command format and round-trips a poll', async () => {
  const { createRedisStore } = await import('../lib/store.js');
  const kv = new Map();
  const hs = new Map();
  const seen = [];
  const fakeUpstash = async (url, init) => {
    assert.equal(url, 'https://x.upstash.io');
    assert.equal(init.headers.authorization, 'Bearer tok');
    const [cmd, key, ...rest] = JSON.parse(init.body);
    seen.push(cmd);
    let result = null;
    if (cmd === 'SET') kv.set(key, rest[0]), (result = 'OK');
    if (cmd === 'GET') result = kv.get(key) ?? null;
    if (cmd === 'HSET') { if (!hs.has(key)) hs.set(key, new Map()); hs.get(key).set(rest[0], rest[1]); result = 1; }
    if (cmd === 'EXPIRE') result = 1;
    if (cmd === 'HGETALL') result = [...(hs.get(key) || new Map())].flat();
    if (cmd === 'HLEN') result = (hs.get(key) || new Map()).size;
    return { ok: true, status: 200, json: async () => ({ result }) };
  };
  const store = createRedisStore({ url: 'https://x.upstash.io', token: 'tok' }, fakeUpstash);
  const p = await createPoll(store, { title: '점심', picks: PICKS });
  const r = await castVote(store, { pollId: p.id, voterId: 'voter-zzzz9', choice: 1 });
  assert.deepEqual(r.counts, [0, 1]);
  assert.equal((await loadPoll(store, p.id)).title, '점심');
  assert.ok(seen.includes('SET') && seen.includes('HSET') && seen.includes('EXPIRE') && seen.includes('HGETALL'));
});
