// jeni 専用の中継（relay/core.js）を手元で確かめる。しまい場所は node:sqlite（Cloudflare の SQLite と同じ形にそろえる）
// 使い方: node tests/relay.unit.js
const fs = require("fs"), path = require("path"), os = require("os");
const {DatabaseSync} = require("node:sqlite");
const Sig = require("../app/sig.js");
const log = []; const check = (l, c) => { if (!c) process.exitCode = 1; log.push((c ? "OK  " : "NG  ") + l); };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jrelay-")), src = fs.readFileSync(path.resolve(__dirname, "..", "relay", "core.js"), "utf8");
  fs.writeFileSync(path.join(dir, "core.mjs"), src.replace(/^import Sig from .*$/m, `import {createRequire} from "module"; const Sig = createRequire(import.meta.url)(${JSON.stringify(path.resolve(__dirname, "..", "app", "sig.js"))});`));
  const R = await import(path.join(dir, "core.mjs"));
  const db = new DatabaseSync(":memory:");
  let W = 0; const sql = {exec: (q, ...b) => { const st = db.prepare(q); if (/^\s*(INSERT|UPDATE|DELETE)/i.test(q)) { const r = st.run(...b); W += r.changes; return {toArray: () => []}; } if (/^\s*SELECT/i.test(q)) return {toArray: () => st.all(...b)}; st.run(...b); return {toArray: () => []}; }};
  R.init(sql);
  const port = () => { const p = {got: [], a: {subs: {}}}; p.send = s => p.got.push(JSON.parse(s)); p.att = () => JSON.parse(JSON.stringify(p.a)); p.save = a => { p.a = JSON.parse(JSON.stringify(a)); }; return p; };
  const A = port(), B = port(), all = () => [A, B];
  const ska = Sig.newKey(), skb = Sig.newKey(), pka = Sig.hex(Sig.pubkey(Sig.unhex(ska)));
  const now = Math.floor(Date.now() / 1000);
  const mk = (sk, o = {}) => Sig.signEvent({kind: 7740, created_at: now - 10, tags: [["t", R.TAG]], content: JSON.stringify({t: "profile", name: "x"}), ...o}, sk);
  const send = (p, m) => R.handle(sql, JSON.stringify(m), p, all, now);
  const last = p => p.got[p.got.length - 1];

  // B が先に jeni の記録を待つ（アプリと同じたずね方）
  await send(B, ["REQ", "j", {kinds: R.KINDS, "#t": [R.TAG], limit: 500}]);
  check("たずねると、まだ何もないので終わりの印だけ（EOSE）", B.got.length === 1 && last(B)[0] === "EOSE");
  const e1 = await mk(ska); await send(A, ["EVENT", e1]);
  check("署名が正しい jeni の記録をしまう（OK）", last(A)[0] === "OK" && last(A)[2] === true && W === 1);
  check("待っている人へ、すぐに届ける", B.got.some(m => m[0] === "EVENT" && m[1] === "j" && m[2].id === e1.id));
  await send(A, ["EVENT", e1]);
  check("同じ記録は二度しまわない", last(A)[2] === true && /duplicate/.test(last(A)[3]) && W === 1);
  const bad = {...(await mk(ska, {content: "{\"t\":\"profile\",\"name\":\"y\"}"})), content: "書きかえ"}; await send(A, ["EVENT", bad]);
  check("中身を書きかえた記録はしまわない（番号が合わない）", last(A)[2] === false && W === 1);
  const forged = {...(await mk(skb)), pubkey: pka}; await send(A, ["EVENT", forged]);
  check("ほかの人の名前で出した記録はしまわない", last(A)[2] === false && W === 1);
  await send(A, ["EVENT", await mk(ska, {kind: 1})]);
  check("jeni でない種類はしまわない", last(A)[2] === false && /not jeni/.test(last(A)[3]));
  await send(A, ["EVENT", await mk(ska, {tags: [["t", "other"]]})]);
  check("jeni の印のない記録はしまわない", last(A)[2] === false);
  await send(A, ["EVENT", await mk(ska, {created_at: now + 3600})]);
  check("先の時刻の記録はしまわない", last(A)[2] === false && /future/.test(last(A)[3]));
  await send(A, ["EVENT", await mk(ska, {content: "x".repeat(140000)})]);
  check("大きすぎる記録はしまわない", last(A)[2] === false);
  await send(A, ["EVENT", "でたらめ"]); await R.handle(sql, "{oops", A, all, now);
  check("形のおかしい文で止まらない", last(A)[0] === "NOTICE" && W === 1);

  // 新しい順・ページめくり（アプリは until で前へめくる）
  for (let i = 0; i < 12; i++) await send(A, ["EVENT", await mk(ska, {created_at: now - 100 - i, content: JSON.stringify({t: "profile", name: "n" + i})})]);
  const C = port(); await R.handle(sql, JSON.stringify(["REQ", "p", {kinds: R.KINDS, "#t": [R.TAG], limit: 5}]), C, () => [C], now);
  const g1 = C.got.filter(m => m[0] === "EVENT").map(m => m[2]);
  check("たずねると新しい順に limit まで返し、終わりの印", g1.length === 5 && g1[0].created_at >= g1[4].created_at && last(C)[0] === "EOSE");
  await R.handle(sql, JSON.stringify(["REQ", "p1", {kinds: R.KINDS, "#t": [R.TAG], until: g1[4].created_at - 1, limit: 500}]), C, () => [C], now);
  const g2 = C.got.filter(m => m[0] === "EVENT" && m[1] === "p1").map(m => m[2]);
  check("until で前へめくると、残りが全部そろう（重なりなし）", g2.length === 13 - 5 && !g2.some(x => g1.some(y => y.id === x.id)));
  await R.handle(sql, JSON.stringify(["REQ", "q", {authors: [pka], ids: [e1.id]}]), C, () => [C], now);
  check("番号や書いた人でしぼれる", C.got.filter(m => m[1] === "q" && m[0] === "EVENT").length === 1);
  await R.handle(sql, JSON.stringify(["REQ", "r", {"#t": ["other"]}]), C, () => [C], now);
  check("ほかの印でたずねても、jeni の記録は出ない", !C.got.some(m => m[1] === "r" && m[0] === "EVENT"));
  await R.handle(sql, JSON.stringify(["REQ", "z", {ids: ["nothex"]}]), C, () => [C], now);
  check("おかしな絞り込みは断る", last(C)[0] === "CLOSED");
  // 閉じたら届けない
  await send(B, ["CLOSE", "j"]); const nb = B.got.length; await send(A, ["EVENT", await mk(ska, {created_at: now - 5, content: "{\"t\":\"x\"}"})]);
  check("CLOSE したら、そのあとは届けない", B.got.length === nb);
  // たずね方の数と、送りすぎ
  const D = port(); for (let i = 0; i < 21; i++) await R.handle(sql, JSON.stringify(["REQ", "s" + i, {limit: 1}]), D, () => [D], now);
  check("1つの口でたずね続けられるのは20まで", last(D)[0] === "CLOSED" && /too many/.test(last(D)[2]));
  const E = port(); let lim = false; for (let i = 0; i < 125; i++) { await R.handle(sql, JSON.stringify(["EVENT", {id: "x"}]), E, () => [E], now); if (/rate-limited/.test(last(E)[3] || "")) lim = true; }
  check("1つの口から1分に120件をこえて送ると止める", lim);
  check("しまうのは確かめた記録だけ（13件＋1件）", db.prepare("SELECT COUNT(*) n FROM ev").get().n === 14);
  { // 記録の守り（tools/mirror.mjs）：ほかの中継にある jeni の記録を、専用の中継へ写す
    const M = await import(path.resolve(__dirname, "..", "tools", "mirror.mjs"));
    const mkdb = () => { const d = new DatabaseSync(":memory:"); const q = {exec: (x, ...b) => { const st = d.prepare(x); if (/^\s*INSERT/i.test(x)) { st.run(...b); return {toArray: () => []}; } if (/^\s*SELECT/i.test(x)) return {toArray: () => st.all(...b)}; st.run(...b); return {toArray: () => []}; }}; R.init(q); return [d, q]; };
    const [d1, s1] = mkdb(), [d2, s2] = mkdb(), [d3, s3] = mkdb(), SQ = {"wss://a": s1, "wss://b": s2, "wss://j": s3};
    class WS { constructor(u) { this.u = u; const p = {a: {subs: {}}, send: x => setTimeout(() => this.onmessage && this.onmessage({data: x}), 0), att: () => JSON.parse(JSON.stringify(p.a)), save: a => { p.a = JSON.parse(JSON.stringify(a)); }}; this.p = p; setTimeout(() => this.onopen && this.onopen(), 0); }
      send(x) { R.handle(SQ[this.u], x, this.p, () => [this.p]); } close() {} }
    const put = async (q, ev) => R.handle(q, JSON.stringify(["EVENT", ev]), port(), () => [], now);
    const evs = []; for (let i = 0; i < 1203; i++) evs.push(await mk(i % 2 ? ska : skb, {created_at: now - 5000 + i, content: JSON.stringify({t: "profile", name: "m" + i})}));
    for (const [i, e] of evs.entries()) { if (i < 800) await put(s1, e); if (i >= 600) await put(s2, e); if (i < 50) await put(s3, e); }
    const r1 = await M.mirror({WS, src: ["wss://a", "wss://b"], dst: "wss://j", log: () => {}});
    const n3 = d3.prepare("SELECT COUNT(*) n FROM ev").get().n;
    check("写す：ふたつの中継の記録を合わせて（重なりは1つ）、専用の中継にない分だけ写す（500件ずつめくって全部）", r1.all === 1203 && r1.had === 50 && r1.ok === 1153 && r1.ng === 0 && n3 === 1203);
    const r2 = await M.mirror({WS, src: ["wss://a", "wss://b"], dst: "wss://j", log: () => {}});
    check("写す：もう一度動かしても、足りない分がなければ何も送らない", r2.had === 1203 && r2.ok === 0 && r2.left === 0);
    const r3 = await M.mirror({WS: class { constructor() { throw new Error("no net"); } }, src: ["wss://a"], dst: "wss://j", log: () => {}});
    check("写す：つながらない中継があっても止まらない", r3.all === 0 && r3.ok === 0); }
  console.log(log.join("\n"));
})().catch(e => { console.log(log.join("\n")); console.log("NG  例外: " + (e && e.stack || e)); process.exitCode = 1; });
