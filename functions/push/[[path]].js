// 知らせの窓口（jenikai.app/push/…）：アプリを閉じていても、友達からの「電話・会話が来ています」だけを届ける。
// 窓口が知っているのは「箱（でたらめな番号）」と「その箱に知らせてよい切符の指紋」だけ。
// だれからだれへか・中身・名前・公開鍵は知らない。切符は、箱の持ち主が友達ひとりずつに封をした会話で渡す。
// 友達でなくなったら、その切符の指紋は箱から外れる（その人からは知らせられない）。
const HOSTS = /^(web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
const HEX64 = /^[0-9a-f]{64}$/, HEX32 = /^[0-9a-f]{32}$/, HEX96 = /^[0-9a-f]{96}$/, B64U = /^[A-Za-z0-9_-]+$/;
// 書き込みを減らす（無料の範囲を広く使う）：
// ・新しい切符（v2）は「箱の番号＋しるし」。切符ごとのしまい場所を作らず、箱1つの書き込みで済む
// ・送りすぎ止めは、書き込みに数えない一時置き場（Cache）で数える
const RL = "https://jenikai.app/__rl/";
async function limited(key, sec) {
  try { const c = globalThis.caches && caches.default; if (!c) return false;
    if (await c.match(RL + key)) return true;
    await c.put(RL + key, new Response("1", {headers: {"cache-control": `max-age=${sec}`}})); return false; } catch (e) { return false; } }
const MAXT = 300;   // 1つの箱に入れられる切符（友達）の数
const te = new TextEncoder();
const b64u = u8 => btoa(String.fromCharCode(...new Uint8Array(u8))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const ub64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const hex = u8 => [...new Uint8Array(u8)].map(b => b.toString(16).padStart(2, "0")).join("");
const sha = async s => hex(await crypto.subtle.digest("SHA-256", te.encode(s)));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const CORS = {"access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type", "cache-control": "no-store"};
const reply = (status, body = "") => new Response(status === 204 ? null : body, {status, headers: {...CORS, "content-type": "text/plain; charset=utf-8"}});

// 窓口の名乗り（VAPID）：知らせの配達所（Apple・Google など）に「jeni の窓口から」と示す署名
const pubOf = jwk => b64u(cat(new Uint8Array([4]), ub64u(jwk.x), ub64u(jwk.y)));
async function vapid(jwk, endpoint) {
  const aud = new URL(endpoint).origin, head = b64u(te.encode(JSON.stringify({typ: "JWT", alg: "ES256"})));
  const body = b64u(te.encode(JSON.stringify({aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "https://jenikai.app"})));
  const key = await crypto.subtle.importKey("jwk", {kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, d: jwk.d}, {name: "ECDSA", namedCurve: "P-256"}, false, ["sign"]);
  const sig = await crypto.subtle.sign({name: "ECDSA", hash: "SHA-256"}, key, te.encode(head + "." + body));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${pubOf(jwk)}`;
}
// 中身の封（RFC 8291 aes128gcm）：配達所にも中身は読めない
async function seal(sub, text) {
  const ua = ub64u(sub.keys.p256dh), auth = ub64u(sub.keys.auth);
  const as = await crypto.subtle.generateKey({name: "ECDH", namedCurve: "P-256"}, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", as.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", ua, {name: "ECDH", namedCurve: "P-256"}, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({name: "ECDH", public: uaKey}, as.privateKey, 256));
  const hkdf = async (salt, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({name: "HKDF", hash: "SHA-256", salt, info},
    await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]), n * 8));
  const ikm = await hkdf(auth, shared, cat(te.encode("WebPush: info\0"), ua, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const k = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({name: "AES-GCM", iv: nonce}, k, cat(te.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([65]), asPub, ct);
}
const subOk = s => { try { const u = new URL(s.endpoint);
  return u.protocol === "https:" && HOSTS.test(u.hostname) && s.endpoint.length < 600 && B64U.test(s.keys.p256dh) && ub64u(s.keys.p256dh).length === 65 && B64U.test(s.keys.auth) && ub64u(s.keys.auth).length === 16; } catch (e) { return false; } };

async function box(env, d) {
  if (!HEX32.test(d.id || "") || !HEX64.test(d.sec || "")) return reply(400);
  const kv = env.PUSH, key = "b:" + d.id, old = await kv.get(key, "json"), s = await sha(d.sec);
  if (old && old.s !== s) return reply(403);   // 箱を変えられるのは、箱を作った端末だけ
  const drop = async ts => { for (const t of ts) await kv.delete("t:" + t); };
  if (d.off) { if (old) { if (old.v !== 2) await drop(old.t || []); await kv.delete(key); } return reply(204); }
  if (!d.sub || typeof d.sub !== "object" || !d.sub.keys || !subOk(d.sub)) return reply(400);
  const ts = Array.isArray(d.t) ? [...new Set(d.t)] : [];
  if (ts.length > MAXT || !ts.every(t => HEX64.test(t))) return reply(400);
  const was = old ? old.t || [] : [], v2 = d.v === 2, wasV2 = !!(old && old.v === 2);
  if (v2) { if (old && !wasV2) await drop(was); }   // 新しい切符：前の形の切符のしまい場所は片づける（1回だけ）
  else { await drop(wasV2 ? [] : was.filter(t => !ts.includes(t))); for (const t of ts) if (wasV2 || !was.includes(t)) await kv.put("t:" + t, d.id); }
  const rec = JSON.stringify({s, sub: {endpoint: d.sub.endpoint, keys: {p256dh: d.sub.keys.p256dh, auth: d.sub.keys.auth}}, t: ts, ...(v2 ? {v: 2} : {})});
  if (!old || JSON.stringify(old) !== rec) await kv.put(key, rec);   // 変わっていなければ書かない
  return reply(204);
}
async function send(env, d) {
  const t = d.t || "";
  if (!(HEX64.test(t) || HEX96.test(t)) || !["call", "msg"].includes(d.ty)) return reply(400);
  const kv = env.PUSH, h = await sha(t), id = HEX96.test(t) ? t.slice(0, 32) : await kv.get("t:" + h);
  if (!id) return reply(204);   // 切符が箱にない（友達でない・知らせを止めた）：何もしない（あるかないかも答えない）
  const b = await kv.get("b:" + id, "json");
  if (!b || !(b.t || []).includes(h)) return reply(204);   // 箱に、その切符の指紋がない
  if (await limited(d.ty + "/" + h, 60)) return reply(204);   // 同じ人から同じ種類は、1分に1回まで
  const jwk = JSON.parse(env.VAPID);
  const res = await fetch(b.sub.endpoint, {method: "POST", body: await seal(b.sub, JSON.stringify({ty: d.ty, f: h.slice(0, 16)})),   // f：どの切符か（端末の中の表で、だれからかが分かる。封の中なので配達所には読めない）
    headers: {"authorization": await vapid(jwk, b.sub.endpoint), "content-encoding": "aes128gcm", "content-type": "application/octet-stream",
      "ttl": d.ty === "call" ? "60" : "86400", "urgency": "high"}});
  if (res.status === 404 || res.status === 410) { if (b.v !== 2) for (const x of b.t || []) await kv.delete("t:" + x); await kv.delete("b:" + id); }   // 端末が知らせを止めた：箱ごと片づける
  return reply(204);
}
export async function onRequest({request, env, params}) {
  const p = [].concat(params.path || []).join("/"), m = request.method;
  if (m === "OPTIONS") return new Response(null, {status: 204, headers: CORS});
  if (!env.VAPID || !env.PUSH) return reply(503);
  if (p === "key" && m === "GET") return reply(200, pubOf(JSON.parse(env.VAPID)));
  if (m !== "POST" || !["sub", "send"].includes(p)) return reply(404);
  const raw = await request.text(); if (raw.length > 30000) return reply(413);
  let d; try { d = JSON.parse(raw); } catch (e) { return reply(400); }
  if (!d || typeof d !== "object") return reply(400);
  return p === "sub" ? box(env, d) : send(env, d);
}
