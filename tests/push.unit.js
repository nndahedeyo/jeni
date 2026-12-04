// 知らせの窓口（functions/push）を手元で確かめる。本物の配達所（Apple・Google）には送らない。
// 使い方: node tests/push.unit.js
const fs = require("fs"), path = require("path"), os = require("os"), nc = require("crypto");
const log = []; const check = (l, c) => { if (!c) process.exitCode = 1; log.push((c ? "OK  " : "NG  ") + l); };
(async () => {
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "jpush-")), "push.mjs");
  fs.copyFileSync(path.resolve(__dirname, "..", "functions", "push", "[[path]].js"), tmp);
  const {onRequest} = await import(tmp);
  const S = crypto.subtle;
  const vk = await S.exportKey("jwk", (await S.generateKey({name: "ECDSA", namedCurve: "P-256"}, true, ["sign", "verify"])).privateKey);
  let W = 0; const kvm = new Map(), PUSH = {get: async (k, t) => { const v = kvm.has(k) ? kvm.get(k) : null; return v && t === "json" ? JSON.parse(v) : v; }, put: async (k, v) => { W++; kvm.set(k, v); }, delete: async k => { W++; kvm.delete(k); }};
  // 書き込みに数えない一時置き場（Cloudflare の Cache）のまね
  const cm = new Map(); globalThis.caches = {default: {match: async u => cm.has(String(u)) ? new Response("1") : undefined, put: async u => { cm.set(String(u), 1); }}};
  const env = {VAPID: JSON.stringify(vk), PUSH};
  const call = async (p, body, m = "POST") => onRequest({request: new Request("https://jenikai.app/push/" + p, {method: m, body: m === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined}), env, params: {path: p.split("/")}});
  // 受け取る端末（ブラウザのまね）：知らせを開く鍵
  const ua = nc.createECDH("prime256v1"); ua.generateKeys(); const auth = nc.randomBytes(16);
  const b64u = b => Buffer.from(b).toString("base64url");
  const sub = {endpoint: "https://fcm.googleapis.com/fcm/send/abc123", keys: {p256dh: b64u(ua.getPublicKey()), auth: b64u(auth)}};
  const sent = []; globalThis.fetch = async (u, o) => { sent.push({u, o}); return new Response("", {status: 201}); };
  const hex = n => nc.randomBytes(n).toString("hex"), sha = s => nc.createHash("sha256").update(s).digest("hex");
  const id = hex(16), sec = hex(32), t1 = hex(32), t2 = hex(32);

  const k = await (await call("key", null, "GET")).text();
  check("窓口の名乗りの公開鍵を出す（65バイト）", Buffer.from(k, "base64url").length === 65);
  check("箱を作る（切符は指紋だけ預ける）", (await call("sub", {id, sec, sub, t: [sha(t1), sha(t2)]})).status === 204 && kvm.get("t:" + sha(t1)) === id && ![...kvm.values()].some(v => v.includes(t1)));
  check("窓口のしまい場所に、公開鍵や名前は入らない（箱の番号・切符の指紋・届け先だけ）", JSON.parse(kvm.get("b:" + id)).s === sha(sec) && !kvm.get("b:" + id).includes(sec));
  check("箱は、作った端末の合言葉がないと変えられない", (await call("sub", {id, sec: hex(32), sub, t: []})).status === 403 && kvm.has("t:" + sha(t1)));
  check("知らない配達所には送らない（よその住所に送らせない）", (await call("sub", {id: hex(16), sec, sub: {...sub, endpoint: "https://evil.example/x"}, t: []})).status === 400);
  check("形の違うものは受けない", (await call("sub", "{oops")).status === 400 && (await call("sub", {id: "x", sec})).status === 400 && (await call("send", {t: "zz", ty: "msg"})).status === 400 && (await call("send", {t: t1, ty: "hack"})).status === 400);

  check("切符があれば、箱の端末へ知らせる", (await call("send", {t: t1, ty: "call"})).status === 204 && sent.length === 1 && sent[0].u === sub.endpoint);
  const o = sent[0].o, h = o.headers;
  check("知らせの種類と急ぎ（電話は60秒で消える）", h["content-encoding"] === "aes128gcm" && h.ttl === "60" && h.urgency === "high");
  { // 窓口の名乗りの署名を確かめる
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h.authorization), body = JSON.parse(Buffer.from(m[2], "base64url"));
    const pub = await S.importKey("raw", Buffer.from(m[4], "base64url"), {name: "ECDSA", namedCurve: "P-256"}, false, ["verify"]);
    check("窓口の名乗り（VAPID）の署名が正しい・宛先は配達所", await S.verify({name: "ECDSA", hash: "SHA-256"}, pub, Buffer.from(m[3], "base64url"), Buffer.from(m[1] + "." + m[2])) && body.aud === "https://fcm.googleapis.com" && body.exp > Date.now() / 1000 && m[4] === k); }
  { // 中身の封を、受け取る端末の鍵で開ける（RFC 8291）
    const buf = Buffer.from(o.body), salt = buf.subarray(0, 16), idl = buf[20], asPub = buf.subarray(21, 21 + idl), ct = buf.subarray(21 + idl);
    const shared = ua.computeSecret(asPub);
    const hk = (s, i, info, n) => Buffer.from(nc.hkdfSync("sha256", i, s, info, n));
    const ikm = hk(auth, shared, Buffer.concat([Buffer.from("WebPush: info\0"), ua.getPublicKey(), asPub]), 32);
    const cek = hk(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16), nonce = hk(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);
    const dc = nc.createDecipheriv("aes-128-gcm", cek, nonce); dc.setAuthTag(ct.subarray(ct.length - 16));
    const pt = Buffer.concat([dc.update(ct.subarray(0, ct.length - 16)), dc.final()]);
    const msg = JSON.parse(pt.subarray(0, pt.length - 1));
    check("中身は封をして送る（受け取る端末だけが開ける）・中身は種類と、どの切符か（指紋の頭）だけ", pt[pt.length - 1] === 2 && msg.ty === "call" && msg.f === sha(t1).slice(0, 16) && Object.keys(msg).length === 2 && !buf.includes(Buffer.from("call"))); }
  check("同じ切符から同じ種類は、1分に1回まで", (await call("send", {t: t1, ty: "call"})).status === 204 && sent.length === 1);
  check("種類が違えば届く（会話）", (await call("send", {t: t1, ty: "msg"})).status === 204 && sent.length === 2 && sent[1].o.headers.ttl === "86400");
  check("箱にない切符からは、何も送らない（あるかないかも答えない）", (await call("send", {t: hex(32), ty: "msg"})).status === 204 && sent.length === 2);
  check("友達でなくなった人の切符は外れる", (await call("sub", {id, sec, sub, t: [sha(t2)]})).status === 204 && !kvm.has("t:" + sha(t1)) && (await call("send", {t: t1, ty: "msg"}), sent.length === 2));
  globalThis.fetch = async (u, o) => { sent.push({u, o}); return new Response("", {status: 410}); };
  await call("send", {t: t2, ty: "msg"});
  check("端末が知らせを止めていたら、箱ごと片づける", sent.length === 3 && !kvm.has("b:" + id) && !kvm.has("t:" + sha(t2)));
  const id2 = hex(16); await call("sub", {id: id2, sec, sub, t: [sha(t1)]});
  check("知らせを止める（箱を消す）", (await call("sub", {id: id2, sec, off: true})).status === 204 && !kvm.has("b:" + id2) && !kvm.has("t:" + sha(t1)));
  check("大きすぎるものは受けない", (await call("sub", "x".repeat(40000))).status === 413);
  check("切符が多すぎる箱は作らない", (await call("sub", {id: hex(16), sec, sub, t: Array.from({length: 301}, () => hex(32))})).status === 400);
  { // 控えの係（sw.js）：知らせが届いたら、端末の中の表で「だれから」を出す
    const L = {}, shown = []; const map = {[sha(t1).slice(0, 16)]: {n: "ふたり", i: "data:image/png;base64,AAAA"}};
    const self = {addEventListener: (k, f) => { L[k] = f; }, registration: {showNotification: async (t, o) => { shown.push([t, o]); }}};
    const caches = {open: async () => ({match: async () => ({json: async () => map})})};
    new Function("self", "caches", fs.readFileSync(path.resolve(__dirname, "..", "tools", "sw.tpl.js"), "utf8"))(self, caches);
    const fire = async d => { let w; L.push({data: {json: () => d}, waitUntil: p => { w = p; }}); await w; };
    await fire({ty: "call", f: sha(t1).slice(0, 16)}); await fire({ty: "msg", f: "0000000000000000"}); await fire({ty: "msg", f: sha(t1).slice(0, 16)});
    check("知らせに、だれからか（名前とアイコン）を出す・電話は電話の知らせ", shown[0][0] === "ふたり さん" && shown[0][1].body === "電話がかかっています" && shown[0][1].icon === "data:image/png;base64,AAAA" && shown[0][1].tag === "jeni-call");
    check("表にない切符からは、名前を出さない（jeni の知らせ）", shown[1][0] === "jeni" && shown[1][1].icon === "icon-192.png" && shown[1][1].body === "新しい会話があります");
    map[sha(t1).slice(0, 16)] = {n: "ふたり", i: "javascript:alert(1)"}; await fire({ty: "msg", f: sha(t1).slice(0, 16)});
    check("表のアイコンは、決まった形の画像だけ使う", shown[3][1].icon === "icon-192.png"); }
  { // 新しい切符（v2）：箱の番号＋しるし。書き込みは箱1つだけ・知らせを送っても書き込まない
    const id3 = hex(16), sec3 = hex(32), a1 = id3 + hex(32), a2 = id3 + hex(32), sub3 = {...sub, endpoint: "https://web.push.apple.com/v2box"};
    let w0 = W; check("v2：箱を作る書き込みは1回だけ（切符ごとのしまい場所を作らない）", (await call("sub", {v: 2, id: id3, sec: sec3, sub: sub3, t: [sha(a1), sha(a2)]})).status === 204 && W - w0 === 1 && !kvm.has("t:" + sha(a1)));
    w0 = W; await call("sub", {v: 2, id: id3, sec: sec3, sub: sub3, t: [sha(a1), sha(a2)]});
    check("v2：同じ中身で登録し直しても書き込まない", W === w0);
    globalThis.fetch = async (u, o) => { sent.push({u, o}); return new Response("", {status: 201}); };
    const n0 = sent.length; w0 = W;
    check("v2：切符で知らせが届き、窓口は何も書き込まない", (await call("send", {t: a1, ty: "msg"})).status === 204 && sent.length === n0 + 1 && sent[n0].u === sub3.endpoint && W === w0);
    check("v2：送りすぎ止め（1分に1回）も書き込みなしで効く", (await call("send", {t: a1, ty: "msg"}), sent.length === n0 + 1) && W === w0);
    check("v2：箱の番号が合っていても、登録していない切符では送らない", (await call("send", {t: id3 + hex(32), ty: "msg"}), sent.length === n0 + 1));
    check("v2：よその箱の番号を作っても送れない", (await call("send", {t: hex(16) + hex(32), ty: "call"}), sent.length === n0 + 1));
    await call("sub", {v: 2, id: id3, sec: sec3, sub: sub3, t: [sha(a2)]});
    check("v2：友達でなくなった人の切符は外れる", (await call("send", {t: a1, ty: "call"}), sent.length === n0 + 1) && (await call("send", {t: a2, ty: "call"}), sent.length === n0 + 2));
    // 前の形（v1）の箱が、新しいアプリで v2 に変わる：前の切符のしまい場所を片づける
    const id4 = hex(16), o1 = hex(32);
    await call("sub", {id: id4, sec: sec3, sub: sub3, t: [sha(o1)]}); const had = kvm.has("t:" + sha(o1));
    await call("sub", {v: 2, id: id4, sec: sec3, sub: sub3, t: [sha(id4 + "00".repeat(32))]});
    check("前の形の箱が新しい形に変わると、前の切符のしまい場所を片づける（前の切符では送れない）", had && !kvm.has("t:" + sha(o1)) && (await call("send", {t: o1, ty: "msg"}), sent.length === n0 + 2));
    check("v2：知らせを止める", (await call("sub", {v: 2, id: id3, sec: sec3, off: true})).status === 204 && !kvm.has("b:" + id3)); }
  check("鍵がないあいだは窓口を開けない", (await onRequest({request: new Request("https://jenikai.app/push/key"), env: {}, params: {path: ["key"]}})).status === 503);
  console.log(log.join("\n"));
})().catch(e => { console.log(log.join("\n")); console.log("NG  例外: " + e.message); process.exitCode = 1; });
