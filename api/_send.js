// Vercel 함수 공통 응답 도우미. 맛집 데이터는 캐시하지 않는다(no-store).
export function send(res, { status, body }) {
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.status(status).send(JSON.stringify(body));
}

export function methodNotAllowed(res, allow) {
  res.setHeader('allow', allow);
  send(res, { status: 405, body: { code: 'method', message: '지원하지 않는 요청이에요.' } });
}
