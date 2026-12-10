/*
 * Vercel serverless function: a small proxy to the TMDB API.
 *
 * The browser calls  /api/tmdb?path=/movie/popular&page=2
 * and this function forwards it to TMDB, adding the secret key from the
 * TMDB_API_KEY environment variable. The key never reaches the browser or GitHub.
 *
 * Only the read-only endpoints this site uses are allowed, so the proxy
 * can't be used as an open relay to the rest of the TMDB API.
 */
const ALLOWED_PATHS = [
  /^\/configuration$/,
  /^\/genre\/movie\/list$/,
  /^\/trending\/movie\/(day|week)$/,
  /^\/movie\/(popular|top_rated|upcoming|now_playing)$/,
  /^\/movie\/\d+$/,
  /^\/discover\/movie$/,
  /^\/search\/movie$/,
];

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'GET') {
    res.statusCode = 405;
    return res.end(JSON.stringify({ error: 'Method not allowed' }));
  }

  const key = (process.env.TMDB_API_KEY || '').trim();
  if (!key) {
    res.statusCode = 500;
    return res.end(JSON.stringify({ code: 'MISSING_KEY', error: 'TMDB_API_KEY is not set on the server.' }));
  }

  const incoming = new URL(req.url, 'http://localhost');
  const path = incoming.searchParams.get('path') || '';
  if (!ALLOWED_PATHS.some((re) => re.test(path))) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ error: 'Path not allowed' }));
  }

  const target = new URL('https://api.themoviedb.org/3' + path);
  for (const [k, v] of incoming.searchParams) {
    if (k !== 'path' && k !== 'api_key') target.searchParams.set(k, v);
  }
  const headers = { accept: 'application/json' };
  // v4 Read Access Token (JWT) goes in a header; v3 API key goes in the query string.
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  else target.searchParams.set('api_key', key);

  try {
    const upstream = await fetch(target, { headers });
    const body = await upstream.text();
    if (upstream.status === 401) {
      res.statusCode = 500;
      return res.end(JSON.stringify({ code: 'INVALID_KEY', error: 'TMDB rejected the server’s TMDB_API_KEY.' }));
    }
    if (upstream.ok) {
      // Let Vercel's CDN cache responses: faster for visitors, fewer calls to TMDB.
      res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
    }
    res.statusCode = upstream.status;
    return res.end(body);
  } catch {
    res.statusCode = 502;
    return res.end(JSON.stringify({ error: 'Could not reach TMDB.' }));
  }
};
