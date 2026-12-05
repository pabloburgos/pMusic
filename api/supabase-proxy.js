const ALLOWED_SUPABASE_HOST = 'zlaxnxkfwngmwqnqnqtu.supabase.co';
const MAX_BODY_BYTES = 4 * 1024 * 1024;
const ALLOW_HEADERS = [
  'apikey',
  'authorization',
  'content-type',
  'accept',
  'prefer',
  'range',
  'x-client-info',
  'accept-profile',
  'content-profile',
  'x-supabase-api-version',
];

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, HEAD, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, apikey, Prefer, Range, X-Client-Info, Accept-Profile, Content-Profile, X-Supabase-Api-Version, Accept, Cache-Control'
  );
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Content-Range, Content-Length, Content-Type, Content-Profile, X-Total-Count'
  );
}

async function readRequestBody(req, method) {
  if (method === 'GET' || method === 'HEAD') return undefined;
  if (Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') return Buffer.from(req.body, 'utf-8');
  if (req.body && typeof req.body === 'object') {
    return Buffer.from(JSON.stringify(req.body), 'utf-8');
  }
  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      const err = new Error('Payload demasiado grande');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(buf);
  }
  return chunks.length > 0 ? Buffer.concat(chunks) : undefined;
}

export default async function handler(req, res) {
  setCorsHeaders(res);
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || '/', 'https://pmusic-olive.vercel.app');
  const rawTarget = (reqUrl.searchParams.get('target') || '').trim();
  let parsedTarget;
  try {
    parsedTarget = new URL(rawTarget);
  } catch {
    res.statusCode = 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'URL destino inválida para proxy Supabase' }));
    return;
  }

  if (
    parsedTarget.protocol !== 'https:' ||
    parsedTarget.hostname.toLowerCase() !== ALLOWED_SUPABASE_HOST
  ) {
    res.statusCode = 403;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Host destino no permitido' }));
    return;
  }

  const forwardHeaders = {};
  for (const hName of ALLOW_HEADERS) {
    const hVal = req.headers?.[hName];
    if (typeof hVal === 'string' && hVal.length > 0) {
      forwardHeaders[hName] = hVal;
    } else if (Array.isArray(hVal) && hVal.length > 0) {
      forwardHeaders[hName] = hVal.join(', ');
    }
  }

  let bodyBytes;
  try {
    bodyBytes = await readRequestBody(req, method);
  } catch (readErr) {
    res.statusCode = readErr?.statusCode || 400;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: readErr?.message || 'Error leyendo petición' }));
    return;
  }

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 15000);
  try {
    const upstream = await fetch(parsedTarget.toString(), {
      method,
      headers: forwardHeaders,
      body: bodyBytes && bodyBytes.byteLength > 0 ? new Uint8Array(bodyBytes) : undefined,
      signal: ac.signal,
    });
    setCorsHeaders(res);
    res.statusCode = upstream.status;
    const upCtype = upstream.headers.get('content-type');
    if (upCtype) res.setHeader('Content-Type', upCtype);
    const upRange = upstream.headers.get('content-range');
    if (upRange) res.setHeader('Content-Range', upRange);
    const upProfile = upstream.headers.get('content-profile');
    if (upProfile) res.setHeader('Content-Profile', upProfile);
    const resBuf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Length', String(resBuf.byteLength));
    res.end(resBuf);
  } catch (proxyErr) {
    setCorsHeaders(res);
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        error: proxyErr instanceof Error ? proxyErr.message : 'Error conectando con Supabase',
      })
    );
  } finally {
    clearTimeout(timer);
  }
}
