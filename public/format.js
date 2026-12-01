// 화면 표시 형식. 브라우저(app.js)와 테스트가 같이 쓴다.

export function fmtRank(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  return String(Number(n.toFixed(2)));
}
export function fmtClock(s) {
  return /^\d{4}$/.test(s || '') ? `${s.slice(0, 2)}:${s.slice(2)}` : '';
}
export function fmtHours(start, end) {
  if (!fmtClock(start) || !fmtClock(end)) return '';
  return end < start ? `${fmtClock(start)}~다음날 ${fmtClock(end)}` : `${fmtClock(start)}~${fmtClock(end)}`;
}
const DAYS = ['일', '월', '화', '수', '목', '금', '토'];
export function openNow(item, nowMs = Date.now()) {
  if (!fmtClock(item.start) || !fmtClock(item.end)) return null;
  const kst = new Date(nowMs + 9 * 3600 * 1000);
  const day = DAYS[kst.getUTCDay()];
  if ((item.closedDays || []).includes(day)) return false;
  const m = kst.getUTCHours() * 60 + kst.getUTCMinutes();
  const s = Number(item.start.slice(0, 2)) * 60 + Number(item.start.slice(2));
  const e = Number(item.end.slice(0, 2)) * 60 + Number(item.end.slice(2));
  return s <= e ? m >= s && m <= e : m >= s || m <= e;
}
