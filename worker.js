/**
 * DoH Gateway — DNS-over-HTTPS proxy on Cloudflare Workers.
 * RFC 8484: POST (application/dns-message) and GET (?dns=base64url).
 * MIT License.
 */

const DEFAULT_UPSTREAM = 'https://cloudflare-dns.com/dns-query';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept',
  // Never let a browser cache a preflight for longer than a day.
  'Access-Control-Max-Age': '86400',
  'Access-Control-Expose-Headers': 'Content-Length, Cache-Control',
};

function jsonError(status, code, message, extra = {}) {
  return new Response(
    JSON.stringify({ status, error: code, message, ...extra }, null, 2),
    {
      status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        ...CORS_HEADERS,
      },
    },
  );
}

function base64UrlToBytes(value) {
  if (!value) return null;
  // Accept both base64url and standard base64; be forgiving about padding.
  const normalised = value.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '');
  const padded = normalised + '='.repeat((4 - (normalised.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function looksLikeDnsMessage(bytes) {
  // A DNS message has at least a 12 byte header and a non-zero question count.
  if (!bytes || bytes.length < 12) return false;
  const qdcount = (bytes[4] << 8) | bytes[5];
  return qdcount > 0;
}

async function handleDnsQuery(request, env) {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method !== 'GET' && request.method !== 'POST') {
    return jsonError(405, 'method_not_allowed', 'Use GET or POST on /dns-query.', {
      allow: 'GET, POST, OPTIONS',
    });
  }

  let body;
  const upstream = env.DNS_UPSTREAM || DEFAULT_UPSTREAM;
  const upstreamUrl = new URL(upstream);
  // Ask Cloudflare for the binary DNS wire format.
  upstreamUrl.searchParams.set('ct', 'application/dns-message');

  if (request.method === 'POST') {
    const contentType = (request.headers.get('Content-Type') || '').toLowerCase();
    if (!contentType.includes('application/dns-message')) {
      return jsonError(
        415,
        'unsupported_media_type',
        'POST /dns-query needs Content-Type: application/dns-message.',
      );
    }
    body = new Uint8Array(await request.arrayBuffer());
    if (!looksLikeDnsMessage(body)) {
      return jsonError(400, 'bad_dns_message', 'The request body is not a valid DNS message.');
    }
  } else {
    const dnsParam = new URL(request.url).searchParams.get('dns');
    if (!dnsParam) {
      return jsonError(400, 'missing_dns_param', 'GET /dns-query needs a ?dns=<base64url> parameter.');
    }
    try {
      body = base64UrlToBytes(dnsParam);
    } catch {
      return jsonError(400, 'bad_base64url', 'The ?dns parameter is not valid base64url.');
    }
    if (!looksLikeDnsMessage(body)) {
      return jsonError(400, 'bad_dns_message', 'The ?dns parameter does not hold a valid DNS message.');
    }
  }

  let upstreamResponse;
  try {
    upstreamResponse = await fetch(upstreamUrl.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/dns-message',
        Accept: 'application/dns-message',
      },
      body,
      // Cloudflare needs a regional hint for the DoH endpoint.
      cf: { cacheTtl: 300, cacheEverything: false },
    });
  } catch (err) {
    return jsonError(502, 'upstream_unreachable', 'The upstream DoH resolver could not be reached.', {
      detail: String(err && err.message ? err.message : err),
    });
  }

  if (upstreamResponse.status === 429) {
    return jsonError(429, 'upstream_rate_limited', 'The upstream resolver rate limited this worker. Try again shortly.', {
      cors: 'yes',
    });
  }

  if (!upstreamResponse.ok) {
    return jsonError(502, 'upstream_error', 'The upstream DoH resolver returned an error.', {
      upstreamStatus: upstreamResponse.status,
    });
  }

  const answer = await upstreamResponse.arrayBuffer();
  if (!answer || answer.byteLength < 12) {
    return jsonError(502, 'upstream_bad_answer', 'The upstream resolver returned an empty or invalid DNS message.');
  }

  return new Response(answer, {
    status: 200,
    headers: {
      'Content-Type': 'application/dns-message',
      'Cache-Control': 'max-age=300',
      'X-DoH-Upstream': upstreamUrl.origin,
      ...CORS_HEADERS,
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // The Worker checks /dns-query first, so POST never reaches the asset handler.
    if (url.pathname === '/dns-query' || url.pathname === '/dns-query/') {
      return handleDnsQuery(request, env);
    }

    // Small health probe: shows which upstream this deployment uses.
    if (url.pathname === '/healthz') {
      return new Response(
        JSON.stringify(
          {
            status: 'ok',
            upstream: env.DNS_UPSTREAM || DEFAULT_UPSTREAM,
            assets: Boolean(env.ASSETS),
          },
          null,
          2,
        ),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            ...CORS_HEADERS,
          },
        },
      );
    }

    if (env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      try {
        return await env.ASSETS.fetch(request);
      } catch (err) {
        return jsonError(500, 'asset_error', 'The static asset handler failed.', {
          detail: String(err && err.message ? err.message : err),
        });
      }
    }

    return jsonError(404, 'not_found', 'Static assets are not configured for this deployment.');
  },
};
