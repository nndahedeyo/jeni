// 通話の中継の合言葉（functions/turn.js）を手元で確かめる。本物の Cloudflare には問い合わせない
// 使い方: node tests/turn.unit.js
const fs = require("fs"), path = require("path"), os = require("os");
const log = []; const check = (l, c) => { if (!c) process.exitCode = 1; log.push((c ? "OK  " : "NG  ") + l); };
(async () => {
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "jturn-")), "turn.mjs"); fs.copyFileSync(path.resolve(__dirname, "..", "functions", "turn.js"), tmp);
  const {onRequest, clean} = await import(tmp);
  const cm = new Map(); globalThis.caches = {default: {match: async u => cm.has(String(u)) ? new Response("1") : undefined, put: async u => { cm.set(String(u), 1); }}};
  const env = {TURN_KEY_ID: "kid123", TURN_KEY_TOKEN: "secret-token"}, asked = [];
  const CF = {iceServers: [{urls: ["stun:stun.cloudflare.com:3478", "stun:stun.cloudflare.com:53"]}, {urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turn:turn.cloudflare.com:53?transport=udp", "turn:turn.cloudflare.com:3478?transport=tcp", "turns:turn.cloudflare.com:5349?transport=tcp", "turns:turn.cloudflare.com:443?transport=tcp"], username: "u1", credential: "c1"}]};
  globalThis.fetch = async (u, o) => { asked.push({u: String(u), o}); return new Response(JSON.stringify(CF), {status: 201}); };
  const get = (ip = "1.1.1.1", m = "GET", e = env) => onRequest({request: new Request("https://jenikai.app/turn", {method: m, headers: {"cf-connecting-ip": ip}}), env: e});
  const r = await get(), j = await r.json();
  check("合言葉を Cloudflare の TURN から1時間だけでもらう（長く使える鍵は端末へ渡さない）", r.status === 200 && asked.length === 1 && asked[0].u.includes("/turn/keys/kid123/credentials/generate-ice-servers") && asked[0].o.headers.authorization === "Bearer secret-token" && JSON.parse(asked[0].o.body).ttl === 3600 && !JSON.stringify(j).includes("secret-token"));
  check("中継の道（UDP・TCP・443 の TLS）と合言葉がそろう", j.iceServers.some(s => s.username === "u1" && s.credential === "c1" && s.urls.includes("turns:turn.cloudflare.com:443?transport=tcp") && s.urls.includes("turn:turn.cloudflare.com:3478?transport=udp")));
  check("ブラウザで使えない53番の道は除く（集めるのを待たせない）", !j.iceServers.some(s => s.urls.some(u => /:53(\?|$)/.test(u))) && j.iceServers.some(s => s.urls.includes("turns:turn.cloudflare.com:5349?transport=tcp")));
  check("同じところから立て続けには渡さない", (await get()).status === 429 && asked.length === 1 && (await get("2.2.2.2")).status === 200);
  check("鍵がないあいだは渡さない", (await get("3.3.3.3", "GET", {})).status === 503);
  check("GET 以外は受けない", (await get("4.4.4.4", "POST")).status === 405);
  globalThis.fetch = async () => new Response("no", {status: 401});
  check("Cloudflare が断ったら、合言葉なし（端末は前の公開 TURN に切りかえる）", (await get("5.5.5.5")).status === 502);
  globalThis.fetch = async () => new Response(JSON.stringify({iceServers: [{urls: ["stun:x"]}]}), {status: 201});
  check("合言葉のない答えは渡さない", (await get("6.6.6.6")).status === 502);
  check("形のおかしい道は除く", JSON.stringify(clean([{urls: ["javascript:x", "turn:a:3478"]}, null, {urls: []}])) === JSON.stringify([{urls: ["turn:a:3478"]}]));
  console.log(log.join("\n"));
})().catch(e => { console.log(log.join("\n")); console.log("NG  例外: " + e.message); process.exitCode = 1; });
