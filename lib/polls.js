// 투표판: 후보 2~5곳, 한 사람 한 표(같은 브라우저는 표를 바꿀 수 있다), 3일 뒤 자동 삭제.
// 저장하는 것: 제목, 검색 지역·업종(다시 조회용), 후보 가게 이름과 잇플 상세 주소, 익명 투표자 토큰별 선택.
// 투표자 개인정보(이름·IP)는 받지도 저장하지도 않는다.

import { randomBytes } from 'node:crypto';
import { EATPL_URL_RE } from './eatpl.js';

export const POLL_TTL_SEC = 3 * 24 * 60 * 60;
export const MAX_PICKS = 5;
export const MIN_PICKS = 2;
export const MAX_VOTERS = 300;
export const TITLE_MAX = 30;
export const DEFAULT_TITLE = '오늘 어디서 먹을까요?';

export class PollError extends Error {
  constructor(message, code, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const ID_RE = /^[A-Za-z0-9_-]{8}$/;
const VOTER_RE = /^[A-Za-z0-9_-]{8,40}$/;

function cleanText(v) {
  if (typeof v !== 'string') return '';
  // 제어문자·NUL 제거와 줄바꿈 정규화 뒤에 길이를 잰다.
  return v.slice(0, 500).replace(/\r\n?/g, '\n').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function validateCreate(body) {
  if (!body || typeof body !== 'object') throw new PollError('요청 형식이 올바르지 않아요.', 'bad_request');
  const title = cleanText(body.title) || DEFAULT_TITLE;
  if (title.length > TITLE_MAX) throw new PollError(`제목은 ${TITLE_MAX}자까지 쓸 수 있어요.`, 'title_too_long');
  const location = cleanText(body.location).slice(0, 60);
  const category = cleanText(body.category).slice(0, 30);
  const areaLabel = cleanText(body.areaLabel).slice(0, 80) || location;
  if (!Array.isArray(body.picks)) throw new PollError('후보를 골라 주세요.', 'bad_picks');
  if (body.picks.length < MIN_PICKS || body.picks.length > MAX_PICKS) {
    throw new PollError(`후보는 ${MIN_PICKS}~${MAX_PICKS}곳이어야 해요.`, 'bad_picks');
  }
  const seen = new Set();
  const picks = body.picks.map((p) => {
    const merNm = cleanText(p?.merNm);
    const merUrl = typeof p?.merUrl === 'string' ? p.merUrl.trim() : '';
    if (!merNm || merNm.length > 80 || !EATPL_URL_RE.test(merUrl)) throw new PollError('후보 정보가 올바르지 않아요.', 'bad_picks');
    const key = merNm + '|' + merUrl;
    if (seen.has(key)) throw new PollError('같은 가게가 두 번 들어 있어요.', 'bad_picks');
    seen.add(key);
    return { merNm, merUrl };
  });
  return { title, location, category, areaLabel, picks };
}

export async function createPoll(store, body, now = Date.now()) {
  const poll = validateCreate(body);
  const id = randomBytes(6).toString('base64url');
  const record = { id, ...poll, createdAt: now };
  await store.set(`poll:${id}`, JSON.stringify(record), POLL_TTL_SEC);
  return record;
}

export async function loadPoll(store, id) {
  if (typeof id !== 'string' || !ID_RE.test(id)) throw new PollError('없는 투표판이에요.', 'not_found', 404);
  const raw = await store.get(`poll:${id}`);
  if (!raw) throw new PollError('없거나 기간이 지난 투표판이에요. 투표판은 3일 동안 열려 있어요.', 'not_found', 404);
  return JSON.parse(raw);
}

export async function tally(store, poll, voterId) {
  const all = await store.hgetall(`poll:${poll.id}:votes`);
  const counts = poll.picks.map(() => 0);
  for (const v of Object.values(all)) {
    const i = Number(v);
    if (Number.isInteger(i) && i >= 0 && i < counts.length) counts[i] += 1;
  }
  const mine = typeof voterId === 'string' && VOTER_RE.test(voterId) && voterId in all ? Number(all[voterId]) : null;
  return { counts, total: counts.reduce((a, b) => a + b, 0), mine };
}

export async function castVote(store, { pollId, voterId, choice }) {
  const poll = await loadPoll(store, pollId);
  if (typeof voterId !== 'string' || !VOTER_RE.test(voterId)) throw new PollError('투표 정보가 올바르지 않아요.', 'bad_voter');
  if (!Number.isInteger(choice) || choice < 0 || choice >= poll.picks.length) throw new PollError('후보를 다시 골라 주세요.', 'bad_choice');
  const key = `poll:${poll.id}:votes`;
  const existing = await store.hgetall(key);
  if (!(voterId in existing) && Object.keys(existing).length >= MAX_VOTERS) {
    throw new PollError('이 투표판은 인원이 가득 찼어요.', 'full', 409);
  }
  const ttl = Math.max(60, Math.ceil((poll.createdAt + POLL_TTL_SEC * 1000 - Date.now()) / 1000));
  await store.hset(key, voterId, String(choice), ttl);
  return { poll, ...(await tally(store, poll, voterId)) };
}
