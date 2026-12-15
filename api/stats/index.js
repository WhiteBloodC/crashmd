/* CrashMD anonymous stats + feedback — Azure Function (Node), Azure Table Storage.
   Privacy contract:
   - Stores ONLY event type, diagnosis category id, source label, day, and an
     optional short feedback comment the user typed on purpose.
   - Never stores log text, usernames, IPs, or user agents.
   - Public GET returns aggregates only. Feedback comments are never returned
     by this endpoint; read them in Azure Portal > Storage > Tables.
   - Sample-log diagnoses and self-tests are excluded from the totals so the
     numbers stay honest user evidence.
   Connection string comes ONLY from Azure app settings
   (STATS_STORAGE_CONNECTION), never from code or the frontend. */
const crypto = require('crypto');

const TABLE = 'crashmdstats';
const EVENTS = ['diagnosed', 'fixed', 'still-crashing', 'feedback'];
const CATEGORY_RE = /^[a-z0-9-]{1,40}$/;

function parseConnection(cs) {
  const parts = {};
  String(cs || '').split(';').forEach((kv) => {
    const i = kv.indexOf('=');
    if (i > 0) parts[kv.slice(0, i).trim()] = kv.slice(i + 1).trim();
  });
  if (!parts.AccountName || !parts.AccountKey) return null;
  const endpoint = (parts.TableEndpoint || `https://${parts.AccountName}.table.core.windows.net`).replace(/\/$/, '');
  return { account: parts.AccountName, key: parts.AccountKey, endpoint };
}

/* SharedKeyLite for Table service: StringToSign = Date + "\n" + CanonicalizedResource,
   where the resource is /<account>/<table-or-Tables>. */
function sign(conn, date, resource) {
  const stringToSign = date + '\n/' + conn.account + '/' + resource;
  const sig = crypto.createHmac('sha256', Buffer.from(conn.key, 'base64'))
    .update(stringToSign, 'utf8').digest('base64');
  return 'SharedKeyLite ' + conn.account + ':' + sig;
}

async function tableFetch(conn, method, resource, path, body) {
  const date = new Date().toUTCString();
  const headers = {
    'x-ms-date': date,
    'x-ms-version': '2020-12-06',
    accept: 'application/json;odata=nometadata',
    authorization: sign(conn, date, resource),
  };
  if (body) headers['content-type'] = 'application/json';
  return fetch(conn.endpoint + path, {
    method, headers, body: body ? JSON.stringify(body) : undefined,
  });
}

async function ensureTable(conn) {
  const res = await tableFetch(conn, 'POST', 'Tables', '/Tables', { TableName: TABLE });
  // 201 created, 409 already exists — both fine.
  if (res.status !== 201 && res.status !== 409) throw new Error('table create ' + res.status + ' ' + (await res.text()).slice(0, 300));
}

function validate(body) {
  if (!body || !EVENTS.includes(body.event)) return null;
  const category = String(body.category || 'unknown').toLowerCase();
  if (!CATEGORY_RE.test(category)) return null;
  const source = ['rule', 'ai', 'sample', 'web'].includes(body.source) ? body.source : 'web';
  let comment = '';
  if (body.event === 'feedback') {
    comment = String(body.comment || '').replace(/\s+/g, ' ').trim().slice(0, 500);
    if (!comment) return null;
  }
  return { event: body.event, category, source, comment };
}

function aggregate(entities) {
  const totals = { diagnosed: 0, fixed: 0, stillCrashing: 0, feedback: 0, byCategory: {} };
  for (const e of entities) {
    if (e.source === 'sample' || e.category === 'self-test') continue;
    if (e.type === 'diagnosed') {
      totals.diagnosed++;
      totals.byCategory[e.category] = (totals.byCategory[e.category] || 0) + 1;
    } else if (e.type === 'fixed') totals.fixed++;
    else if (e.type === 'still-crashing') totals.stillCrashing++;
    else if (e.type === 'feedback') totals.feedback++;
  }
  return totals;
}

async function listEvents(conn) {
  const out = [];
  let nextPk = null, nextRk = null;
  for (let page = 0; page < 20; page++) {
    let path = '/' + TABLE + "()?$filter=(PartitionKey%20eq%20'event'%20or%20PartitionKey%20eq%20'feedback')&$select=type,category,source";
    if (nextPk) path += '&NextPartitionKey=' + encodeURIComponent(nextPk) + '&NextRowKey=' + encodeURIComponent(nextRk);
    const res = await tableFetch(conn, 'GET', TABLE + '()', path);
    if (!res.ok) throw new Error('query ' + res.status + ' ' + (await res.text()).slice(0, 300));
    const data = await res.json();
    out.push(...(data.value || []));
    nextPk = res.headers.get('x-ms-continuation-nextpartitionkey');
    nextRk = res.headers.get('x-ms-continuation-nextrowkey');
    if (!nextPk) break;
  }
  return out;
}

module.exports = async function (context, req) {
  const conn = parseConnection(process.env.STATS_STORAGE_CONNECTION);
  if (!conn) {
    context.res = { status: 503, body: { error: 'stats not configured' } };
    return;
  }
  try {
    await ensureTable(conn);
    if (req.method === 'GET') {
      const totals = aggregate(await listEvents(conn));
      context.res = {
        status: 200,
        headers: { 'cache-control': 'public, max-age=60' },
        body: totals,
      };
      return;
    }
    // Rate-limit writes per client so counts/feedback cannot be spammed.
    const nowMs = Date.now();
    const clientId = String((req.headers && (req.headers['x-forwarded-for'] || ''))).split(',')[0].trim()
      + '|' + String((req.headers && req.headers['x-session-id']) || '');
    globalThis.__statHits = globalThis.__statHits || new Map();
    const hits = (globalThis.__statHits.get(clientId) || []).filter(t => nowMs - t < 10 * 60 * 1000);
    if (hits.length >= 30) {
      context.res = { status: 429, body: { error: 'rate limited' } };
      return;
    }
    hits.push(nowMs);
    globalThis.__statHits.set(clientId, hits);
    const v = validate(req.body);
    if (!v) {
      context.res = { status: 400, body: { error: 'invalid event' } };
      return;
    }
    const now = new Date();
    const entity = {
      PartitionKey: v.event === 'feedback' ? 'feedback' : 'event',
      RowKey: now.toISOString() + '-' + crypto.randomBytes(6).toString('hex'),
      type: v.event,
      category: v.category,
      source: v.source,
      day: now.toISOString().slice(0, 10),
    };
    if (v.comment) entity.comment = v.comment;
    const res = await tableFetch(conn, 'POST', TABLE, '/' + TABLE, entity);
    if (!res.ok) throw new Error('insert ' + res.status + ' ' + (await res.text()).slice(0, 300));
    context.res = { status: 201, body: { ok: true } };
  } catch (e) {
    context.log && context.log('stats error', e && e.message);
    context.res = { status: 502, body: { error: 'stats unavailable' } };
  }
};

module.exports._test = { parseConnection, sign, validate, aggregate };
