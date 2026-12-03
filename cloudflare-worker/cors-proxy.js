/**
 * Cloudflare Worker — CORS Proxy privado para o Nuvio Web
 * Permite usar a API do TorBox (api.torbox.app) e addons Stremio sem CORS no GitHub Pages / iOS Safari.
 *
 * Como publicar gratuitamente (1 minuto):
 * 1. Acesse https://dash.cloudflare.com -> Workers & Pages -> Create -> Create Worker
 * 2. Cole este código e clique em Deploy
 * 3. (Recomendado) Em Settings -> Variables and Secrets, configure:
 *    - ALLOWED_ORIGINS: lista separada por vírgula dos seus domínios autorizados
 *      (ex: https://thiagokrigoli-wq.github.io,http://localhost:4173,http://localhost:5173)
 *    - PROXY_TOKEN (opcional): segredo para exigir ?token=SEGREDO na URL do proxy
 *      (use no Nuvio Web como: https://seu-worker.workers.dev/?token=SEGREDO&url=)
 */
function isBlockedPrivateHostname(hostname) {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (/^127\./.test(lower) || /^10\./.test(lower) || /^0\./.test(lower)) return true;
  if (/^169\.254\./.test(lower)) return true;
  if (/^192\.168\./.test(lower)) return true;
  const match172 = lower.match(/^172\.(\d+)\./);
  if (match172 && Number(match172[1]) >= 16 && Number(match172[1]) <= 31) return true;
  if (/^(fc|fd|fe80)/i.test(lower)) return true;
  return false;
}

export default {
  async fetch(request, env = {}) {
    const allowedList = String(env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim().replace(/\/$/, ''))
      .filter(Boolean);

    const reqOrigin = (request.headers.get('Origin') || '').replace(/\/$/, '');
    let refOrigin = '';
    const refHeader = request.headers.get('Referer');
    if (refHeader) {
      try {
        refOrigin = new URL(refHeader).origin.replace(/\/$/, '');
      } catch {
        refOrigin = '';
      }
    }
    const callerOrigin = reqOrigin || refOrigin;

    const originAllowed =
      allowedList.length === 0 || (Boolean(callerOrigin) && allowedList.includes(callerOrigin));

    const requestedHeaders = request.headers.get('Access-Control-Request-Headers');
    const corsOrigin = allowedList.length > 0 ? (originAllowed ? callerOrigin : 'null') : '*';
    const corsHeaders = {
      'Access-Control-Allow-Origin': corsOrigin,
      'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers':
        requestedHeaders ||
        'Authorization, Content-Type, Range, If-Range, Accept, X-Requested-With, X-Proxy-Token',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, Content-Type',
      'Access-Control-Max-Age': '86400',
      ...(allowedList.length > 0 ? { Vary: 'Origin' } : {}),
    };

    if (request.method === 'OPTIONS') {
      if (!originAllowed) {
        return new Response('Origin not allowed', { status: 403, headers: corsHeaders });
      }
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (!originAllowed) {
      return new Response(JSON.stringify({ ok: false, error: 'Origin not allowed' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const reqUrl = new URL(request.url);
    const requiredToken = String(env.PROXY_TOKEN || '').trim();
    if (requiredToken) {
      const providedToken =
        request.headers.get('x-proxy-token') || reqUrl.searchParams.get('token') || '';
      if (providedToken !== requiredToken) {
        return new Response(JSON.stringify({ ok: false, error: 'Unauthorized proxy token' }), {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    const target = reqUrl.searchParams.get('url');

    if (!target) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: 'Missing ?url= parameter',
          usage: '?url=https://exemplo.com/...',
        }),
        {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        },
      );
    }

    let parsedTarget;
    try {
      parsedTarget = new URL(target);
      if (parsedTarget.protocol !== 'http:' && parsedTarget.protocol !== 'https:') {
        throw new Error('Protocolo inválido');
      }
    } catch {
      return new Response('URL de destino inválida', { status: 400, headers: corsHeaders });
    }

    if (isBlockedPrivateHostname(parsedTarget.hostname)) {
      return new Response(
        JSON.stringify({ ok: false, error: 'Private/local target addresses are blocked' }),
        {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        },
      );
    }

    const forwardHeaders = new Headers();
    for (const [k, v] of request.headers.entries()) {
      const lower = k.toLowerCase();
      if (
        lower === 'host' ||
        lower === 'origin' ||
        lower === 'referer' ||
        lower === 'x-proxy-token' ||
        lower.startsWith('cf-') ||
        lower.startsWith('x-forwarded-')
      ) {
        continue;
      }
      forwardHeaders.set(k, v);
    }

    const init = {
      method: request.method,
      headers: forwardHeaders,
      redirect: 'follow',
    };

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      init.body = request.body;
    }

    try {
      const upstream = await fetch(parsedTarget.toString(), init);
      const respHeaders = new Headers(upstream.headers);
      respHeaders.delete('access-control-allow-credentials');
      respHeaders.delete('set-cookie');
      Object.entries(corsHeaders).forEach(([k, v]) => respHeaders.set(k, v));

      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: respHeaders,
      });
    } catch (err) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: err instanceof Error ? err.message : 'Upstream fetch failed',
        }),
        {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        },
      );
    }
  },
};
