// jenikai.app/turn：通話の中継（TURN）を使うための、短い時間だけの合言葉を渡す。
// 携帯の回線どうし（4G・5G）は端末を直接つなげないことが多く、そのときは中継を通す（中身は2人のあいだで暗号化されたまま、中継には読めない）。
// 中継は Cloudflare の TURN。長く使える鍵（TURN_KEY_ID・TURN_KEY_TOKEN）は Cloudflare の秘密の欄にだけ置き、端末には1時間だけの合言葉を渡す。
const CORS = {"access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS", "cache-control": "no-store", "content-type": "application/json"};
const out = (status, body) => new Response(JSON.stringify(body), {status, headers: CORS});
// 同じところから立て続けに取られないように（書き込みに数えない一時置き場で数える）
async function limited(key, sec) {
  try { const c = globalThis.caches && caches.default; if (!c) return false; const u = "https://jenikai.app/__rl/" + key;
    if (await c.match(u)) return true; await c.put(u, new Response("1", {headers: {"cache-control": `max-age=${sec}`}})); return false; } catch (e) { return false; } }
// ブラウザでは使えない道（53番）は除く：集めるのを待たせるだけになるため
export function clean(list) {
  const arr = [].concat(list || []).filter(s => s && typeof s === "object");
  return arr.map(s => ({...s, urls: [].concat(s.urls || []).filter(u => typeof u === "string" && /^(stun|turns?):/.test(u) && !/:53(\?|$)/.test(u))})).filter(s => s.urls.length);
}
export async function onRequest({request, env}) {
  if (request.method === "OPTIONS") return new Response(null, {status: 204, headers: CORS});
  if (request.method !== "GET") return out(405, {});
  if (!env.TURN_KEY_ID || !env.TURN_KEY_TOKEN) return out(503, {});
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (ip && await limited("turn/" + ip, 3)) return out(429, {});
  let r; try {
    r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(env.TURN_KEY_ID)}/credentials/generate-ice-servers`, {method: "POST",
      headers: {"authorization": `Bearer ${env.TURN_KEY_TOKEN}`, "content-type": "application/json"}, body: JSON.stringify({ttl: 3600})});
  } catch (e) { return out(502, {}); }
  if (!r.ok) return out(502, {});
  let j; try { j = await r.json(); } catch (e) { return out(502, {}); }
  const iceServers = clean(j && j.iceServers);
  if (!iceServers.some(s => s.username && s.credential)) return out(502, {});
  return out(200, {iceServers});
}
