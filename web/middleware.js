// Vercel Routing Middleware, for one path. Vercel knows each visitor's rough, city-level position
// (from their network) but doesn't pass it along when it forwards /api to the API on Render. For
// the first-visit city guess only, hand those headers on. Nothing is stored anywhere.
export const config = { matcher: "/api/whereabouts" }

const API = "https://palate-passport-api.onrender.com"

export default async function middleware(request) {
  const url = new URL(request.url)
  const headers = { accept: "application/json" }
  for (const k of ["x-vercel-ip-latitude", "x-vercel-ip-longitude", "x-vercel-ip-city"]) {
    const v = request.headers.get(k)
    if (v) headers[k] = v
  }
  const res = await fetch(`${API}/api/whereabouts${url.search}`, { headers })
  // A fresh response: fetch has already unpacked the body, so the API's content-encoding header
  // would make the browser try to unpack it again.
  return new Response(res.status === 204 ? null : await res.text(), {
    status: res.status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  })
}
