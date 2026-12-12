// POST /.netlify/functions/book
// Body: { date, time, name, phone, service, coupon }
// Reserva o horário (grava booking:AAAA-MM-DD:HH:MM no store
// "agendamentos" do Netlify Blobs) ou retorna 409 quando o horário já
// está reservado ou bloqueado.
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

// Hoje em America/Sao_Paulo (UTC-3) no formato AAAA-MM-DD.
function todaySP() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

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

  const date = String(body.date || '').trim();
  const time = String(body.time || '').trim();
  const name = String(body.name || '').trim();
  const phone = String(body.phone || '').trim();
  const service = String(body.service || '').trim();
  const coupon = String(body.coupon || '').trim();

  if (!isRealDate(date) || date < todaySP()) {
    return json(400, { ok: false, error: 'invalid date' });
  }
  if (!TIMES.includes(time)) {
    return json(400, { ok: false, error: 'invalid time' });
  }
  if (!name || !phone || !service) {
    return json(400, { ok: false, error: 'missing fields' });
  }
  if (name.length > 120 || phone.length > 40 || service.length > 120 || coupon.length > 60) {
    return json(400, { ok: false, error: 'field too long' });
  }

  try {
    const store = openStore(event);
    const bookingKey = `booking:${date}:${time}`;
    const blockedKey = `blocked:${date}:${time}`;
    const [existingBooking, existingBlock] = await Promise.all([
      store.get(bookingKey),
      store.get(blockedKey),
    ]);
    if (existingBooking || existingBlock) {
      return json(409, { ok: false, error: 'taken' });
    }
    // Nota: a verificação acima e a gravação abaixo não são atômicas — há
    // uma janela mínima de corrida se duas clientes reservarem o mesmo
    // horário no mesmo instante. Para o volume deste salão (poucos
    // agendamentos por dia) isso é aceitável; o site também mostra o
    // horário como indisponível assim que a data é escolhida.
    await store.setJSON(bookingKey, {
      date,
      time,
      name,
      phone,
      service,
      coupon: coupon || null,
      createdAt: new Date().toISOString(),
    });
    return json(200, { ok: true });
  } catch (err) {
    console.error('book error', err);
    return json(500, { ok: false, error: 'internal' });
  }
};
