// 밥표 프런트엔드. 빌드 없이 도는 모듈 하나.
// 가게 상세 링크는 API 가 준 주소 그대로 연다(변형·단축·중간 페이지 없음). 잇플 집계가 유입 도메인 기준이라
// referrer 를 지우는 rel="noreferrer" 는 쓰지 않는다.

import { fmtRank, fmtHours, openNow } from './format.js';

const CATEGORIES = [
  ['', '전체'],
  ['일반한식', '한식'],
  ['고기구이', '고기'],
  ['찜/탕/찌개', '찌개·탕'],
  ['국수/면/만두', '면·만두'],
  ['중국음식', '중식'],
  ['일식회집', '일식·회'],
  ['분식', '분식'],
  ['치킨', '치킨'],
  ['피자', '피자'],
  ['버거', '버거'],
  ['카페', '카페'],
  ['주점', '술집'],
];
const PAGE = 20;
const MAX_PICKS = 5;
const IN_KAKAO = /KAKAOTALK/i.test(navigator.userAgent);

const $ = (id) => document.getElementById(id);

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const icon = (name) => h('i', { class: `ph ph-${name}`, 'aria-hidden': 'true' });

function storageGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, value); } catch { /* 사생활 보호 모드 등: 저장 없이 진행 */ }
}

let memVoter = null;
function voterId() {
  let v = storageGet('bappyo:voter') || memVoter;
  if (!v) {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    v = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    memVoter = v;
    storageSet('bappyo:voter', v);
  }
  return v;
}

async function api(path, options = {}) {
  const res = await fetch(path, { headers: { 'content-type': 'application/json' }, ...options });
  let body = null;
  try { body = await res.json(); } catch { /* 본문 없음 */ }
  if (!res.ok) {
    const err = new Error(body?.message || '잠시 문제가 생겼어요. 다시 시도해 주세요.');
    err.code = body?.code || 'http_' + res.status;
    throw err;
  }
  return body;
}

// ---------- 표시 형식 (format.js) ----------
const keyOf = (it) => it.merNm + '|' + it.merUrl;

function eatplLink(item) {
  return h(
    'a',
    {
      class: 'eatpl-link',
      href: item.merUrl,
      target: IN_KAKAO ? null : '_blank',
      rel: IN_KAKAO ? null : 'noopener',
      referrerpolicy: 'strict-origin-when-cross-origin',
      'aria-label': `${item.merNm} 잇플 상세 보기`,
    },
    '잇플에서 보기',
    icon('arrow-up-right'),
  );
}

function detailBlocks(item) {
  const blocks = [];
  const all = fmtRank(item.allRank);
  const area = fmtRank(item.areaRank);
  if (all || area) {
    blocks.push(
      h('div', { class: 'stats' },
        all && h('span', { class: 'stat' }, '전국 매출 상위 ', h('b', {}, all + '%')),
        area && h('span', { class: 'stat' }, '지역 매출 상위 ', h('b', {}, area + '%')),
      ),
    );
  }
  const meta = [];
  const hours = fmtHours(item.start, item.end);
  if (hours) meta.push(h('span', {}, icon('clock'), '영업 예상 ' + hours));
  if (item.closedDays?.length) meta.push(h('span', {}, icon('calendar-x'), '휴무 ' + item.closedDays.join('·')));
  if (item.busyDay || item.busyTime) meta.push(h('span', {}, icon('users-three'), `붐빔 ${item.busyDay || ''} ${item.busyTime || ''}`.trim()));
  if (item.crowd?.length) meta.push(h('span', {}, icon('user-circle'), '주 고객 ' + item.crowd.slice(0, 2).join(', ')));
  if (meta.length) blocks.push(h('div', { class: 'meta' }, meta));
  const tags = [];
  if (openNow(item)) tags.push('지금 영업 예상');
  if (item.group) tags.push('회식 적합');
  if (item.local) tags.push('동네 단골 많음');
  if (item.foreign) tags.push('외국인 방문');
  if (tags.length) blocks.push(h('div', { class: 'tags' }, tags.map((t) => h('span', { class: 'tag' }, t))));
  return blocks;
}

