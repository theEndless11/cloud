/**
 * Cloudflare Worker — Bot Detection + SSR Routing
 *
 * How it works:
 *   - Real users  → served by Hostinger (fast static SPA), no change
 *   - Bots/crawlers → proxied to Render relay server for SSR HTML
 *
 * Deploy:
 *   1. Go to https://dash.cloudflare.com → Workers & Pages → Create Worker
 *   2. Paste this file
 *   3. Set your domain (endless.sbs) to use Cloudflare DNS
 *   4. Add a Worker Route: endless.sbs/* → this worker
 *
 * Environment variables to set in Worker settings:
 *   RENDER_URL  = https://interpoll.onrender.com  (your Render relay server)
 */

// ─── Bot User-Agent patterns ──────────────────────────────────────────────────
const BOT_PATTERNS = [
  // Search engines
  'googlebot', 'bingbot', 'slurp', 'duckduckbot', 'baiduspider',
  'yandexbot', 'sogou', 'exabot', 'facebot', 'ia_archiver',
  // Social media crawlers (for link previews)
  'facebookexternalhit', 'twitterbot', 'linkedinbot', 'whatsapp',
  'telegrambot', 'discordbot', 'slackbot', 'redditbot',
  'pinterest', 'vkshare', 'w3c_validator', 'applebot',
  // Generic crawlers
  'crawler', 'spider', 'bot/', 'scraper', 'preview',
];

// Only these paths need SSR — everything else goes to Hostinger
const SSR_PATHS = [
  /^\/post\/[^/]+$/,
  /^\/vote\/[^/]+$/,
  /^\/sitemap\.xml$/,
  /^\/robots\.txt$/,
];

function isBot(userAgent) {
  if (!userAgent) return false;
  const ua = userAgent.toLowerCase();
  return BOT_PATTERNS.some(pattern => ua.includes(pattern));
}

function needsSSR(pathname) {
  return SSR_PATHS.some(pattern => pattern.test(pathname));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const userAgent = request.headers.get('user-agent') || '';
    const RENDER_URL = env.RENDER_URL || 'https://interpoll.onrender.com';

    // Always proxy API and auth routes to Render
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) {
      const renderRequest = new Request(
        `${RENDER_URL}${url.pathname}${url.search}`,
        { method: request.method, headers: request.headers, body: request.body }
      );
      return fetch(renderRequest);
    }

    // Bots hitting SSR paths → proxy to Render for full HTML with meta tags
    if (isBot(userAgent) && needsSSR(url.pathname)) {
      console.log(`[BOT] ${userAgent.slice(0, 50)} → SSR: ${url.pathname}`);
      const renderRequest = new Request(
        `${RENDER_URL}${url.pathname}${url.search}`,
        { method: 'GET', headers: { 'User-Agent': userAgent, 'X-Forwarded-For': request.headers.get('cf-connecting-ip') || '' } }
      );
      const response = await fetch(renderRequest);
      // Add CORS headers for good measure
      const newHeaders = new Headers(response.headers);
      newHeaders.set('X-SSR', 'true');
      return new Response(response.body, { status: response.status, headers: newHeaders });
    }

    // Real users → pass through to Hostinger (origin server)
    // Cloudflare will serve the static SPA from Hostinger as normal
    return fetch(request);
  },
};
