// 투표판 저장소. Upstash Redis(REST) 환경변수가 있으면 그것을, 없으면 프로세스 메모리를 쓴다.
// 메모리 저장소는 로컬·데모 전용이다(서버리스 인스턴스끼리 공유되지 않는다).
// 환경변수: UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN, 또는 Vercel KV 이름 KV_REST_API_URL + KV_REST_API_TOKEN.

export function redisConfig(env = process.env) {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL || '';
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN || '';
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}

export function createMemoryStore() {
  const kv = new Map(); // key -> {value, exp}
  const hashes = new Map(); // key -> {map, exp}
  const alive = (e) => e && (!e.exp || e.exp > Date.now());
  return {
    kind: 'memory',
    async set(key, value, ttlSec) {
      kv.set(key, { value, exp: ttlSec ? Date.now() + ttlSec * 1000 : 0 });
    },
    async get(key) {
      const e = kv.get(key);
      return alive(e) ? e.value : null;
    },
    async hset(key, field, value, ttlSec) {
      let e = hashes.get(key);
      if (!alive(e)) e = { map: new Map(), exp: 0 };
      e.map.set(field, value);
      if (ttlSec) e.exp = Date.now() + ttlSec * 1000;
      hashes.set(key, e);
    },
    async hgetall(key) {
      const e = hashes.get(key);
      return alive(e) ? Object.fromEntries(e.map) : {};
    },
    async hlen(key) {
      const e = hashes.get(key);
      return alive(e) ? e.map.size : 0;
    },
  };
}

export function createRedisStore({ url, token }, fetchImpl = fetch) {
  async function cmd(...args) {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(args.map(String)),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`store ${res.status}`);
    const body = await res.json();
    if (body.error) throw new Error('store error');
    return body.result;
  }
  return {
    kind: 'redis',
    async set(key, value, ttlSec) {
      await cmd('SET', key, value, 'EX', ttlSec);
    },
    async get(key) {
      return (await cmd('GET', key)) ?? null;
    },
    async hset(key, field, value, ttlSec) {
      await cmd('HSET', key, field, value);
      if (ttlSec) await cmd('EXPIRE', key, ttlSec);
    },
    async hgetall(key) {
      const flat = (await cmd('HGETALL', key)) || [];
      const out = {};
      for (let i = 0; i + 1 < flat.length; i += 2) out[flat[i]] = flat[i + 1];
      return out;
    },
    async hlen(key) {
      return Number(await cmd('HLEN', key)) || 0;
    },
  };
}

// Vercel 서버리스에서는 메모리 저장소가 인스턴스마다 따로라서 투표 링크가 깨진다.
// 그래서 Vercel 에서 Redis 가 없으면 저장소 없음(null)으로 두고, 투표판 기능만 503 으로 막는다(검색은 계속 된다).
export function resolveStore(env) {
  const cfg = redisConfig(env);
  if (cfg) return createRedisStore(cfg);
  return env.VERCEL ? null : createMemoryStore();
}

let shared;
export function getStore(env = process.env) {
  if (env !== process.env) return resolveStore(env); // 테스트용 env 는 캐시하지 않는다
  if (shared === undefined) shared = resolveStore(env);
  return shared;
}