// ---------- 검색 화면 ----------
const search = {
  items: [],
  filters: new Set(),
  shown: PAGE,
  picks: [],
  area: '',
  location: '',
  category: '',
  busy: false,
};

function renderCats() {
  const box = $('cats');
  box.replaceChildren(
    ...CATEGORIES.map(([value, label]) =>
      h('button', {
        type: 'button', class: 'chip', role: 'radio', 'aria-checked': String(value === search.category), 'data-cat': value,
        onclick: () => {
          search.category = value;
          renderCats();
          if ($('q').value.trim()) runSearch();
        },
      }, label),
    ),
  );
  box.setAttribute('role', 'radiogroup');
  box.setAttribute('aria-label', '메뉴 종류');
}

function filtered() {
  return search.items.filter((it) =>
    (!search.filters.has('open') || openNow(it) === true) &&
    (!search.filters.has('group') || it.group) &&
    (!search.filters.has('local') || it.local) &&
    (!search.filters.has('foreign') || it.foreign),
  );
}

function isPicked(it) {
  return search.picks.some((p) => keyOf(p) === keyOf(it));
}

function togglePick(it) {
  $('trayError').hidden = true;
  if (isPicked(it)) {
    search.picks = search.picks.filter((p) => keyOf(p) !== keyOf(it));
  } else if (search.picks.length >= MAX_PICKS) {
    showTrayError(`후보는 ${MAX_PICKS}곳까지 담을 수 있어요.`);
    return;
  } else {
    search.picks.push(it);
  }
  renderCards();
  renderTray();
}

function showTrayError(msg) {
  $('trayError').textContent = msg;
  $('trayError').hidden = false;
  $('tray').hidden = false;
  syncTrayHeight();
}

function renderCards() {
  const list = filtered();
  const shown = list.slice(0, search.shown);
  $('cards').replaceChildren(
    ...shown.map((it) => {
      const rank = search.items.indexOf(it) + 1;
      const picked = isPicked(it);
      return h('li', { class: 'card' + (picked ? ' is-picked' : '') },
        h('div', { class: 'card-top' },
          h('span', { class: 'rank', 'aria-label': `매출 순위 ${rank}위` }, rank),
          h('div', {}, h('h3', {}, it.merNm), it.category && h('span', { class: 'cat' }, it.category)),
        ),
        detailBlocks(it),
        h('div', { class: 'card-actions' },
          eatplLink(it),
          h('button', {
            type: 'button', class: 'btn btn-ghost btn-sm pick-btn', 'aria-pressed': String(picked),
            onclick: () => togglePick(it),
          }, icon(picked ? 'check' : 'plus'), picked ? '담음' : '후보 담기'),
        ),
      );
    }),
  );
  $('emptyFiltered').hidden = !(search.items.length && !list.length);
  $('moreBtn').hidden = list.length <= search.shown;
}

function syncTrayHeight() {
  const tray = $('tray');
  const hgt = tray.hidden ? 0 : tray.getBoundingClientRect().height;
  document.documentElement.style.setProperty('--tray-h', hgt + 'px');
}

function renderTray() {
  const tray = $('tray');
  const n = search.picks.length;
  tray.hidden = n === 0 && $('trayError').hidden;
  $('trayPicks').replaceChildren(
    h('span', { class: 'tray-count' }, `후보 ${n}/${MAX_PICKS}`),
    ...search.picks.map((p) =>
      h('span', { class: 'tray-pick' },
        h('span', {}, p.merNm),
        h('button', { type: 'button', 'aria-label': `${p.merNm} 빼기`, onclick: () => togglePick(p) }, icon('x')),
      ),
    ),
  );
  $('createBtn').disabled = n < 2;
  $('createBtn').textContent = n < 2 ? '2곳 이상 담아 주세요' : '투표판 만들기';
  syncTrayHeight();
}

function setSearchState(state, message) {
  $('searchLoading').hidden = state !== 'loading';
  $('searchError').hidden = state !== 'error';
  $('searchEmpty').hidden = state !== 'empty';
  $('results').hidden = state !== 'done';
  if (state === 'error') $('searchErrorText').textContent = message;
  $('how').hidden = state !== 'idle';
}

