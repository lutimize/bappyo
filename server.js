// 로컬 서버: public/ 을 서빙하고 /api/* 를 Vercel 과 같은 처리부로 보낸다.
// 실행: npm start (실데이터, k-skill-proxy 호출)  /  npm run demo (지어낸 예시 데이터, 네트워크 없음)
// 투표판 저장: Upstash 환경변수가 없으면 메모리(서버를 끄면 사라진다).

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleSearch, handlePollGet, handlePollCreate, handleVote, handleHealth } from './lib/handlers.js';

if (process.argv.includes('--demo')) process.env.EATPL_DEMO = '1';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(here, 'public');
const PORT = Number(process.env.PORT || 5180);
const HOST = process.env.HOST || '127.0.0.1';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

const COMMON = { 'referrer-policy': 'strict-origin-when-cross-origin', 'x-content-type-options': 'nosniff' };

async function serveStatic(req, res) {
  const url = new URL(req.url, 'http://localhost');
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(publicDir, rel));
  if (!file.startsWith(publicDir + path.sep)) return void res.writeHead(403, COMMON).end();
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not a file');
    res.writeHead(200, { ...COMMON, 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404, { ...COMMON, 'content-type': 'text/plain; charset=utf-8' }).end('없는 페이지입니다.');
  }
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 16 * 1024) return null;
    chunks.push(c);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
}

function sendJson(res, { status, body }) {
  res.writeHead(status, { ...COMMON, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const query = Object.fromEntries(url.searchParams);
    if (url.pathname === '/api/search' && req.method === 'GET') return sendJson(res, await handleSearch(query));
    if (url.pathname === '/api/poll' && req.method === 'GET') return sendJson(res, await handlePollGet(query));
    if (url.pathname === '/api/poll' && req.method === 'POST') return sendJson(res, await handlePollCreate(await readJson(req)));
    if (url.pathname === '/api/vote' && req.method === 'POST') return sendJson(res, await handleVote(await readJson(req)));
    if (url.pathname === '/api/health') return sendJson(res, handleHealth());
    if (url.pathname.startsWith('/api/')) return sendJson(res, { status: 404, body: { code: 'not_found', message: '없는 주소예요.' } });
    return serveStatic(req, res);
  } catch (err) {
    console.error(err);
    sendJson(res, { status: 500, body: { code: 'internal', message: '잠시 문제가 생겼어요.' } });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`밥표 http://${HOST}:${PORT}  (${process.env.EATPL_DEMO === '1' ? '데모 데이터' : '실데이터'})`);
});
