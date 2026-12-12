// POST /.netlify/functions/admin
// Body: { action, password, ... }
// A senha é conferida no servidor contra process.env.ADMIN_PASSWORD
// (nunca fica no código). Ações:
//   list   { month: "AAAA-MM" }        -> agendamentos + bloqueios do mês
//   cancel { date: "AAAA-MM-DD", time } -> libera o horário
//   block  { date, time, reason }       -> bloqueia um horário manualmente
const { connectLambda, getStore } = require('@netlify/blobs');

// Abre o store do Blobs. As functions usam o formato Lambda
// (exports.handler), e nesse modo o ambiente do Blobs não vem
// configurado sozinho: é preciso chamar connectLambda(event) antes
// do getStore, senão dá MissingBlobsEnvironmentError.
function openStore(event) {
  if (event && event.blobs) {
    connectLambda(event);
    return getStore('agendamentos');
  }
  const siteID = process.env.NETLIFY_SITE_ID;
  const token = process.env.NETLIFY_AUTH_TOKEN || process.env.NETLIFY_PAT;
  if (siteID && token) {
    return getStore({ name: 'agendamentos', siteID, token });
  }
  return getStore('agendamentos');
}

const TIMES = ['08:30', '10:30', '13:30', '15:30', '17:30', '19:30'];

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

function isRealDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(`${s}T00:00:00`);
  return (
    !isNaN(d.getTime()) &&
    d.getFullYear() === Number(m[1]) &&
    d.getMonth() + 1 === Number(m[2]) &&
    d.getDate() === Number(m[3])
  );
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return json(405, { ok: false, error: 'method' });
  }
  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch (e) {
    return json(400, { ok: false, error: 'invalid json' });
  }

  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword || body.password !== adminPassword) {
    return json(401, { ok: false, error: 'unauthorized' });
  }

  const action = body.action;

  try {
    const store = openStore(event);
    if (action === 'list') {
      const month = String(body.month || '').trim();
      if (!/^\d{4}-\d{2}$/.test(month)) {
        return json(400, { ok: false, error: 'invalid month' });
      }
      const items = [];
      for (const [prefix, type] of [
        ['booking:', 'booking'],
        ['blocked:', 'blocked'],
      ]) {
        const { blobs } = await store.list({ prefix: prefix + month });
        for (const { key } of blobs) {
          const data = await store.get(key, { type: 'json' });
          const parts = key.split(':');
          // O horário tem ":" dentro ("08:30"), então junta tudo depois da data.
          items.push({ date: parts[1], time: parts.slice(2).join(':'), type, ...(data || {}) });
        }
      }
      items.sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
      return json(200, { ok: true, items });
    }

    if (action === 'cancel') {
      const date = String(body.date || '').trim();
      const time = String(body.time || '').trim();
      if (!isRealDate(date) || !TIMES.includes(time)) {
        return json(400, { ok: false, error: 'invalid slot' });
      }
      await store.delete(`booking:${date}:${time}`);
      await store.delete(`blocked:${date}:${time}`);
      return json(200, { ok: true });
    }

    if (action === 'block') {
      const date = String(body.date || '').trim();
      const time = String(body.time || '').trim();
      const reason = String(body.reason || '').trim().slice(0, 120);
      if (!isRealDate(date) || !TIMES.includes(time)) {
        return json(400, { ok: false, error: 'invalid slot' });
      }
      const existing = await store.get(`booking:${date}:${time}`);
      if (existing) {
        return json(409, { ok: false, error: 'booked' });
      }
      await store.setJSON(`blocked:${date}:${time}`, {
        date,
        time,
        reason: reason || null,
        createdAt: new Date().toISOString(),
      });
      return json(200, { ok: true });
    }

    return json(400, { ok: false, error: 'unknown action' });
  } catch (err) {
    console.error('admin error', err);
    return json(500, { ok: false, error: 'internal' });
  }
};