// 휴대폰에서는 결과가 첫 화면 아래에 생기므로 결과 머리로 내려 준다.
function revealResults() {
  const target = ['results', 'searchEmpty', 'searchError'].map($).find((el) => !el.hidden);
  if (!target) return;
  const smooth = window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
  target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
}

async function runSearch() {
  const q = $('q').value.trim();
  if (!q || search.busy) return;
  search.busy = true;
  $('searchBtn').disabled = true;
  setSearchState('loading');
  try {
    const params = new URLSearchParams({ q });
    if (search.category) params.set('category', search.category);
    const data = await api('/api/search?' + params);
    search.items = data.items || [];
    search.area = data.area || q;
    search.location = data.location || q;
    search.shown = PAGE;
    if (!search.items.length) {
      setSearchState('empty');
    } else {
      const catLabel = CATEGORIES.find(([v]) => v === search.category)?.[1] || '전체';
      $('resultsTitle').textContent = `${search.area}`;
      $('resultsSub').textContent = `${catLabel} 메뉴, 최근 1개월 카드 결제 매출이 높은 순 (${search.items.length}곳)`;
      $('source').textContent = '출처: ' + (data.attribution || 'eat.pl 잇플 · BC카드 결제 데이터 기반');
      setSearchState('done');
      renderCards();
    }
    revealResults();
  } catch (err) {
    setSearchState('error', err.message);
    revealResults();
  } finally {
    search.busy = false;
    $('searchBtn').disabled = false;
  }
}

async function createPoll() {
  if (search.picks.length < 2) return;
  const btn = $('createBtn');
  btn.disabled = true;
  btn.textContent = '만드는 중';
  $('trayError').hidden = true;
  try {
    const picks = search.picks.map(({ merNm, merUrl }) => ({ merNm, merUrl }));
    const { id } = await api('/api/poll', {
      method: 'POST',
      body: JSON.stringify({
        title: $('pollTitleInput').value,
        location: search.location,
        category: search.category,
        areaLabel: search.area,
        picks,
      }),
    });
    search.picks = [];
    $('pollTitleInput').value = '';
    renderTray();
    history.pushState({}, '', '/?p=' + encodeURIComponent(id));
    route();
  } catch (err) {
    showTrayError(err.message);
    btn.disabled = false;
    btn.textContent = '투표판 만들기';
  }
}

// ---------- 투표판 ----------
const poll = { id: '', data: null, timer: 0, busy: false };

function setPollState(state, message) {
  $('pollLoading').hidden = state !== 'loading';
  $('pollError').hidden = state !== 'error';
  $('pollBody').hidden = state !== 'done';
  if (state === 'error') $('pollErrorText').textContent = message;
}

