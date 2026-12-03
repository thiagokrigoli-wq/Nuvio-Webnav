/**
 * Cloudflare Worker — CORS Proxy privado para o Nuvio Web
 * Permite usar a API do TorBox (api.torbox.app) e addons Stremio sem CORS no GitHub Pages / iOS Safari.
 *
 * Como publicar gratuitamente (1 minuto):
 * 1. Acesse https://dash.cloudflare.com -> Workers & Pages -> Create -> Create Worker
 * 2. Cole este código, clique em Deploy
 * 3. Copie a URL do worker (ex: https://meu-nuvio-proxy.usuario.workers.dev/?url=)
 * 4. Cole em Nuvio Web -> Configurações -> CORS Proxy URL e ative a chave.
 */
export default {
  async fetch(request) {
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Max-Age': '86400',
    };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const reqUrl = new URL(request.url);
    const target = reqUrl.searchParams.get('url');

    if (!target) {
      return new Response(
        JSON.stringify({ ok: true, usage: '?url=https://exemplo.com/...' }),
        {
          status: 200,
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

    const forwardHeaders = new Headers();
    for (const [k, v] of request.headers.entries()) {
      const lower = k.toLowerCase();
      if (
        lower === 'host' ||
        lower === 'origin' ||
        lower === 'referer' ||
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

    const upstream = await fetch(parsedTarget.toString(), init);
    const respHeaders = new Headers(upstream.headers);
    Object.entries(corsHeaders).forEach(([k, v]) => respHeaders.set(k, v));

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: respHeaders,
    });
  },
};
