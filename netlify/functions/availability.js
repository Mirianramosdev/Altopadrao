// GET /.netlify/functions/availability?month=YYYY-MM
// Retorna { "YYYY-MM-DD": ["08:30", ...], ... } com os horários ocupados
// (reservados E bloqueados manualmente) daquele mês, lidos do store
// "agendamentos" do Netlify Blobs.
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
    const store = openStore(event);
    const taken = {};
    // As chaves são booking:AAAA-MM-DD:HH:MM e blocked:AAAA-MM-DD:HH:MM.
    for (const prefix of [`booking:${month}`, `blocked:${month}`]) {
      const { blobs } = await store.list({ prefix });
      for (const { key } of blobs) {
        const parts = key.split(':');
        const date = parts[1];
        // O horário tem ":" dentro ("08:30"), então junta tudo depois da data.
        const time = parts.slice(2).join(':');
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
