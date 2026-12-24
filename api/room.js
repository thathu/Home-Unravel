// Phòng chơi 2 người: chia sẻ trạng thái hiện tại, các mốc vừa đạt và kết thúc chung giữa Trợ lý và Thám tử.
// Dùng chung Upstash với api/lb.js. Mỗi phòng tự xoá sau 24 giờ.
// POST { room, role, st:{part,step,name}, ev:[{k,t}], since, ending? }
//  -> { ok, mem:{tl,tt}, ev:[{role,k,t,at}], n, ending, t0, now }

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const TTL = 86400;

async function redis(cmds) {
  const r = await fetch(URL_ + '/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds)
  });
  if (!r.ok) throw new Error('redis ' + r.status);
  const j = await r.json();
  return j.map(x => { if (x.error) throw new Error(x.error); return x.result; });
}
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
const parse = s => { try { return JSON.parse(s); } catch (e) { return null; } };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!URL_ || !TOKEN) return res.status(503).json({ ok: false, error: 'not_configured' });
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const room = /^[a-z0-9]{6}$/.test(b.room || '') ? b.room : null;
    const role = b.role === 'tl' || b.role === 'tt' ? b.role : null;
    if (!room || !role) return res.status(400).json({ ok: false, error: 'bad_request' });

    // giới hạn: 2400 lượt / giờ / IP (máy hỏi mỗi 3 giây = 1200 lượt / giờ)
    const ip = clean((req.headers['x-forwarded-for'] || '').split(',')[0] || 'x', 60);
    const [n0] = await redis([['INCR', 'rlrm:' + ip], ['EXPIRE', 'rlrm:' + ip, '3600', 'NX']]);
    if (n0 > 2400) return res.status(429).json({ ok: false, error: 'rate_limited' });

    const K = 'room:' + room, E = K + ':ev', now = Date.now();
    const st = b.st || {};
    const me = { part: Math.max(0, Math.min(9, +st.part || 0)), step: clean(st.step, 80), ch1: clean(st.ch1, 8), ch2: clean(st.ch2, 8), pend: clean(st.pend, 4), sug1: clean(st.sug1, 8), sug2: clean(st.sug2, 8), ch3: clean(st.ch3, 8), sug3: clean(st.sug3, 8), at: now };
    const evs = (Array.isArray(b.ev) ? b.ev : []).slice(0, 20)
      .map(e => JSON.stringify({ role, k: clean(e && e.k, 24), t: clean(e && e.t, 140), at: now }));
    // t0: lúc người đầu tiên vào phòng, dùng để tính thời gian phá án chung cho cả đội
    const cmds = [['HSET', K, role, JSON.stringify(me)], ['HSETNX', K, 't0', String(now)]];
    if (evs.length) cmds.push(['RPUSH', E, ...evs]);
    if (b.ending && typeof b.ending === 'object') {
      const en = b.ending, okE = ['good', 'mid', 'bad'].includes(en.e);
      if (okE) cmds.push(['HSETNX', K, 'ending', JSON.stringify({
        e: en.e, by: role,
        ch1: clean(en.ch1, 8), ch2: clean(en.ch2, 8), bribe: clean(en.bribe, 8), signedHN: !!en.signedHN, at: now
      })]);
    }
    const since = Math.max(0, Math.floor(+b.since || 0));
    cmds.push(['EXPIRE', K, String(TTL)], ['EXPIRE', E, String(TTL)], ['HGETALL', K], ['LRANGE', E, String(since), '-1'], ['LLEN', E]);
    const out = await redis(cmds);
    const all = out[out.length - 3] || [], list = out[out.length - 2] || [], n = out[out.length - 1] || 0;
    const h = {}; for (let i = 0; i < all.length; i += 2) h[all[i]] = parse(all[i + 1]);
    return res.status(200).json({
      ok: true,
      mem: { tl: h.tl || null, tt: h.tt || null },
      ev: list.map(parse).filter(Boolean),
      n,
      ending: h.ending || null,
      t0: +h.t0 || now,
      now
    });
  } catch (e) {
    return res.status(500).json({ ok: false, error: 'server' });
  }
}
