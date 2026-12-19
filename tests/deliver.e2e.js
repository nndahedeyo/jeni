// 出来事が、出したときにつながっていなかった中継にも、あとで届くことを確かめる（本物の中継には送らない）。
// プロフィールのカードの背景を変えると、自分のカードにすぐ出て、相手（ほかの端末）からも見えること。
// 使い方: python3 tools/build_live.py && node tests/deliver.e2e.js （はじまりの番号は、この試験の中だけの仮のものを使う）
const {chromium} = require("playwright");
const fs = require("fs"), path = require("path"), crypto = require("crypto"), os = require("os");
const ROOT = path.resolve(__dirname, "..");
const CODE = "deliver-test-" + crypto.randomBytes(6).toString("hex"), HASH = crypto.createHash("sha256").update(CODE).digest("hex");
const real = JSON.parse(fs.readFileSync(path.join(ROOT, "tools", "live.json"), "utf8")).genesis;
const TMP = path.join(ROOT, "index._deliver.html");   // 試験の中だけ、仮のはじまりの番号にした写し（終わったら消す。となりのファイルを読むので同じ場所に置く）
{ const src = fs.readFileSync(path.join(ROOT, "index.html"), "utf8"), out = src.split(real).join(HASH);
  const hs = t => [...new Set([...t.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => "'sha256-" + crypto.createHash("sha256").update(m[1], "utf8").digest("base64") + "'"))].sort().join(" ");
  const h0 = hs(src); if (!src.includes(h0)) throw new Error("CSP の形が変わった");
  fs.writeFileSync(TMP, out.replace(h0, hs(out))); }   // 中身を変えたぶん、読み込んでよいスクリプトの指紋（CSP）も合わせる