function closesText(createdAt) {
  const d = new Date(createdAt + 3 * 24 * 3600 * 1000 + 9 * 3600 * 1000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${String(d.getUTCHours()).padStart(2, '0')}시까지 열려 있어요`;
}

function renderPoll() {
  const d = poll.data;
  $('pollTitle').textContent = d.title;
  const catLabel = CATEGORIES.find(([v]) => v === d.category)?.[1];
  $('pollMeta').textContent = [d.area, catLabel && catLabel !== '전체' ? catLabel : null, `${d.total}명 투표`].filter(Boolean).join(' · ');
  $('pollNote').textContent = closesText(d.createdAt) + '. 같은 기기에서 다시 누르면 표를 바꿀 수 있어요.';
  $('pollSource').textContent = '출처: ' + (d.attribution || 'eat.pl 잇플 · BC카드 결제 데이터 기반');
  const url = location.origin + '/?p=' + encodeURIComponent(d.id);
  $('shareUrl').value = url;
  const max = Math.max(0, ...d.counts);
  $('pollCards').replaceChildren(
    ...d.picks.map((it, i) => {
      const count = d.counts[i] || 0;
      const mine = d.mine === i;
      return h('li', { class: 'card' + (mine ? ' is-picked' : '') },
        h('div', { class: 'card-top' },
          h('span', { class: 'rank', 'aria-hidden': 'true' }, String.fromCharCode(65 + i)),
          h('div', {}, h('h3', {}, it.merNm), it.category && h('span', { class: 'cat' }, it.category)),
          max > 0 && count === max ? h('span', { class: 'lead-badge' }, '지금 1등') : null,
        ),
        it.missing ? h('p', { class: 'help' }, '지금은 이 가게의 상세 정보를 불러오지 못했어요. 잇플에서 확인해 보세요.') : detailBlocks(it),
        h('div', { class: 'vote-row' },
          h('span', { class: 'votes' }, `${count}표`),
          h('div', { class: 'bar-wrap' }, h('div', { class: 'bar', style: `width:${max ? (count / max) * 100 : 0}%` })),
        ),
        h('div', { class: 'card-actions' },
          eatplLink(it),
          h('button', {
            type: 'button', class: 'btn btn-ghost btn-sm vote-btn', 'aria-pressed': String(mine),
            onclick: () => vote(i),
          }, icon(mine ? 'check-circle' : 'hand-pointing'), mine ? '내 표' : '여기 한 표'),
        ),
      );
    }),
  );
}

async function loadPoll(silent = false) {
  if (!silent) setPollState('loading');
  try {
    const params = new URLSearchParams({ id: poll.id, voter: voterId() });
    poll.data = await api('/api/poll?' + params);
    setPollState('done');
    renderPoll();
  } catch (err) {
    if (!silent) setPollState('error', err.message);
  }
}

async function vote(choice) {
  if (poll.busy) return;
  poll.busy = true;
  try {
    const r = await api('/api/vote', { method: 'POST', body: JSON.stringify({ pollId: poll.id, voterId: voterId(), choice }) });
    Object.assign(poll.data, r);
    renderPoll();
  } catch (err) {
    $('shareStatus').textContent = err.message;
  } finally {
    poll.busy = false;
  }
}

async function share() {
  const url = $('shareUrl').value;
  const title = poll.data?.title || '밥표 투표';
  if (navigator.share) {
    try {
      await navigator.share({ title, text: `${title} 한 표 부탁해요`, url });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    $('shareStatus').textContent = '링크를 복사했어요. 단톡방에 붙여 넣으세요.';
  } catch {
    $('shareUrl').select();
    $('shareStatus').textContent = '링크를 길게 눌러 복사해 주세요.';
  }
}

// ---------- 화면 전환 ----------
function route() {
  const p = new URLSearchParams(location.search).get('p');
  clearInterval(poll.timer);
  if (p) {
    $('viewSearch').hidden = true;
    $('viewPoll').hidden = false;
    $('tray').hidden = true;
    syncTrayHeight();
    poll.id = p;
    loadPoll();
    poll.timer = setInterval(() => {
      if (document.visibilityState === 'visible' && !poll.busy) loadPoll(true);
    }, 15000);
  } else {
    $('viewPoll').hidden = true;
    $('viewSearch').hidden = false;
    renderTray();
  }
  window.scrollTo(0, 0);
}

function init() {
  renderCats();
  setSearchState('idle');
  $('searchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    runSearch();
  });
  $('quickAreas').addEventListener('click', (e) => {
    const b = e.target.closest('[data-q]');
    if (!b) return;
    $('q').value = b.dataset.q;
    runSearch();
  });
  document.querySelectorAll('[data-filter]').forEach((b) =>
    b.addEventListener('click', () => {
      const f = b.dataset.filter;
      search.filters.has(f) ? search.filters.delete(f) : search.filters.add(f);
      b.setAttribute('aria-pressed', String(search.filters.has(f)));
      search.shown = PAGE;
      renderCards();
    }),
  );
  $('moreBtn').addEventListener('click', () => {
    search.shown += PAGE;
    renderCards();
  });
  $('top3Btn').addEventListener('click', () => {
    const top = filtered().slice(0, 3);
    for (const it of top) if (!isPicked(it) && search.picks.length < MAX_PICKS) search.picks.push(it);
    renderCards();
    renderTray();
  });
  $('createBtn').addEventListener('click', createPoll);
  $('shareBtn').addEventListener('click', share);
  $('refreshBtn').addEventListener('click', () => loadPoll(true));
  window.addEventListener('popstate', route);
  window.addEventListener('resize', syncTrayHeight);

  if (IN_KAKAO) {
    $('inappBanner').hidden = false;
    $('inappOpen').href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href);
  }
  api('/api/health').then((d) => { $('modePill').hidden = !d.demo; }).catch(() => {});
  route();
}

init();
