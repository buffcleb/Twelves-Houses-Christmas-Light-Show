// Cloudflare runs this for requests under /music. It keeps other sites and pasted links from using the songs,
// so they don't spend your traffic. It is a courtesy fence, not copy protection.

const isSong = (path) => /^\/+music(\/|$)/i.test(path) || /\.(mp3|m4a|wav|flac|ogg)$/i.test(path);

// The show may load them; a pasted link, a new tab or another website may not.
function fromTheShow(request, url) {
  const site = request.headers.get('Sec-Fetch-Site');
  if (site !== null) return site === 'same-origin' && /^(empty|audio)$/.test(request.headers.get('Sec-Fetch-Dest') ?? '');
  try { return new URL(request.headers.get('Referer')).origin === url.origin; } catch { return false; }   // older browsers
}

// Cloudflare's file server ignores Range requests, and Safari will not read a song's length without them.
async function part(range, found) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(range ?? '');
  if (found.status !== 200 || !m || (!m[1] && !m[2])) return new Response(found.body, found);
  const all = await found.arrayBuffer(), size = all.byteLength;
  const from = m[1] ? +m[1] : Math.max(0, size - +m[2]);
  const to = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
  const headers = new Headers(found.headers);
  headers.delete('Content-Length');
  if (from > to) { headers.set('Content-Range', `bytes */${size}`); return new Response(null, { status: 416, headers }); }
  headers.set('Content-Range', `bytes ${from}-${to}/${size}`);
  headers.set('Accept-Ranges', 'bytes');
  return new Response(all.slice(from, to + 1), { status: 206, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { return new Response('Not found\n', { status: 404 }); }
    if (!isSong(path)) return env.ASSETS.fetch(request);
    if (!fromTheShow(request, url)) {
      return new Response('Songs can only be played from the show itself.\n', {
        status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }
    const res = await part(request.headers.get('Range'), await env.ASSETS.fetch(request));
    // Browsers may keep a copy but must ask before using it, so a saved song can't be opened by its link either.
    res.headers.set('Cache-Control', 'private, no-cache');
    res.headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    res.headers.set('X-Content-Type-Options', 'nosniff');
    return res;
  },
};
