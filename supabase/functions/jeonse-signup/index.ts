const allowedOrigins = new Set([
  'https://jeonse-helper.onrender.com',
  'http://localhost:8080',
  'http://127.0.0.1:8080',
]);
const usernamePattern = /^[a-z0-9_]{3,24}$/i;
const usernameDomain = 'accounts.jeonse-helper.invalid';
const encoder = new TextEncoder();
let rateWindow = 0;
let total = 0;
const requestsByIp = new Map<string, number>();

Deno.serve(async (request) => {
  const origin = request.headers.get('origin');
  if (!origin || !allowedOrigins.has(origin)) return new Response(null, { status: 403 });
  const headers = {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'content-type, apikey',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  const respond = (status: number) => new Response(null, { status, headers });
  if (request.method === 'OPTIONS') return respond(204);
  if (request.method !== 'POST') return respond(405);
  if (!request.body || !request.headers.get('content-type')?.startsWith('application/json')) {
    return respond(400);
  }
  if (Number(request.headers.get('content-length')) > 2048) return respond(413);

  const now = Date.now();
  if (now >= rateWindow) {
    rateWindow = now + 60_000;
    requestsByIp.clear();
    total = 0;
  }
  const ip = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || '';
  const count = requestsByIp.get(ip) ?? 0;
  if (total >= 90 || (ip && count >= 8)) return respond(429);
  total += 1;
  if (ip) requestsByIp.set(ip, count + 1);

  let payload: Record<string, unknown>;
  try {
    const reader = request.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let body = '';
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > 2048) {
        await reader.cancel();
        return respond(413);
      }
      body += decoder.decode(part.value, { stream: true });
    }
    payload = JSON.parse(body + decoder.decode());
    if (!payload || typeof payload !== 'object') return respond(400);
  } catch {
    return respond(400);
  }
  const { username, password, name } = payload;
  if (typeof username !== 'string' || !usernamePattern.test(username) ||
      typeof name !== 'string' || !name.trim() || name.trim().length > 40 ||
      typeof password !== 'string' || password.length < 8 ||
      encoder.encode(password).byteLength > 72) {
    return respond(400);
  }
  const authUrl = Deno.env.get('SUPABASE_URL');
  const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!authUrl || !secret) return respond(503);
  const upstream = await fetch(authUrl + '/auth/v1/admin/users', {
    method: 'POST',
    headers: {
      apikey: secret,
      Authorization: 'Bearer ' + secret,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: username.toLowerCase() + '@' + usernameDomain,
      password,
      email_confirm: true,
      user_metadata: { full_name: name.trim() },
    }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (upstream?.ok) return respond(201);
  if (upstream?.status === 429) return respond(429);
  const error = await upstream?.json().catch(() => null);
  if (error?.error_code === 'email_exists' || error?.error_code === 'user_already_exists') {
    return respond(409);
  }
  if (error?.error_code === 'weak_password') return respond(422);
  return respond(502);
});