const URL = "file://" + TMP;
let bad = 0; const check = (l, c, x) => { if (!c) bad++; console.log((c ? "OK  " : "NG  ") + l + (x ? "（" + x + "）" : "")); };
const wait = ms => new Promise(r => setTimeout(r, ms));
// 中継のまね：jeni 専用の中継は 131072 字まで、ほかの中継は 65536 字までしか受け取らない（本物に近い）。jeni の中継は止めておける
const RL = {}; let jeniDown = true, realSockets = 0;
const match = (f, e) => (!f.kinds || f.kinds.includes(e.kind)) && (!f["#t"] || e.tags.some(t => t[0] === "t" && f["#t"].includes(t[1]))) && (!f.until || e.created_at <= f.until);
async function relays(ctx) {
  await ctx.routeWebSocket(/.*/, ws => {
    const u = ws.url(); if (!/^wss:\/\/(jenikai\.app\/relay|relay\.damus\.io|nos\.lol|relay\.primal\.net|relay\.nostr\.band)\/?$/.test(u)) realSockets++;
    const jeni = /jenikai/.test(u), max = jeni ? 131072 : 65536, R = RL[u] = RL[u] || {store: [], subs: new Set()};
    if (jeni && jeniDown) { ws.close(); return; }
    ws.onMessage(m => { const d = JSON.parse(m);
      if (d[0] === "REQ") { const f = d[2]; for (const e of R.store.filter(e => match(f, e)).slice(-500)) ws.send(JSON.stringify(["EVENT", d[1], e])); ws.send(JSON.stringify(["EOSE", d[1]])); R.subs.add({ws, id: d[1], f}); }
      if (d[0] === "EVENT") { const e = d[1];
        if (String(m).length > max) return ws.send(JSON.stringify(["OK", e.id, false, "invalid: event too large"]));
        const dup = R.store.some(x => x.id === e.id); if (!dup) { R.store.push(e); for (const s of R.subs) if (match(s.f, e)) try { s.ws.send(JSON.stringify(["EVENT", s.id, e])); } catch (x) {} }
        ws.send(JSON.stringify(["OK", e.id, true, dup ? "duplicate: have it" : ""])); }
    });
  });
}
(async () => {
  const b = await chromium.launch(), errs = [];
  const open = async (ctx, hash = "") => { const p = await ctx.newPage(); p.on("pageerror", e => errs.push(e.message)); await p.route(/^https?:\/\//, r => r.fulfill({status: 404, body: ""})); await p.goto(URL + hash); await wait(800); return p; };
  try {
    const A = await b.newContext({locale: "ja-JP"}); await relays(A);
    const a = await open(A, "#genesis=" + CODE);
    await a.click('[data-story="3"]'); await wait(200); await a.click('[data-story="4"]'); await wait(200); await a.fill("#st-name", "はじめ"); await a.click("[data-start]"); await wait(1200);
    const me = await a.evaluate(() => __jt.me);
    check("はじまりの人として参加できた", await a.evaluate(() => !!(__jt.S.users[__jt.me] || {}).member));
    while (await a.isVisible("#sheet [data-close]")) { await a.click("#sheet [data-close]"); await wait(300); }
    // jeni の中継が止まっているあいだに、カードの背景を変える（細かい写真：ほかの中継には大きすぎて受け取られない）
    await a.click("[data-me]"); await wait(300); await a.click("[data-editme]"); await wait(300);
    await a.setInputFiles("#p-bg", process.env.BGIMG || path.join(ROOT, "app", "media", "paddy.jpg")); await wait(1500);
    check("自分のカードにすぐ背景が出る", await a.evaluate(() => { const i = document.querySelector("#dcard .bgimg"); return !!i && i.src.startsWith("data:image/jpeg"); }));
    const bgEv = () => Object.entries(RL).filter(([u, R]) => R.store.some(e => e.pubkey === me && e.kind === 7741 && /"bg"/.test(e.content))).map(([u]) => u.replace("wss://", ""));
    const big = await a.evaluate(() => (__jt.S && 0) || 0);
    console.log("     背景を置けた中継（jeni が止まっているあいだ）:", JSON.stringify(bgEv()));
    jeniDown = false;   // jeni の中継が動き出す
    let got = false; for (let i = 0; i < 40 && !got; i++) { await wait(500); got = bgEv().some(u => /jenikai/.test(u)); }
    check("出したときに止まっていた jeni の中継にも、つながったあとで背景が届く", got, JSON.stringify(bgEv()));
    const left = await a.evaluate(() => JSON.parse(localStorage.getItem("jeni.outbox") || "[]").length);
    // 相手から見る（別の端末・参加していない人でも見られる）
    const B = await b.newContext({locale: "ja-JP"}); await relays(B);
    const p2 = await open(B); await wait(2500);
    const showB = () => p2.evaluate(pk => { personCard(pk); const i = document.querySelector("#sheet .jc2 .bgimg"); return i ? i.src : ""; }, me);   // 相手の端末で、その人のカードを開く（参加していない人でも見られる）
    check("相手の端末でも、その人のカードに背景が出る", (await showB()).startsWith("data:image/jpeg"));
    // もう一度変える：新しいほうに変わる（自分も相手も）
    await a.click("#sheet [data-close]").catch(() => {}); await wait(300); await a.click("[data-me]"); await wait(300); await a.click("[data-editme]"); await wait(300);
    await a.setInputFiles("#p-bg", path.join(ROOT, "app", "media", "field.jpg")); await wait(2500);
    const srcA = await a.evaluate(() => document.querySelector("#dcard .bgimg").src);
    await wait(2500); const srcB = await showB();
    const sameImg = async (x, y) => { const sz = await a.evaluate(async ([x, y]) => { const ld = s => new Promise(r => { const i = new Image(); i.onload = () => r(i.width + "x" + i.height); i.onerror = () => r(""); i.src = s; }); return [await ld(x), await ld(y)]; }, [x, y]); return sz[0] && sz[0].split("x")[0] / sz[0].split("x")[1] === sz[1].split("x")[0] / sz[1].split("x")[1] ? sz : null; };
    check("背景を変え直すと、自分も相手も新しいほうになる（田んぼ→畑）", srcA.startsWith("data:image/jpeg") && !!srcB && !!(await sameImg(srcA, srcB)), JSON.stringify(await sameImg(srcA, srcB)));
    check("どこかの中継が受け取ったら「送っています」の数には出さない（ほかの中継へ届けている途中でも）", await (async () => { for (let i = 0; i < 20; i++) { if (!/送っています/.test(await a.textContent(".tbar .tag"))) return true; await wait(500); } return false; })(), await a.textContent(".tbar .tag"));
    check("届け終わったものは、端末の控え（outbox）に残り続けない", await (async () => { for (let i = 0; i < 20; i++) { const n = await a.evaluate(() => JSON.parse(localStorage.getItem("jeni.outbox") || "[]").length); if (n === 0) return true; await wait(500); } return false; })(), "残り " + await a.evaluate(() => JSON.parse(localStorage.getItem("jeni.outbox") || "[]").length));
    check("本物の中継へは0本", realSockets === 0);
    check("画面のエラーがない", errs.length === 0, errs.slice(0, 3).join(" / "));
  } catch (e) { bad++; console.log("NG  途中で止まった：" + e.message.split("\n").slice(0, 3).join(" ")); for (const pg of b.contexts().flatMap(c => c.pages())) await pg.screenshot({path: "/tmp/deliver-fail-" + b.contexts().indexOf(pg.context()) + ".png"}).catch(() => {}); }
  await b.close(); fs.rmSync(TMP, {force: true});
  console.log(bad ? "NG あり" : "すべて OK"); process.exitCode = bad ? 1 : 0;
})();
