// GET /.netlify/functions/availability?month=YYYY-MM
// Retorna { "YYYY-MM-DD": ["08:30", ...], ... } com os horários ocupados
// (reservados E bloqueados manualmente) daquele mês, lidos do store
// "agendamentos" do Netlify Blobs.
const { getStore } = require('@netlify/blobs');

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

exports.handler = async (event) => {
  try {
    const month = ((event.queryStringParameters || {}).month || '').trim();
    if (!/^\d{4}-\d{2}$/.test(month)) {
      return json(400, { ok: false, error: 'month must be YYYY-MM' });
    }
    const store = getStore('agendamentos');
    const taken = {};
    // As chaves são booking:AAAA-MM-DD:HH:MM e blocked:AAAA-MM-DD:HH:MM.
    for (const prefix of [`booking:${month}`, `blocked:${month}`]) {
      const { blobs } = await store.list({ prefix });
      for (const { key } of blobs) {
        const parts = key.split(':');
        const date = parts[1];
        const time = parts[2];
        if (!date || !time) continue;
        if (!taken[date]) taken[date] = [];
        if (!taken[date].includes(time)) taken[date].push(time);
      }
    }
    for (const date of Object.keys(taken)) taken[date].sort();
    return json(200, taken);
  } catch (err) {
    console.error('availability error', err);
    return json(500, { ok: false, error: 'internal' });
  }
};
