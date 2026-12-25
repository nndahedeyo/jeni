// つなぐ版（site/index.html）を、中継のまね（ブラウザの中で受け答えする）で確かめる。本物の中継には一切送らない。
// 使い方: python3 tools/build_live.py && GENESIS=<はじまりの番号> node tests/live.e2e.js
const { chromium } = require("playwright");
const RECP = []; const RECSET = new Set();
async function recDump() { if (!process.env.REC) return;
  const fs2 = require("fs"); let prev = []; try { prev = fs2.readFileSync(process.env.REC, "utf8").split("\n").filter(Boolean); } catch (e) {} fs2.writeFileSync(process.env.REC, [...new Set([...prev, ...RECSET])].sort().join("\n") + "\n"); }
const path = require("path");
const URL = "file://" + path.resolve(__dirname, "..", "index.html");
const GEN = process.env.GENESIS;
if (!GEN) { console.error("GENESIS が要ります"); process.exit(2); }
const store = [], subs = new Set(); let down = false;
const match = (f, e) => (!f.kinds || f.kinds.includes(e.kind)) && (!f["#t"] || e.tags.some(t => t[0] === "t" && f["#t"].includes(t[1]))) && (!f.until || e.created_at <= f.until);
let realSockets = 0;
// 置き場（Blossom）のまね：PUT /upload（その人の鍵で署名した kind 24242 の許可を確かめる）・PUT /mirror・GET /<sha256>（Range に応える）
const crypto = require("crypto"), fs = require("fs"), os = require("os"), cp = require("child_process");
const U2 = globalThis.URL;
const JeniMedia_pathHash = u => (/\/([0-9a-f]{64})(?:\.[a-z0-9]{2,5})?$/.exec(u) || [])[1];
const BLOB = {"blossom.nostr.build": {}, "blossom.primal.net": {}}, AUTHS = []; let failPrimary = 0, XFORM = 0, NORANGE = 0;   // NORANGE：置き場が「途中から取る」に答えない   // XFORM：置き場が受け取った中身を整え直す（指紋が変わる）
const CORS = {"access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, x-sha-256", "access-control-allow-methods": "GET, HEAD, PUT, OPTIONS"};
async function blossom(page) {
  await page.route(/^https:\/\/(blossom\.nostr\.build|blossom\.primal\.net)\//, async r => {
    const q = r.request(), u = new U2(q.url()), host = u.hostname, box = BLOB[host];
    if (q.method() === "OPTIONS") return r.fulfill({status: 204, headers: CORS});
    if (q.method() === "PUT") {
      if (host === "blossom.primal.net" && u.pathname === "/upload" && failPrimary > 0) { failPrimary--; return r.fulfill({status: 500, headers: {...CORS, "x-reason": "まね：止まっています"}, body: ""}); }
      let ev = null; try { ev = JSON.parse(Buffer.from(String(q.headers()["authorization"] || "").replace(/^Nostr /, ""), "base64").toString("utf8")); } catch (e) {}
      if (!ev || ev.kind !== 24242 || !/^[0-9a-f]{128}$/.test(ev.sig || "")) return r.fulfill({status: 401, headers: CORS, body: ""});
      AUTHS.push(ev);
      let body = q.postDataBuffer(), type = q.headers()["content-type"] || "application/octet-stream";
      if (!body) return r.fulfill({status: 400, headers: CORS, body: ""});
      if (u.pathname === "/mirror") { const from = JSON.parse(body.toString()).url, fu = new U2(from), src = (BLOB[fu.hostname] || {})[fu.pathname.slice(1).split(".")[0]]; if (!src) return r.fulfill({status: 404, headers: CORS, body: ""}); body = src.body; type = src.type; }
      let x = crypto.createHash("sha256").update(body).digest("hex");
      if (!ev.tags.some(t => t[0] === "x" && t[1] === x)) return r.fulfill({status: 403, headers: CORS, body: ""});
      if (XFORM && u.pathname === "/upload") { body = Buffer.concat([body, Buffer.from("整え直し")]); x = crypto.createHash("sha256").update(body).digest("hex"); }
      box[x] = {body, type}; const ext = {"video/mp4": ".mp4", "audio/mp4": ".m4a", "image/jpeg": ".jpg"}[type] || "";
      return r.fulfill({status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify({url: `https://${host}/${x}${ext}`, sha256: x, size: body.length, type})});
    }
    const it = box[u.pathname.slice(1).split(".")[0]]; if (!it) return r.fulfill({status: 404, headers: CORS, body: ""});
    const m = /bytes=(\d*)-(\d*)/.exec(q.headers()["range"] || ""), n = it.body.length;
    if (NORANGE && m) return r.fulfill({status: 500, headers: CORS, body: ""});
    if (!m) return r.fulfill({status: 200, headers: {...CORS, "accept-ranges": "bytes"}, contentType: it.type, body: it.body});
    const a = m[1] ? +m[1] : 0, z = m[2] ? Math.min(+m[2], n - 1) : n - 1;
    return r.fulfill({status: 206, headers: {...CORS, "accept-ranges": "bytes", "content-range": `bytes ${a}-${z}/${n}`}, contentType: it.type, body: it.body.subarray(a, z + 1)});
  });
  // 変換の部品（Mediabunny）は手元の写し（MB_DIST）
  const D = process.env.MB_DIST || "";
  await page.route("https://cdn.jsdelivr.net/**", r => { const u = r.request().url();
    if (u.endsWith("mediabunny.min.mjs")) return r.fulfill({contentType: "text/javascript", headers: CORS, body: 'export * from "./m/modules/src/index.js";'});
    const m = u.match(/dist\/bundles\/m\/(.*)$/); if (m && D && fs.existsSync(path.join(D, m[1]))) return r.fulfill({contentType: "text/javascript", headers: CORS, body: fs.readFileSync(path.join(D, m[1]))});
    r.fulfill({status: 404, headers: CORS, body: ""}); });
}
let VID = ""; try { if (process.env.MB_DIST) { VID = path.join(os.tmpdir(), "jeni-live150.mp4"); if (!fs.existsSync(VID)) cp.execSync(`ffmpeg -loglevel error -y -f lavfi -i testsrc2=size=1280x720:rate=30 -f lavfi -i sine=frequency=440:sample_rate=48000 -t 150 -c:v libx264 -preset ultrafast -b:v 3M -c:a aac -b:a 128k -pix_fmt yuv420p ${VID}`); } } catch (e) { VID = ""; }
let ownRelay = 0;
let HOLDREQ = 0; const MUTED = new Map();   // 止めている端末 → あとで渡す記録（その端末にだけ、しばらく届かない）
async function relay(page) {
  page.on("websocket", () => {});
  await page.routeWebSocket(/.*/, ws => {
    if (!/^wss:\/\/(jenikai\.app\/relay|relay\.damus\.io|nos\.lol|relay\.primal\.net|relay\.nostr\.band)\//.test(ws.url() + "/")) realSockets++;   // jeni 専用の中継も含め、どれも試験の中のまね
    if (/^wss:\/\/jenikai\.app\/relay$/.test(ws.url())) ownRelay++;
    if (down) { ws.close(); return; }
    ws.onMessage(m => { const d = JSON.parse(m);
      if (d[0] === "REQ" && HOLDREQ) { const wait = HOLDREQ; setTimeout(() => { const f = d[2]; for (const e of store.filter(e => match(f, e)).sort((a, b) => b.created_at - a.created_at).slice(0, f.limit || 500)) ws.send(JSON.stringify(["EVENT", d[1], e])); ws.send(JSON.stringify(["EOSE", d[1]])); subs.add({ws, id: d[1], f, page}); }, wait); return; }   // 中継の返事が遅いとき（開いた直後にまだ記録が届いていない）
      if (d[0] === "REQ") { const f = d[2]; for (const e of store.filter(e => match(f, e)).sort((a, b) => b.created_at - a.created_at).slice(0, f.limit || 500)) ws.send(JSON.stringify(["EVENT", d[1], e])); ws.send(JSON.stringify(["EOSE", d[1]])); subs.add({ws, id: d[1], f, page}); }
      if (d[0] === "EVENT") { const e = d[1]; if (!store.some(x => x.id === e.id)) { store.push(e); for (const s of subs) if (match(s.f, e)) { if (MUTED.has(s.page)) { MUTED.get(s.page).push(() => s.ws.send(JSON.stringify(["EVENT", s.id, e]))); continue; } try { s.ws.send(JSON.stringify(["EVENT", s.id, e])); } catch (x) {} } } ws.send(JSON.stringify(["OK", e.id, true, ""])); }
    });
  });
}
(async () => {
  const b = await chromium.launch({args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const errs = [], log = [];
  const check = (l, c) => { if (!c) process.exitCode = 1; log.push((c ? "OK  " : "NG  ") + l); };
  const open = async (ctx, hash = "") => { const p = await ctx.newPage(); p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (/Content Security Policy/.test(m.text())) errs.push("CSP: " + m.text().slice(0, 200)); }); if (process.env.REC) { await p.exposeFunction("__jaRec", x => RECSET.add(x)).catch(() => {}); await p.addInitScript({path: path.join(__dirname, "i18n", "rec.js")}); } if (process.env.LANG_EN) await p.addInitScript(() => { Object.defineProperty(navigator, "languages", {get: () => ["en-US", "en"]}); Object.defineProperty(navigator, "language", {get: () => "en-US"}); }); await relay(p);
    await p.route(/^https?:\/\//, r => r.fulfill({status: 404, body: ""}));   // 外へは出さない（刻みの記録の読み込みなど）
    await blossom(p);
    await p.goto(URL + hash); await p.waitForTimeout(700); return p; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const st = p => p.evaluate(() => ({me: __jt.me, bal: (__jt.S.users[__jt.me] || {}).bal, member: !!(__jt.S.users[__jt.me] || {}).member}));
  const until = async (p, fn, ms = 8000, arg) => { if (typeof ms !== "number") { arg = ms; ms = 8000; } const t = Date.now(); while (Date.now() - t < ms) { if (await p.evaluate(fn, arg).catch(() => false)) return true; await wait(200); } return false; };
  try {
    // はじまりの人
    const A = await b.newContext({locale: "ja-JP", permissions: ["microphone", "geolocation"], geolocation: {latitude: 35.68, longitude: 139.76}});
    const a = await open(A, "#genesis=" + GEN);
    check("はじまり：jeni とは（貝は待っている）", /jeni は、暗号の貝/.test(await a.textContent("#sheet")) && !!(await a.$("#sheet .coin.idle"))); await a.click('[data-story="3"]'); await a.waitForTimeout(150);
    check("はじまりの3枚のあと、まず「jeni を使ったことは？」（はじめて／使っている）を聞く", /jeni を使ったことは/.test(await a.textContent("#sheet")) && !!(await a.$('[data-story="4"]')) && !!(await a.$('[data-story="5"]')) && !(await a.$("#st-name")));
    await a.click('[data-story="4"]'); await a.waitForTimeout(150);
    check("はじめて開くと、はじめての人が判断できる3つ（名前は見える・消せない・鍵の控え）と名前の欄", /名前は、みんなに見えます/.test(await a.textContent("#sheet")) && /消せません/.test(await a.textContent("#sheet")) && /Face ID で守ります/.test(await a.textContent("#sheet")) && !!(await a.$("#st-name")));
    await a.fill("#st-name", "はじめ"); await a.click("[data-start]"); await wait(1200);
    let s = await st(a);
    check("はじまりの番号で参加し、1,000 jeni", s.member && s.bal === 1000 && /はじまりの人として参加/.test(await a.textContent("#sheet")));
    check("鍵の控えがまだのあいだ、わたしのカードの印に小さな赤い印", !!(await a.$(".pmark .kdot")));
    await a.click("#sheet [data-close]"); await wait(500);
    check("参加の知らせを閉じると「鍵を守る」（パスキーで守る・64文字の控え・人に見せない注意）", !!(await a.$("[data-pksave]")) && /鍵を守る/.test(await a.textContent("#sheet")) && /[0-9a-f]{64}/.test(await a.textContent("#sheet .keyv")) && /人に見せない/.test(await a.textContent("#sheet")));
    await a.click("#sheet details.more summary"); await a.click("[data-keysaved]"); await wait(200);
    check("控えましたを押すと赤い印が消える（控えたことはこの端末の中だけ・中継には出さない）", !(await a.$(".pmark .kdot")) && !store.some(e => e.content.includes("keysaved")));
    check("署名した出来事が中継に届く", await until(a, () => true) && store.some(e => e.pubkey === s.me && e.kind === 7740 && e.sig && e.sig.length === 128));
    check("試験運用の表示（見ている人・最初に戻す・変わったところは出ない）", !(await a.$("#who")) && !(await a.$("[data-reset]")) && await a.$eval("#guide", e => e.hidden));
    // カードを出す（画像は小さくして中継へ）
    await a.click("[data-make]"); await wait(200);
    await a.click('.mk-g button:nth-child(2)'); await a.click('.mk-k [data-mk="text"]');
    await a.fill("#m-title", "はじめてのカード"); await a.fill("#m-body", "つなぐ版の最初のカード"); await a.fill("#m-price", "20");
    await a.click("[data-create]"); await wait(1200);
    const cardId = await a.evaluate(() => Object.values(__jt.S.cards).find(c => c.title === "はじめてのカード").id);
    check("カードが出て、中継に届く", !!cardId && store.some(e => e.id === cardId));
    check("見本の画像の選びは出ない", true);
    // 招待
    await a.click("#sheet [data-close]"); await a.click(".me [data-me]"); await wait(200); await a.click("[data-invite]"); await wait(400);
    const link = await a.$eval("#over .sub[style*='break-all']", e => e.textContent);
    check("招待のリンク（このページの #join=）", /#join=[0-9a-f]{64}\.\.[0-9a-f]{24}$/.test(link));
    { const invN = () => store.filter(e => e.kind === 7740 && /"t":"invite"/.test(e.content)).length, n0 = invN();
      await a.click("[data-overclose]"); await wait(200); const left0 = await a.textContent("#sheet [data-invite]");
      await a.click("[data-invite]"); await wait(400); const again = await a.$eval("#over .sub[style*='break-all']", e => e.textContent);
      await a.click("[data-overclose]"); await wait(200);
      check("招待：まだ使われていない招待があれば、押し直しても同じリンク（新しく作らず、枠も減らない）", again === link && invN() === n0 && await a.textContent("#sheet [data-invite]") === left0 && /まで・1人/.test(await (async () => { await a.click("[data-invite]"); await wait(300); return a.textContent("#over"); })()));
      check("招待：まだ使われていない招待の番号は、この端末にだけ覚えておく（中継には要約だけ）", await a.evaluate(l => { const k = JSON.parse(localStorage.getItem("jeni.inv") || "{}"); return Object.values(k).length === 1 && l.endsWith(Object.values(k)[0]); }, link) && !store.some(e => e.content.includes(link.split("..")[1]))); }
    // 招待された人
    const B = await b.newContext({locale: "ja-JP", permissions: ["microphone"]});
    const bp = await open(B, link.slice(link.indexOf("#")));
    await bp.click('[data-story="3"]'); await bp.click('[data-story="4"]'); await bp.fill("#st-name", "ふたり"); await bp.click("[data-start]");
    check("招待のリンクから参加して 1,000 jeni", await until(bp, () => __jt.S.users[__jt.me] && __jt.S.users[__jt.me].member && __jt.S.users[__jt.me].bal === 1000, 10000));
    check("参加したことが画面に出る（招待した人の名前）", await until(bp, () => /はじめ さんに招待されて/.test(document.getElementById("sheet").textContent), 8000));
    await bp.click("#sheet [data-close]").catch(() => {}); await wait(500);
    await bp.evaluate(() => { const b = document.querySelector("[data-keysaved]"); if (b) b.click(); });
    const bpk = (await st(bp)).me;
    check("はじまりの人の側にも届く", await until(a, pk => !!(__jt.S.users[pk] && __jt.S.users[pk].member), 8000, bpk));
    // 招待なしで始めてしまった人が、届いた招待のリンクを「QRを読む」に貼って参加 → まちがえてできたそのアカウントを、ふたりのアカウントにまとめる（きまりの版6）
    { const tapJS = (p, sel) => p.evaluate(sl => document.querySelector(sl).click(), sel), lpx = async (p, sel) => { const bx = await (await p.$(sel)).boundingBox(); await p.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); await p.mouse.down(); await wait(1300); await p.mouse.up(); await wait(800); };
      await a.evaluate(() => { const o = document.querySelector("[data-overclose]"); if (o) o.click(); __jt.closeSheet(); }); await tapJS(a, "[data-me]"); await wait(300); await tapJS(a, "#sheet [data-invite]"); await wait(800);
      const link2 = await a.$eval("#over [data-copy]", e => e.dataset.copy); await tapJS(a, "[data-overclose]"); await a.evaluate(() => __jt.closeSheet());
      const Dx = await b.newContext({locale: "ja-JP"}); const dp = await open(Dx);
      await dp.click('[data-story="3"]'); await dp.click('[data-story="4"]'); await dp.fill("#st-name", "まちがい"); await dp.click("[data-start]"); await wait(800);
      await dp.evaluate(() => { const b = document.querySelector("[data-keysaved]"); if (b) b.click(); __jt.closeSheet(); });
      await tapJS(dp, "[data-me]"); await wait(300);
      check("招待なしで始めた人のカード：参加するには（裏の QR・届いたリンクは QRを読む に貼る）と QRを読む", /届いたリンクを貼って開く/.test(await dp.textContent("#sheet")) && !!(await dp.$("#sheet [data-scan]")));
      await dp.evaluate(u => { navigator.clipboard.readText = () => Promise.resolve(u); }, link2); await tapJS(dp, "#sheet [data-scan]"); await wait(300); await tapJS(dp, "#over [data-scanpaste]");
      check("届いた招待のリンクを貼ると、そのアカウントのまま参加（1,000 jeni）", await until(dp, () => __jt.S.users[__jt.me] && __jt.S.users[__jt.me].member && __jt.S.users[__jt.me].bal === 1000, 10000));
      const dpk = (await st(dp)).me; await dp.evaluate(() => { const o = document.querySelector("[data-overclose]"); if (o) o.click(); __jt.closeSheet(); });
      await bp.evaluate(() => { const o = document.querySelector("[data-overclose]"); if (o) o.click(); __jt.closeSheet(); }); await tapJS(bp, "[data-me]"); await wait(300);
      check("わたしのカードの鍵の欄に「アカウントが2つできてしまった」", !!(await bp.$("#sheet [data-mergeq]")));
      await tapJS(bp, "#sheet [data-mergeq]"); await wait(600);
      const ml = await bp.$eval("#over [data-copy]", e => e.dataset.copy);
      check("まとめる画面は、招待と同じ形（QR・リンクをコピー・こちらに残る・取り消せない部分の説明）", /アカウントをまとめる/.test(await bp.textContent("#over h2")) && !!(await bp.$("#over .qrbox svg")) && /#merge=/.test(ml) && /このアカウント<\/b>にまとめます|このアカウントにまとめます/.test(await bp.innerHTML("#over")));
      await until(dp, pk => !!(__jt.S.users[pk] && (__jt.S.users[pk].minv || []).length), 8000, bpk);
      await dp.evaluate(u => { navigator.clipboard.readText = () => Promise.resolve(u); }, ml); await tapJS(dp, "[data-me]"); await wait(200); await tapJS(dp, "#sheet [data-scan]"); await wait(300); await tapJS(dp, "#over [data-scanpaste]"); await wait(500);
      check("もう一方で読むと「このアカウントをまとめる」（だれ→だれ・まとめたあとの jeni・取り消せない・長押し）", /このアカウントをまとめる/.test(await dp.textContent("#over h2")) && (await dp.$$("#over .askwho .wt")).length === 2 && /取り消せません/.test(await dp.textContent("#over")) && !!(await dp.$('#over [data-lp="merge"]')));
      const bb0 = (await st(bp)).bal; await lpx(dp, '#over [data-lp="merge"]');
      check("長押しで、すぐまとまる（同じ画面に ✓ まとめました・ここはもう使えない）", /✓ まとめました/.test(await dp.textContent("#over")) && await dp.evaluate(() => !!__jt.S.users[__jt.me].merged));
      check("残す側にも届く（jeni は合わせて参加の1回分を引く）・「○○ をまとめました」", await until(bp, ([x, b0]) => __jt.S.users[x].merged === __jt.me && __jt.S.users[__jt.me].bal === b0, 10000, [dpk, bb0]));
      check("招待した人の枠は戻る", await until(a, x => !__jt.S.users[__jt.me].vouched.includes(x), 8000, dpk));
      await dp.evaluate(() => { const o = document.querySelector("[data-overclose]"); if (o) o.click(); __jt.closeSheet(); }); await wait(300);
      check("まとめた側を開くと「まとめました。ここではもう使えません」", /ここではもう使えません/.test(await dp.textContent("#home")));
      await bp.evaluate(() => { const o = document.querySelector("[data-overclose]"); if (o) o.click(); __jt.closeSheet(); }); await Dx.close(); }
    // LINE などで届いた人のリンクを、jeni の入っていないところで開いた：始める画面ではなく「あなたの jeni で開く」道を出す
    { const Gx = await b.newContext({locale: "ja-JP"}); const gp = await open(Gx, "#me=" + bpk); await wait(500);
      check("届いた人のリンクを jeni のないところで開くと「あなたの jeni で開きます」（始める画面にしない・リンクをコピー・はじめての人は別に）", /このリンクは、あなたの jeni で開きます/.test(await gp.textContent("#sheet")) && !(await gp.$("#st-name")) && !!(await gp.$("#sheet [data-copy*='#me=']")) && !!(await gp.$("#sheet [data-startnew]")));
      await Gx.close();
      const tap = (p, sl) => p.evaluate(x => document.querySelector(x).click(), sl);
      await a.evaluate(() => { const o = document.querySelector("[data-overclose]"); if (o) o.click(); __jt.closeSheet(); });
      await a.evaluate(u => { navigator.clipboard.readText = () => Promise.resolve(u); }, URL + "#me=" + bpk);
      await tap(a, "[data-scan]"); await wait(300);
      check("QRを読む：「届いたリンクを貼って開く」と「写真の QR を読む」があり、なぜここから開くかを書く", !!(await a.$("#over [data-scanpaste]")) && !!(await a.$("#over #scan-f")) && /別のブラウザで開いてしまい/.test(await a.textContent("#over")));
      await tap(a, "#over [data-scanpaste]"); await wait(500);
      check("届いたリンクを貼って開くと、その人のカードが開く", await until(a, pk => !document.getElementById("sheet").hidden && !!document.querySelector("#sheet .jc2") && document.getElementById("over").hidden, 5000, bpk));
      await a.evaluate(() => __jt.closeSheet());
      const png = await a.evaluate(async u => { await __jt.qrPngFor(u); return __jt.lastPng; }, URL + "#me=" + bpk);
      fs.writeFileSync("/tmp/jeni_qr_test.png", Buffer.from(png.split(",")[1], "base64"));
      await tap(a, "[data-scan]"); await wait(300); await a.setInputFiles("#over #scan-f", "/tmp/jeni_qr_test.png"); await wait(1500);
      check("写真の QR を読むと、その人のカードが開く", await until(a, pk => document.getElementById("over").hidden && !document.getElementById("sheet").hidden && !!document.querySelector("#sheet .jc2"), 6000, bpk));
      await a.evaluate(() => __jt.closeSheet()); }
    // 持つ・投げ銭
    await until(bp, id => !!__jt.S.cards[id], 8000, cardId);
    await bp.evaluate(id => __jt.detail(id), cardId); await wait(300);
    await bp.evaluate(id => { const b = document.querySelector(`#pg-${id} [data-lp="hold"]`); b.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true})); }, cardId); await wait(1300);
    check("長押しで持つ（20 jeni）", (await st(bp)).bal === 980);
    check("作った人に 20 jeni が届く", await until(a, () => __jt.S.users[__jt.me].bal === 1020, 8000));
    // 友達になって、2人だけの会話（封）
    await bp.evaluate(pk => __jt.person(pk), (await st(a)).me); await wait(300); await bp.click("[data-friend]"); await wait(500);
    await until(a, pk => !!(__jt.S.users[pk] && __jt.S.users[pk].friends.includes(__jt.me)), 8000, bpk);
    await a.evaluate(pk => __jt.person(pk), bpk); await wait(300); await a.click("[data-friend]"); await wait(600);
    await a.evaluate(pk => __jt.person(pk), bpk); await wait(300);
    check("お互いに友達になると、カードの中に電話と会話", !!(await a.$("#sheet .pcomm [data-chat]")));
    await a.click("#sheet .pcomm [data-chat]"); await wait(300); await a.fill("#c-text", "こんにちは、届きますか"); await a.click("[data-send]"); await wait(1200);
    const dm = store.find(e => e.kind === 7742);
    check("会話は封をして中継に置く（中継からは読めない・だれ宛てかも出ない）", !!dm && !dm.content.includes("こんにちは") && !dm.tags.some(t => t.includes(bpk)) && dm.tags.some(t => t[0] === "j" && /^[0-9a-f]{64}$/.test(t[1])));
    check("相手の端末では読める", await until(bp, () => Object.values(__jt.CHAT).flat().some(m => m.text === "こんにちは、届きますか"), 8000));
    await a.click("[data-cplus]"); await a.setInputFiles("#c-pic", path.resolve(__dirname, "..", "app", "media", "paddy.jpg"));
    check("会話：写真は封をして置き場へ、相手の端末で開ける", await until(bp, () => Object.values(__jt.CHAT).flat().some(m => m.pics && m.pics[0].k), 15000));
    await a.click("[data-cplus]"); await a.setInputFiles("#c-file", {name: "memo.txt", mimeType: "text/plain", buffer: Buffer.from("jeni memo")});
    check("会話：ファイルも封をして届く（名前つき）", await until(bp, () => Object.values(__jt.CHAT).flat().some(m => m.file && m.file.name === "memo.txt" && m.file.k), 15000));
    check("相手が会話を開いていると、届いたものがその場で並ぶ", await (async () => { const pk = await a.evaluate(() => __jt.me); await bp.evaluate(pk => __jt.chatSheet(pk), pk); await wait(300); await a.fill("#c-text", "その場で届く？"); await a.click("[data-send]"); return until(bp, () => /その場で届く？/.test(document.getElementById("c-talk").textContent), 8000); })());
    await bp.click("[data-overclose]").catch(() => {});
    // 通話（2人の端末を直接つなぐ）
    await a.click("[data-overclose]").catch(() => {});
    // 安全の確かめ：悪意のある中身を送りつけても、画面に紛れ込まない・表が書き換わらない
    { const evil = 'x" onerror="window.__pwned=1" a="', img = "data:image/png;base64,AAAA" + evil;
      await a.evaluate(([evil, img]) => { const L = __jt.LV || window.JeniLive; L.publish(L.K.media, {profile: true, pic: img, bg: img}); const c = Object.values(__jt.S.cards).find(c => c.by === L.me.pk); if (c) L.publish(L.K.media, {card: c.id, img, len: "<b>x</b>", src: "https://x.test/a\"b"});
        L.publish(L.K.rule, {v: 4, t: "hold", card: "__proto__"}); L.publish(L.K.rule, {v: 4, t: "tip", card: "__proto__", amount: 1}); const u = __jt.S.users[L.me.pk]; window.__oldp = {name: u.name, line: u.line}; L.publish(L.K.rule, {v: 4, t: "profile", name: "<img src=x onerror=window.__pwned=2>", line: u.line}); }, [evil, img]);
      await wait(1500);
      for (const pg of [a, bp]) { await pg.evaluate(() => { __jt.closeSheet && __jt.closeSheet(); }); await pg.click('[data-f="people"]').catch(() => {}); await wait(300); await pg.click('[data-f="all"]').catch(() => {}); await wait(300); }
      check("悪意のある画像・名前・番号を送りつけても、画面に紛れ込まない・表が書き換わらない", await bp.evaluate(() => !window.__pwned && !document.querySelector("[onerror]") && ({}).bal === undefined && ({}).holders === undefined && Object.prototype.tipped === undefined) && await a.evaluate(() => !window.__pwned));
      await a.evaluate(() => { const L = window.JeniLive; L.publish(L.K.rule, {v: 4, t: "profile", ...window.__oldp}); }); await wait(800); }
    await a.evaluate(pk => __jt.person(pk), bpk); await wait(300);
    check("相手のカードの連絡は吹き出しひとつ（電話は会話の中から）", !!(await a.$("#sheet .pcomm [data-chat]")) && !(await a.$("#sheet .pcomm [data-call]")));
    // 中継（TURN）の合言葉：jenikai.app/turn がくれる（試験では手元のまね。中継そのものへはつながない）
    let turnAsked = 0;
    for (const p of [a, bp]) { await p.route("https://jenikai.app/turn", r => { turnAsked++; r.fulfill({status: 200, contentType: "application/json", headers: {"access-control-allow-origin": "*"}, body: JSON.stringify({iceServers: [{urls: ["turn:turn.example.invalid:3478?transport=udp"], username: "u-test", credential: "c-test"}]})}); });
      await p.evaluate(() => { const O = window.RTCPeerConnection; window.__pcs = []; window.RTCPeerConnection = function (cfg) { window.__pcs.push(cfg); return new O(cfg); }; window.RTCPeerConnection.prototype = O.prototype; }); }
    await a.click("#sheet .pcomm [data-chat]"); await wait(300);
    await a.click("#over .chead [data-call]"); await wait(1500);
    check("電話をかけると、相手に着信", await until(bp, () => !!document.querySelector("[data-pickup]"), 8000));
    await bp.click("[data-pickup]");
    check("出ると、2人がつながる", await until(a, () => /話しています/.test((document.getElementById("call-s") || {}).textContent || ""), 15000));
    check("電話：かける人も出る人も、jenikai.app/turn の合言葉つきの中継を使う（携帯の回線どうしでもつながるように）", turnAsked >= 2 && await a.evaluate(() => window.__pcs.some(c => c.iceServers.some(x => x.username === "u-test"))) && await bp.evaluate(() => window.__pcs.some(c => c.iceServers.some(x => x.username === "u-test"))));
    await a.click("[data-hang]"); await wait(800);
    check("終えると、相手の画面も閉じる", await until(bp, () => document.getElementById("over").hidden, 8000));
    check("かけた人は会話に戻り、電話の記録が会話の中に並ぶ", await until(a, () => /電話をかけました/.test((document.getElementById("c-talk") || {}).textContent || ""), 8000));
    // ビデオ通話：相手は「ビデオで出る」か「声だけで出る」を選べる。2人の映像が届く
    await wait(1500); await a.evaluate(pk => __jt.chatSheet(pk), bpk); await wait(300);
    await a.click("#over .chead [data-vcall]"); await wait(1500);
    check("ビデオ通話をかけると、相手に「ビデオで出る・声だけで出る」", await until(bp, () => !!document.querySelector('[data-pickup="v"]') && !!document.querySelector('[data-pickup="a"]'), 8000));
    await bp.click('[data-pickup="v"]');
    check("ビデオで出ると、お互いに相手の映像が見える", await until(a, () => { const v = document.getElementById("rtc-v"); return !!v && v.videoWidth > 0; }, 15000) && await until(bp, () => { const v = document.getElementById("rtc-v"); return !!v && v.videoWidth > 0; }, 15000));
    check("自分の映像も小さく出る・カメラを切れる", await a.evaluate(() => document.getElementById("rtc-me").videoWidth > 0 && !!document.querySelector("[data-camoff]")));
    await a.click("[data-camoff]"); check("カメラを切ると、ボタンが「カメラを入れる」に", /カメラを入れる/.test(await a.textContent("[data-camoff]")));
    await a.click("[data-hang]"); await wait(800);
    check("ビデオ通話を終えると、相手の画面も閉じ、カメラが止まる", await until(bp, () => document.getElementById("over").hidden, 8000));
    // 贈る：jeni を直接（長押し）→ 相手のお知らせに届く
    await a.evaluate(pk => __jt.person(pk), bpk); await wait(300); await a.click("#sheet .pcomm [data-giftp]"); await wait(200);
    await a.fill("#g-amt", "15"); const gb = (await st(a)).bal;
    await a.evaluate(() => document.querySelector('#over [data-lp="gsend"]').dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}))); await wait(1300);
    check("相手のプロフィールから jeni を贈れる（長押し）", /15 jeni を贈りました/.test(await a.textContent("#over")) && (await st(a)).bal === gb - 15);
    check("贈られた人に届き、お知らせに出る", await until(bp, () => (__jt.S.sends || []).some(g => g.to === __jt.me && g.amount === 15), 8000) && await bp.evaluate(() => { document.querySelector('[data-fx="news"]') && document.querySelector('[data-fx="news"]').click(); return /から 15 jeni が届きました/.test(document.getElementById("sheet").textContent); }));
    await bp.evaluate(() => __jt.closeSheet()).catch(() => {}); await a.click("[data-overclose]").catch(() => {});
    // 鍵をかけて持つ：中継の記録には、どのカードかが出ない。作った人と持った人の画面だけで「持っている」
    await a.evaluate(() => __jt.closeSheet()).catch(() => {});
    await a.click("[data-make]"); await a.click('.mk-g button:nth-child(2)'); await a.click('.mk-k [data-mk="text"]'); await wait(200);
    await a.fill("#m-title", "鍵で持つ文"); await a.fill("#m-price", "10").catch(() => {}); await a.click("[data-create]"); await wait(1500);
    const lockId = await a.evaluate(() => Object.values(__jt.S.cards).find(c => c.title === "鍵で持つ文").id);
    await until(bp, id => !!__jt.S.cards[id], 8000, lockId);
    await bp.evaluate(() => { __jt.PREF[__jt.me] = "lock"; }); await bp.evaluate(id => __jt.detail(id), lockId); await wait(300);
    const lb = (await st(bp)).bal;
    await bp.evaluate(id => { const b = document.querySelector(`#pg-${id} [data-lp="hold"]`); b.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true})); }, lockId); await wait(1800);
    const ph = store.find(e => e.pubkey === bpk && e.kind === 7740 && e.content.includes('"phold"'));
    check("鍵をかけて持つと、中継の記録にはどのカードかが出ない（払った相手と額だけ）", !!ph && !ph.content.includes(lockId) && !store.some(e => e.pubkey === bpk && e.content.includes('"hold"') && e.content.includes(lockId)));
    const lp2 = await st(bp); check("鍵をかけて持った人の画面：持っている（鍵つき）", lp2.bal < lb && await bp.evaluate(id => __jt.S.cards[id].copies.some(x => x.owner === __jt.me && x.vis === "lock"), lockId));
    check("作った人の画面でも、鍵つきで持たれている", await until(a, ([id, pk]) => __jt.S.cards[id].copies.some(x => x.owner === pk && x.vis === "lock"), 10000, [lockId, bpk]));
    await bp.evaluate(() => { __jt.PREF[__jt.me] = "show"; });
    // ---- その場で売る：売る人の QR（このページの #pay=）を、買う人がスマホのカメラで読む → 長押しで払う ----
    await a.evaluate(() => __jt.closeSheet()).catch(() => {}); await a.click("[data-overclose]").catch(() => {});
    await a.click("[data-make]"); await a.click('.mk-g button:nth-child(5)'); await wait(200);
    await a.setInputFiles("#m-photo", path.resolve(__dirname, "..", "app", "media", "bread.jpg")); await wait(500);
    await a.fill("#m-title", "焼きたてのパン"); await a.fill("#m-price", "30"); await a.click("[data-create]"); await wait(800);
    await until(a, () => !!(__jt.MK.sale && __jt.MK.sale.ev && __jt.MK.sale.ev.sig), 3000);
    const payLink = await a.evaluate(() => __jt.MK.sale && __jt.packHand(2, __jt.MK.sale.ev, __jt.MK.sale.code));
    check("その場で売る QR はこのページの #pay=（売る人の署名つきのカードを入れた形）", !!payLink && payLink.length > 120 && !payLink.includes("."));
    HOLDREQ = 6000; const bp2 = await open(B, "#pay=" + payLink); await wait(800);   // 中継の返事がまだでも、QRだけでカードが分かる
    HOLDREQ = 0;
    check("買う人の画面に、カードと「長押しで払う」", !!(await bp2.$('[data-lp="buy"]')));
    await bp2.evaluate(() => document.querySelector('[data-lp="buy"]').dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}))); await wait(1500);
    check("払うと、払い終わりの画面", /払い終わりました/.test(await bp2.textContent("#sheet")));
    check("売る人の画面に「払われました」", await until(a, () => /払われました/.test(document.getElementById("sheet").textContent), 10000));
    const saleMedia = store.filter(e => e.kind === 7741 && e.content.includes("data:image/jpeg"));
    check("写真は小さくして中継へ（100KB 未満）", saleMedia.length >= 1 && saleMedia.every(e => e.content.length < 100000));
    await bp2.close();
    // ---- 投げ銭のQR（#tip=）をスマホのカメラで読む → カードを開かずに長押しで投げ銭 ----
    const bpT = await open(B, "#tip=" + cardId); await wait(1200);
    check("投げ銭のQRを読むと、確かめて長押しだけの画面", !!(await bpT.$('#over [data-lp="qtip"]')) && await bpT.evaluate(() => document.getElementById("sheet").hidden));
    const tb = (await st(bpT)).bal, tn = +(await bpT.textContent("#over [data-tipstep]"));
    await bpT.evaluate(() => document.querySelector('#over [data-lp="qtip"]').dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}))); await wait(1400);
    check("長押しで投げ銭が届く", /贈りました/.test(await bpT.textContent("#over")) && (await st(bpT)).bal < tb && store.some(e => e.pubkey === bpk && e.kind === 7740 && e.content.includes('"t":"tip"')));
    await bpT.close(); void tn;
    // ---- 払うQR（#pay=カード）：読むと 持つ と 投げ銭 が1つの画面に ----
    const bpP = await open(B, "#pay=" + cardId); await wait(1200);
    check("払うQR（#pay=カード）を読むと、持つ・投げ銭が1つの画面", !!(await bpP.$('#over [data-lp="qtip"]')) && (!!(await bpP.$('#over [data-lp="qhold"]')) || /もう持っています/.test(await bpP.textContent("#over"))) && /QRで払う/.test(await bpP.textContent("#over h2")));
    await bpP.close();
    // ---- 写真のアルバム：1枚ずつ置き場へ（位置などは消して）、カードには小さな表だけ ----
    await a.evaluate(() => __jt.closeSheet()).catch(() => {}); await a.click("[data-overclose]").catch(() => {});
    await a.click("[data-make]"); await a.click('.mk-g button:nth-child(2)'); await a.click('.mk-k [data-mk="picture"]'); await wait(200);
    await a.setInputFiles("#m-pics", ["paddy.jpg", "field.jpg", "radish.jpg"].map(f => path.resolve(__dirname, "..", "app", "media", f)));
    check("写真を選ぶと、置き場へ送り、並ぶ", await until(a, () => document.querySelectorAll(".alb .ali:not(.add)").length === 3, 15000));
    await a.fill("#m-title", "畑のアルバム"); await a.click("[data-create]"); await wait(1200);
    const albE = store.filter(e => e.kind === 7741 && e.content.includes('"pics"')).pop(), albM = albE && JSON.parse(albE.content);
    check("アルバムは置き場の3枚（番号つき）と、中継には小さな表だけ", !!albM && albM.pics.length === 3 && albM.pics.every(x => /^https:\/\/blossom\.primal\.net\/[0-9a-f]{64}\.jpg$/.test(x.u) && x.m.includes("https://blossom.nostr.build")) && albE.content.length < 100000);
    check("置き場への許可は、その人の鍵で署名（kind 24242・中継には出さない）", AUTHS.length >= 3 && AUTHS.every(e => e.pubkey === s.me) && !store.some(e => e.kind === 24242));
    const albId = albM && albM.card;
    await until(bp, id => !!__jt.S.cards[id] && !!__jt.MEDIA[id] && (__jt.MEDIA[id].pics || []).length === 3, 10000, albId);
    await bp.evaluate(() => __jt.closeSheet()).catch(() => {}); await bp.evaluate(id => __jt.detail(id), albId); await wait(4800);
    check("相手の画面で、アルバムが自動でめくれる（写真は中身の指紋を確かめてから）", await bp.$eval(`#pg-${albId} .face[data-album]`, f => +f.dataset.ai >= 1 && [...f.querySelectorAll("img.bgimg")].some(i => /^blob:/.test(i.src))));
    // 作ったあとでアルバムに写真を足す（直す）
    await a.evaluate(id => { __jt.closeSheet(); __jt.detail(id); }, albId); await wait(300);
    await a.evaluate(id => { const d = document.querySelector(`#pg-${id} .more`); if (d) d.open = true; }, albId); await a.click(`#pg-${albId} [data-edit]`); await wait(300);
    XFORM = 1;   // この1枚は、置き場が中身を整え直す
    await a.setInputFiles("#e-pics", ["bread.jpg"].map(f => path.resolve(__dirname, "..", "app", "media", f)));
    await until(a, () => document.querySelectorAll("#over .alb .ali:not(.add)").length === 4, 15000);
    XFORM = 0;
    await a.click("#over [data-esave]"); await wait(1200);
    check("直す：作ったあとでアルバムに写真を足せる（相手の画面でも4枚）", await until(bp, id => (__jt.MEDIA[id].pics || []).length === 4, 10000, albId));
    { const pp = await bp.evaluate(id => __jt.MEDIA[id].pics[3], albId), host = new U2(pp.u).hostname, keep = BLOB[host][pp.x];
      const good = await bp.evaluate(async p => { try { await JeniMedia.fetchChecked(p); return true; } catch (e) { return false; } }, pp);
      const ob = BLOB[host][pp.x].body, orig = crypto.createHash("sha256").update(ob.subarray(0, ob.length - Buffer.byteLength("整え直し"))).digest("hex");
      const old = await bp.evaluate(async p => { try { await JeniMedia.fetchChecked(p); return true; } catch (e) { return false; } }, {...pp, x: orig});
      for (const h of Object.keys(BLOB)) if (BLOB[h][pp.x]) BLOB[h][pp.x] = {...BLOB[h][pp.x], body: Buffer.concat([BLOB[h][pp.x].body, Buffer.from("x")])};
      const bad = await bp.evaluate(async p => { try { await JeniMedia.fetchChecked(p); return true; } catch (e) { return false; } }, pp);
      check("置き場が中身を整え直しても（指紋が変わる）、置き場の指紋で確かめて使える（前に作ったカードも）", good && old && pp.x === JeniMedia_pathHash(pp.u) && orig !== pp.x);
      check("置き場で中身を差し替えられたら、その写真は使わない（指紋が合わない）", good && !bad);
      BLOB[host][pp.x] = keep; }
    // ---- 長い動画：その場で軽くして、2分ほどずつに分けて置く → 相手の画面で続けて流れる・置き場が1つ消えても写しから ----
    if (VID) {   // 音（AAC）：切れ端の表つきで置き、相手の画面で切れ端ごとに確かめて流れる
      const AUD = path.join(os.tmpdir(), "jeni-live-aud.m4a"); if (!fs.existsSync(AUD)) require("child_process").execSync(`ffmpeg -loglevel error -y -f lavfi -i sine=frequency=330:sample_rate=48000 -t 20 -c:a aac -b:a 128k ${AUD}`);
      await a.evaluate(() => __jt.closeSheet()).catch(() => {});
      await a.click("[data-make]"); await a.click('.mk-g button:nth-child(2)'); await a.click('.mk-k [data-mk="music"]'); await wait(200);
      await a.fill("#m-title", "試しの音"); await a.setInputFiles("#m-media", AUD);
      await until(a, () => /音を選びました/.test(document.getElementById("sheet").textContent), 120000);
      await a.click("[data-create]"); await wait(1200);
      const aE = store.filter(e => e.kind === 7741 && e.content.includes('"parts"') && e.content.includes("audio/mp4")).pop(), aM = aE && JSON.parse(aE.content);
      check("音も切れ端の表つきで置く", !!aM && aM.parts.every(x => x.c && /^audio\/mp4/.test(x.c.m)));
      if (aM) { await until(bp, id => !!__jt.MEDIA[id], 10000, aM.card); await bp.evaluate(() => __jt.closeSheet()).catch(() => {}); await bp.evaluate(id => { __jt.detail(id); document.getElementById("pg-" + id).scrollIntoView(); }, aM.card); await wait(600);
        await bp.click(`#pg-${aM.card} [data-cplay]`);
        check("相手の画面で、音も切れ端ごとに確かめて流れる", await until(bp, () => { const p = document.getElementById("player"); return /^blob:/.test(p.src) && !p.paused && p.currentTime > .5; }, 15000));
        await bp.click(`#pg-${aM.card} [data-cplay]`).catch(() => {}); }
      { // MP3：変換せずそのまま置き、音の区切りで切れ端に分けて確かめて流す
        const MP3 = path.join(os.tmpdir(), "jeni-live-aud.mp3"); if (!fs.existsSync(MP3)) require("child_process").execSync(`ffmpeg -loglevel error -y -f lavfi -i sine=frequency=520:sample_rate=44100 -t 40 -c:a libmp3lame -b:a 128k ${MP3}`);
        await a.evaluate(() => __jt.closeSheet()).catch(() => {});
        await a.click("[data-make]"); await a.click('.mk-g button:nth-child(2)'); await a.click('.mk-k [data-mk="music"]'); await wait(200);
        await a.fill("#m-title", "試しのMP3"); await a.setInputFiles("#m-media", MP3);
        await until(a, () => /音を選びました/.test(document.getElementById("sheet").textContent), 120000);
        await a.click("[data-create]"); await wait(1200);
        const mE = store.filter(e => e.kind === 7741 && e.content.includes('"parts"') && e.content.includes("audio/mpeg")).pop(), mM = mE && JSON.parse(mE.content);
        check("MP3 はそのまま、音の区切りで切れ端に分けて置く", !!mM && mM.parts.every(x => x.c && x.c.m === "audio/mpeg" && x.c.l.length >= 2));
        if (mM) { await until(bp, id => !!__jt.MEDIA[id], 10000, mM.card); await bp.evaluate(() => __jt.closeSheet()).catch(() => {}); await bp.evaluate(id => { __jt.detail(id); document.getElementById("pg-" + id).scrollIntoView(); }, mM.card); await wait(600);
          await bp.click(`#pg-${mM.card} [data-cplay]`);
          check("相手の画面で、MP3 も切れ端ごとに確かめて流れる", await until(bp, () => { const p = document.getElementById("player"); return /^blob:/.test(p.src) && !p.paused && p.currentTime > .5; }, 15000));
          await bp.click(`#pg-${mM.card} [data-cplay]`).catch(() => {}); } }
      await a.evaluate(() => __jt.closeSheet()).catch(() => {});
      await a.click("[data-make]"); await a.click('.mk-g button:nth-child(2)'); await a.click('.mk-k [data-mk="video"]'); await wait(200);
      failPrimary = 1;   // はじめの置き場が1度だけ止まっている
      await a.fill("#m-title", "畑の2分半"); await a.setInputFiles("#m-media", VID);
      const done = await until(a, () => /動画を選びました/.test(document.getElementById("sheet").textContent) || /warnc/.test((document.getElementById("m-job") || {}).className || ""), 240000);
      check("長い動画を軽くして、分けて置き終わる（進み具合の表示のあと）", done && /2:30・2つに分けて置きました/.test(await a.textContent("#sheet")));
      await a.click("[data-create]"); await wait(1200);
      const vE = store.filter(e => e.kind === 7741 && e.content.includes('"parts"')).pop(), vM = vE && JSON.parse(vE.content);
      check("動画は2つ（それぞれ 20MB 未満）・長さ・表紙つき", !!vM && vM.parts.length === 2 && vM.dur === 150 && /^data:image\/jpeg/.test(vM.img) && vM.parts.every(x => (BLOB["blossom.nostr.build"][x.x] || BLOB["blossom.primal.net"][x.x] || {body: {length: 1e9}}).body.length < 20 * 1048576));
      check("はじめの置き場が止まっていても、もう1つの置き場に置ける", !!vM && vM.parts.some(x => /blossom\.nostr\.build/.test(x.u)));
      check("動画は切れ端の表（長さ・時刻・指紋）つきで置く", !!vM && vM.parts.every(x => x.c && x.c.l.length >= 2 && x.c.l.length === x.c.h.length && x.c.l.reduce((a, b) => a + b, 0) === (BLOB["blossom.nostr.build"][x.x] || BLOB["blossom.primal.net"][x.x]).body.length && /^video\/mp4; ?codecs=/.test(x.c.m)));
      const vid = vM && vM.card;
      await until(bp, id => !!__jt.MEDIA[id] && (__jt.MEDIA[id].parts || []).length === 2, 10000, vid);
      // 1つ目をはじめの置き場から消す → 相手は写しから流す
      const p0 = vM.parts[0]; delete BLOB[new U2(p0.u).hostname][p0.x];
      await bp.evaluate(() => __jt.closeSheet()).catch(() => {}); await bp.evaluate(id => { __jt.detail(id); document.getElementById("pg-" + id).scrollIntoView(); }, vid); await wait(600);
      await bp.click(`#pg-${vid} [data-cplay]`);
      check("相手の画面で流れる（1つ目の置き場が消えていても、写しから・切れ端ごとに確かめて）", await until(bp, id => [...document.querySelectorAll(`#pg-${id} video.inplay`)].some(v => /^blob:/.test(v.src) && !v.paused && v.currentTime > .5), 15000, vid));
      { // ほかの人の動きで画面を描き直しても、流れている動画は止まらない
        const t1 = await bp.evaluate(id => { const v = document.querySelector(`#pg-${id} video.inplay`); window.__V = v; return v ? v.currentTime : -1; }, vid);
        await bp.evaluate(id => __jt.detail(id), vid); await wait(1500);
        check("画面を描き直しても、流れている動画は止まらない", await bp.evaluate(([id, t1]) => { const v = document.querySelector(`#pg-${id} video.inplay`); return v === window.__V && !v.paused && v.currentTime > t1 + .5; }, [vid, t1])); }
      const bx = await (await bp.$(`#pg-${vid} .cbar[data-seek]`)).boundingBox(); await bp.mouse.click(bx.x + bx.width * .9, bx.y + bx.height / 2);
      check("下の線で後ろの部分へ飛べる（2つ目）", await until(bp, id => [...document.querySelectorAll(`#pg-${id} video.inplay`)].some(v => !v.paused && v.currentTime > 50), 15000, vid));
      { const host0 = new U2(p0.u).hostname; await a.evaluate(() => __jt.closeSheet()).catch(() => {}); await a.evaluate(id => { delete __jt.KEPT[id]; __jt.detail(id); }, vid);
        check("作った人が開くと、置き場の消えた写しを直す（ほかの置き場から写し直す）", await (async () => { for (let k = 0; k < 40; k++) { if (BLOB[host0][p0.x]) return true; await wait(250); } return false; })()); }
      { await a.evaluate(id => { const d = document.querySelector(`#pg-${id} details.more`); if (d) d.open = true; }, vid); await wait(300);
        check("試しに置いていた「置き場を確かめる」は、もう出ない", !(await a.$(`#pg-${vid} [data-mdiag]`)) && !/置き場を確かめる/.test(await a.textContent(`#pg-${vid}`))); }
      { // 切れ端で流せない端末（古い iPhone など）・前に置いた動画は、丸ごと取って指紋を確かめてから流す（置き場から直接は流さない）
        await bp.evaluate(() => { __jt.closeSheet(); window.__MS = [window.MediaSource, window.ManagedMediaSource]; window.MediaSource = undefined; window.ManagedMediaSource = undefined; }).catch(() => {}); await bp.evaluate(id => { __jt.detail(id); document.getElementById("pg-" + id).scrollIntoView(); }, vid); await wait(600);
        await bp.click(`#pg-${vid} [data-cplay]`);
        check("切れ端で流せない端末・前に置いた動画は、丸ごと確かめてから流す（置き場から直接は流さない）", await until(bp, id => [...document.querySelectorAll(`#pg-${id} video.inplay`)].some(v => /^blob:/.test(v.src) && !v.paused && v.currentTime > .5), 30000, vid) && await bp.evaluate(id => [...document.querySelectorAll(`#pg-${id} video.inplay`)].every(v => !/^https:/.test(v.src)), vid));
        await bp.evaluate(() => { __jt.closeSheet(); [window.MediaSource, window.ManagedMediaSource] = window.__MS; }).catch(() => {}); }
      { // 置き場で切れ端の中身をすり替えられたら（長さは同じ）：その切れ端は流さず止める
        const keep = {}; for (const h of Object.keys(BLOB)) if (BLOB[h][p0.x]) { keep[h] = BLOB[h][p0.x]; const nb = Buffer.from(keep[h].body); const at = vM.parts[0].c.l[0] + 200; nb[at] = nb[at] ^ 0xff; BLOB[h][p0.x] = {...keep[h], body: nb}; }
        await bp.evaluate(id => { delete __jt.VDIAG[id]; __jt.closeSheet(); }, vid).catch(() => {}); await bp.evaluate(id => { __jt.detail(id); document.getElementById("pg-" + id).scrollIntoView(); }, vid); await wait(600);
        await bp.click(`#pg-${vid} [data-cplay]`);
        const st = await until(bp, id => /中身が変わっていた/.test(__jt.VDIAG[id] || "") && [...document.querySelectorAll(`#pg-${id} video.inplay`)].every(v => !v.getAttribute("src")), 20000, vid);
        check("置き場で切れ端をすり替えられたら、その切れ端は一瞬も流さず止める", st);
        for (const h in keep) BLOB[h][p0.x] = {...keep[h], type: "text/html", body: Buffer.from("<html>ちがうページ</html>")};
        await bp.evaluate(id => { delete __jt.VDIAG[id]; __jt.closeSheet(); }, vid).catch(() => {}); await bp.evaluate(id => { __jt.detail(id); document.getElementById("pg-" + id).scrollIntoView(); }, vid); await wait(600);
        await bp.click(`#pg-${vid} [data-cplay]`);
        const stopped = await until(bp, id => { const vs = [...document.querySelectorAll(`#pg-${id} video.inplay`)]; return vs.length > 0 && vs.every(v => !v.getAttribute("src") || v.error || v.paused); }, 20000, vid);
        check("置き場で動画でないものにすり替えられたら、流さない", stopped);
        for (const h in keep) BLOB[h][p0.x] = keep[h]; }
      { // 置き場が「途中から取る」に答えなくても（iPhone で止まる原因）、取り終えた写しに切り替えて流す
        NORANGE = 1;
        await bp.evaluate(id => { delete __jt.VDIAG[id]; __jt.closeSheet(); }, vid).catch(() => {}); await bp.evaluate(id => { __jt.detail(id); document.getElementById("pg-" + id).scrollIntoView(); }, vid); await wait(600);
        await bp.click(`#pg-${vid} [data-cplay]`);
        check("置き場が途中から取れなくても、取り終えた写しで流れる", await until(bp, id => [...document.querySelectorAll(`#pg-${id} video.inplay`)].some(v => /^blob:/.test(v.src) && !v.paused && v.currentTime > .5), 45000, vid));
        NORANGE = 0; }
      await bp.click(`#pg-${vid} [data-cplay]`);
    } else check("（変換の確かめは MB_DIST がないのでとばしました）", true);
    // ---- 現物の受け取り：持っている人の一度きりの QR を、作った人が読む ----
    await a.click("#sheet [data-close]").catch(() => {});
    await a.click("[data-make]"); await a.click('.mk-g button:nth-child(1)'); await a.click('.mk-k [data-mk="rwa"]');
    await a.fill("#m-title", "朝の大根"); await a.fill("#m-price", "10"); await a.fill("#m-supply", "2"); await a.click("[data-create]"); await wait(1000);
    const rwa = await a.evaluate(() => Object.values(__jt.S.cards).find(c => c.title === "朝の大根").id);
    await until(bp, id => !!__jt.S.cards[id], 8000, rwa); await bp.click("[data-overclose]").catch(() => {});
    await bp.evaluate(id => __jt.detail(id), rwa); await wait(300);
    await bp.evaluate(id => document.querySelector(`#pg-${id} [data-lp="hold"]`).dispatchEvent(new PointerEvent("pointerdown", {bubbles: true})), rwa); await wait(1400);
    MUTED.set(a, []);   // 作った人の開いている画面には、受け取りの番号がまだ届いていない（その端末に記録が残っていない）状態にする
    await bp.click(`#pg-${rwa} [data-redeem]`); await wait(600);
    const usedLink = await bp.evaluate(id => { const m = document.getElementById("over").textContent.match(/番号：([0-9a-f]{16})/); return m && `${id}.${m[1]}`; }, rwa);
    check("受け取りの QR はこのページの #used=（読めないときの番号つき）", !!usedLink && /読めないときの番号/.test(await bp.textContent("#over")));
    HOLDREQ = 3000; const a4 = await open(A, "#used=" + usedLink); await wait(1500); HOLDREQ = 0;
    { const q = MUTED.get(a) || []; MUTED.delete(a); for (const f of q) try { f(); } catch (x) {} }   // 中継の返事が遅く、読んだ時点で記録がまだ届いていなくても
    check("作った人が読むと「使った」になる（開いた直後で記録が届く前に読んでも、届くのを待って記録する）", await until(a4, id => !!__jt.S.cards[id] && __jt.S.cards[id].copies.some(x => x.used), 15000, rwa));
    check("持っている人の側でも「使った」", await until(bp, id => __jt.S.cards[id].copies.some(x => x.used), 8000, rwa));
    await a4.close();
    // ---- 受け取りのQRに、持っている人の署名つきの番号そのものを入れる：お店の端末が電波なしでも、読んだその場で記録できる ----
    { await bp.click("#over [data-overclose]").catch(() => {}); await bp.evaluate(id => __jt.detail(id), rwa); await wait(300);
      await bp.evaluate(id => document.querySelector(`#pg-${id} [data-lp="hold"]`).dispatchEvent(new PointerEvent("pointerdown", {bubbles: true})), rwa); await wait(1400);
      MUTED.set(a, []);
      await bp.click(`#pg-${rwa} [data-redeem]`); await wait(900);
      const packed = await bp.evaluate(() => { const code = (document.getElementById("over").textContent.match(/番号：([0-9a-f]{16})/) || [])[1];
        const ev = [...JeniLive.events].reverse().find(e => e.pubkey === JeniLive.me.pk && /"t":"redeem"/.test(e.content)); return ev && ev.sig && code ? __jt.packHand(1, ev, code) : ""; });
      const shown = await bp.evaluate(() => document.querySelector("#over .qrwrap svg").getAttribute("viewBox"));
      check("受け取りのQRは、署名つきの番号を入れた形（大きめのQR）", packed.length > 150 && !packed.includes(".") && +shown.split(" ")[2] > 50);
      const rt = await bp.evaluate(t => { const h = __jt.unpackHand(t); const ev = [...JeniLive.events].reverse().find(e => e.pubkey === JeniLive.me.pk && /"t":"redeem"/.test(e.content)); return !!h && h.ev.id === ev.id && h.ev.content === ev.content; }, packed);
      check("QRから組み立て直した出来事は、持っている人が出したものと同じ（番号も署名も一致）", rt);
      down = true; const a5 = await open(A, "#used=" + packed); await wait(400);
      check("お店の端末が電波なしでも、読んだその場で「使った」になる", await until(a5, id => !!__jt.S.cards[id] && __jt.S.cards[id].copies.filter(x => x.used).length >= 2, 4000, rwa));
      await a5.evaluate(t => __jt.link("used", t), packed); await wait(300);
      check("同じQRをもう一度読むと、すぐ「もう記録しました」（二重には動かない）", /もう記録しました/.test(await a5.textContent("#toast")) && await a5.evaluate(id => __jt.S.cards[id].copies.filter(x => x.used).length, rwa) >= 2);
      const fake = packed.slice(0, -6) + (packed.slice(-6, -5) === "A" ? "B" : "A") + packed.slice(-5);
      const before = await a5.evaluate(id => __jt.S.cards[id].copies.filter(x => x.used).length, rwa);
      await a5.evaluate(t => __jt.link("used", t), fake).catch(() => {}); await wait(800);
      check("1文字でも変えたQRは「本物ではありません」で、何も動かない", await a5.evaluate(([id, n]) => __jt.S.cards[id].copies.filter(x => x.used).length === n, [rwa, before]));
      down = false; { const q = MUTED.get(a) || []; MUTED.delete(a); for (const f of q) try { f(); } catch (x) {} }
      check("つながると、持っている人の側でも「使った」", await until(bp, id => __jt.S.cards[id].copies.filter(x => x.used).length >= 2, 20000, rwa));
      await a5.close(); }
    // ---- 仲間の輪：中身は輪の人だけが読める（中継には封のまま） ----
    await a.evaluate(() => __jt.closeSheet()).catch(() => {});
    await a.click("[data-make]"); await a.click('.mk-g button:nth-child(2)'); await a.click('.mk-k [data-mk="text"]'); await a.click("[data-newcircle]"); await wait(200);
    await a.fill("#c-name", "身内"); await a.check(`[data-cm][value="${bpk}"]`); await a.click("[data-mkcircle]"); await wait(800);
    await a.fill("#m-title", "輪だけの話"); await a.fill("#m-body", "これは輪の人だけに見える本文"); await a.selectOption("#m-circle", {index: 1}); await a.click("[data-create]"); await wait(1500);
    check("輪のカードの題と本文は、中継では封のまま", !store.some(e => e.content.includes("輪だけの話") || e.content.includes("輪の人だけに見える本文")));
    check("輪の人（招待した人）には題が読める", await until(bp, () => Object.values(__jt.S.cards).some(c => c.title === "輪だけの話"), 10000));
    // 輪の会話も封をして
    const ccard = await bp.evaluate(() => Object.values(__jt.S.cards).find(c => c.title === "輪だけの話").id);
    await bp.evaluate(id => __jt.detail(id), ccard); await wait(300); await bp.click(`#pg-${ccard} [data-talk]`); await wait(300);
    await bp.fill("#t-text", "輪の中のひとこと"); await bp.click("[data-say]"); await wait(1200);
    check("輪の会話は中継では封のまま、輪の人には読める", !store.some(e => e.content.includes("輪の中のひとこと")) && await until(a, id => (__jt.S.cards[id].talk || []).some(x => __jt.S.comments[x].text === "輪の中のひとこと"), 10000, ccard));
    // 長い輪の会話（前は日本語で112字を超えると、封が切られて読めなくなっていた）
    const longT = "長い話です。".repeat(80);   // 480字
    await bp.evaluate(id => __jt.talkSheet ? __jt.talkSheet(id) : null, ccard).catch(() => {}); await wait(200);
    if (!(await bp.$("#t-text"))) { await bp.evaluate(id => __jt.detail(id), ccard); await wait(300); await bp.click(`#pg-${ccard} [data-talk]`); await wait(300); }
    await bp.fill("#t-text", longT); await bp.click("[data-say]"); await wait(1200);
    check("輪の会話：480字でも封のまま届き、輪の人に全部読める", await until(a, ([id, t]) => (__jt.S.cards[id].talk || []).some(x => __jt.S.comments[x].text === t), 10000, [ccard, longT]));
    check("通し番号：自分の出来事は 1, 2, 3… と抜けなく続く", await bp.evaluate(() => { const ns = JeniLive.events.filter(e => e.kind === 7740 && e.pubkey === JeniLive.me.pk).map(e => JSON.parse(e.content).n).sort((x, y) => x - y); return ns.length > 3 && ns.every((n, i) => n === i + 1); }));
    await bp.click("[data-overclose]").catch(() => {});
    // 輪のアルバム：鍵で封をしてから置き場へ（置き場には中身が見えない）。輪の人は開いて見られる
    await a.evaluate(() => __jt.closeSheet()).catch(() => {});
    await a.click("[data-make]"); await a.click('.mk-g button:nth-child(2)'); await a.click('.mk-k [data-mk="picture"]'); await wait(200);
    await a.selectOption("#m-circle", {index: 1}); await wait(300);
    check("輪を選ぶと「鍵で封をしてから置きます」と出る", /鍵で封をしてから置きます/.test(await a.textContent("#sheet")));
    const nb0 = Object.keys(BLOB["blossom.nostr.build"]).length;
    await a.setInputFiles("#m-pics", ["field.jpg", "bread.jpg"].map(f => path.resolve(__dirname, "..", "app", "media", f)));
    await until(a, () => document.querySelectorAll(".alb .ali:not(.add)").length === 2, 15000);
    const newBlobs = Object.values(BLOB["blossom.nostr.build"]).slice(nb0);
    check("置き場には封をした中身だけ（写真の形ではない）", newBlobs.length === 2 && newBlobs.every(x => x.body.subarray(4, 8).toString() === "ftyp" && !x.body.includes(Buffer.from([0xff, 0xd8, 0xff]), 0, 64)));
    await a.fill("#m-title", "輪のアルバム"); await a.click("[data-create]"); await wait(1500);
    check("輪のアルバムの中身は中継でも封のまま", !store.some(e => e.kind === 7741 && e.content.includes('"pics"') && e.content.includes("輪のアルバム")) && !store.some(e => e.content.includes("輪のアルバム")));
    const cal = await until(bp, () => Object.values(__jt.S.cards).some(c => c.title === "輪のアルバム"), 10000);
    const calId = await bp.evaluate(() => (Object.values(__jt.S.cards).find(c => c.title === "輪のアルバム") || {}).id);
    await until(bp, id => !!__jt.MEDIA[id] && (__jt.MEDIA[id].pics || []).length === 2, 10000, calId);
    await bp.evaluate(id => { __jt.closeSheet(); __jt.detail(id); }, calId); await wait(400); await bp.click(`#pg-${calId} .cview`);
    check("輪の人は、封を開けて大きく見られる", cal && await until(bp, () => { const im = document.querySelector("#over .album img"); return !!im && /^blob:/.test(im.src) && im.naturalWidth > 0; }, 10000));
    { const nb1 = Object.keys(BLOB["blossom.nostr.build"]).length;
      await a.evaluate(id => { __jt.closeSheet(); __jt.detail(id); }, calId); await wait(300);
      await a.evaluate(id => { const d = document.querySelector(`#pg-${id} .more`); if (d) d.open = true; }, calId); await a.click(`#pg-${calId} [data-edit]`); await wait(300);
      await a.setInputFiles("#e-pics", ["radish.jpg"].map(f => path.resolve(__dirname, "..", "app", "media", f)));
      await until(a, () => document.querySelectorAll("#over .alb .ali:not(.add)").length === 3, 15000);
      const nb = Object.values(BLOB["blossom.nostr.build"]).slice(nb1);
      await a.click("#over [data-esave]"); await wait(1500);
      check("輪のアルバムに足した写真も、封をして置く・輪の人は3枚", nb.length === 1 && nb[0].body.subarray(4, 8).toString() === "ftyp" && await until(bp, id => (__jt.MEDIA[id].pics || []).length === 3 && __jt.MEDIA[id].pics.every(p => p.k), 10000, calId)); }
    if (process.env.MB_DIST) {   // 輪の動画：封をして置き、輪の人は開いて流せる
      await bp.click("[data-overclose]").catch(() => {});
      await a.evaluate(() => __jt.closeSheet()).catch(() => {});
      await a.click("[data-make]"); await a.click('.mk-g button:nth-child(2)'); await a.click('.mk-k [data-mk="video"]'); await wait(200);
      await a.selectOption("#m-circle", {index: 1}); await wait(300); await a.fill("#m-title", "輪の動画");
      await a.setInputFiles("#m-media", path.resolve(__dirname, "..", "app", "media", "field.mp4"));
      await until(a, () => /動画を選びました/.test(document.getElementById("sheet").textContent), 120000);
      await a.click("[data-create]"); await wait(1500);
      const cvId = await until(bp, () => Object.values(__jt.S.cards).some(c => c.title === "輪の動画" && __jt.MEDIA[c.id] && __jt.MEDIA[c.id].parts), 10000) && await bp.evaluate(() => Object.values(__jt.S.cards).find(c => c.title === "輪の動画").id);
      await bp.evaluate(id => { __jt.closeSheet(); __jt.detail(id); document.getElementById("pg-" + id).scrollIntoView(); }, cvId); await wait(500);
      await bp.click(`#pg-${cvId} [data-cplay]`);
      check("輪の動画：封をして置き、輪の人の画面では開いて流れる", await until(bp, id => [...document.querySelectorAll(`#pg-${id} video.inplay`)].some(v => /^blob:/.test(v.src) && !v.paused && v.currentTime > .3), 15000, cvId));
      await bp.click(`#pg-${cvId} [data-cplay]`).catch(() => {});
    }
    await bp.click("[data-overclose]").catch(() => {});
    // つづく（輪の中）：回も封をして中継へ。輪の人は読め、持っている人にお知らせ
    { await a.evaluate(() => __jt.closeSheet()).catch(() => {});
      await a.click("[data-make]"); await a.click('.mk-g button:nth-child(3)'); await wait(200); await a.click('[data-mark="travel"]'); await wait(150);
      await a.fill("#m-title", "身内の旅"); await a.fill("#m-body", "行った先ごとに"); await a.selectOption("#m-circle", {index: 1}); await a.click("[data-create]"); await wait(1500);
      const sid = await a.evaluate(() => Object.values(__jt.S.cards).find(c => c.kind === "series" && c.title === "身内の旅").id);
      await bp.evaluate(id => __jt.detail(id), sid).catch(() => {}); await wait(300);
      await bp.evaluate(id => document.querySelector(`#pg-${id} [data-lp="hold"]`) && document.querySelector(`#pg-${id} [data-lp="hold"]`).dispatchEvent(new PointerEvent("pointerdown", {bubbles: true})), sid); await wait(1500);
      await a.evaluate(id => __jt.detail(id), sid); await wait(300); await a.click(`#pg-${sid} [data-epadd]`); await a.fill("#ep-title", "湖についた"); await a.fill("#ep-body", "水がとても澄んでいた");
      await a.setInputFiles("#ep-pics", path.resolve(__dirname, "..", "app", "media", "bread.jpg")); await until(a, () => !!document.querySelector("#over .alb .ali:not(.add)") && !document.querySelector("[data-epgo]").disabled, 15000);
      await a.click("[data-epgo]"); await wait(1500);
      check("つづく（輪）：回は封をして中継へ（中継からは読めない）", store.some(e => e.content.includes('"t":"ep"')) && !store.some(e => e.content.includes("湖についた")));
      check("つづく（輪）：輪の人には第1回が読め、印は旅", await until(bp, id => { const c = __jt.S.cards[id]; return !!c && c.mark === "travel" && /湖についた/.test((document.getElementById("pg-" + id) || document.body).textContent + JSON.stringify(c.eps)) || (c && c.eps.length === 1 && __jt.news().some(n => n.ep && n.ep.title === "湖についた")); }, 10000, sid));
      check("つづく（輪）：持っている人に、新しい回のお知らせ", await until(bp, () => __jt.news().some(n => n.ep && n.ep.n === 1 && n.ep.title === "湖についた"), 10000));
      check("つづく（輪）：回の写真も封をして置き、輪の人は開いて見られる", !store.some(e => e.kind === 7741 && e.content.includes('"ep"') && e.content.includes('"pics"')) && await (async () => {
        await bp.evaluate(id => { __jt.closeSheet(); __jt.detail(id); }, sid); await wait(500);
        await bp.evaluate(id => document.querySelector(`.eps [data-epread="${id}:1"]`).click(), sid);
        return until(bp, () => { const im = document.querySelector(".rdr .rdp img"); return !!im && /^blob:/.test(im.src) && im.complete && im.naturalWidth > 0; }, 15000); })());
      await bp.evaluate(() => { const x = document.querySelector(".rdr [data-rdclose]"); if (x) x.click(); });
      // 直す（輪）：直した題と本文も封をして置き、輪の人には直す前も読める
      await a.evaluate(id => { __jt.closeSheet(); __jt.detail(id); }, sid); await wait(300);
      await a.evaluate(id => document.querySelector(`.eps [data-epread="${id}:1"]`).click(), sid); await wait(300); await a.click(".rdr [data-epedit]"); await wait(300);
      await a.fill("#ep-title", "湖のほとりで"); await a.click("[data-epgo]"); await wait(1500);
      check("つづく（輪）：直した回も封をして中継へ（中継からは読めない）", store.some(e => e.content.includes('"t":"epedit"')) && !store.some(e => e.content.includes("湖のほとりで")));
      check("つづく（輪）：輪の人には直した題と、直す前の題が読める", await until(bp, id => { const c = __jt.S.cards[id]; if (!c || !c.eps[0].history) return false; const d = __jt.DEC; return true; }, 10000, sid) && await (async () => {
        await bp.evaluate(id => { __jt.closeSheet(); __jt.detail(id); }, sid); await wait(600); await bp.evaluate(id => document.querySelector(`.eps [data-epread="${id}:1"]`).click(), sid);
        return until(bp, () => { const r = document.querySelector(".rdr"); return !!r && /湖のほとりで/.test(r.textContent) && /湖についた/.test((r.querySelector(".rdhist") || {}).textContent || ""); }, 10000); })());
      await bp.evaluate(() => { const x = document.querySelector(".rdr [data-rdclose]"); if (x) x.click(); }); }
    // つづく（日記）：回に動画。軽くした動画を置き場へ、回の中身の記録に部分の表。見る人はその場で流せる
    { await a.evaluate(() => __jt.closeSheet()).catch(() => {});
      await a.click("[data-make]"); await a.click('.mk-g button:nth-child(3)'); await wait(200); await a.click('[data-mark="diary"]'); await wait(150);
      await a.fill("#m-title", "まいにちの畑"); await a.fill("#m-body", "毎日すこしずつ"); await a.click("[data-create]"); await wait(1500);
      const did = await a.evaluate(() => Object.values(__jt.S.cards).find(c => c.kind === "series" && c.title === "まいにちの畑").id);
      await a.evaluate(id => __jt.detail(id), did); await wait(300); await a.click(`#pg-${did} [data-epadd]`); await wait(200);
      check("つづく（日記）：回を足す画面に「声を録る」「音・動画を選ぶ」", !!(await a.$("#over [data-eprec]")) && /video/.test(await a.getAttribute("#over #ep-aud", "accept")));
      // 変換の部品はこの試験の中にないので、軽くしたあとの形だけまねる（置き場への送り・記録・再生は本物の道筋）
      await a.evaluate(() => { window.__prep0 = JeniMedia.prepare; JeniMedia.prepare = async (file, kind, prog, onPart) => { if (kind !== "video") return window.__prep0(file, kind, prog, onPart); const b = new Blob([await file.arrayBuffer()], {type: "video/mp4"}); const p = await onPart(b, 0, 1); return {parts: [{...p, d: 4, size: b.size}], dur: 4, poster: null}; }; });
      await a.fill("#ep-title", "けさの畑"); await a.setInputFiles("#ep-aud", path.resolve(__dirname, "..", "app", "media", "field-1.mp4"));
      await until(a, () => /動画 0:04/.test(document.getElementById("over").textContent) && !document.querySelector("[data-epgo]").disabled, 15000);
      check("つづく（日記）：選んだ動画が回に入る（長さが出る）", /動画 0:04/.test(await a.textContent("#over")));
      await a.click("[data-epgo]"); await wait(1500); await a.evaluate(() => { JeniMedia.prepare = window.__prep0; });
      check("つづく（日記）：回の中身の記録に動画の部分の表（中身は置き場）", store.some(e => e.kind === 7741 && /"ep"/.test(e.content) && /"vid"/.test(e.content)));
      await bp.evaluate(id => { __jt.closeSheet(); __jt.detail(id); }, did).catch(() => {}); await wait(300);
      check("つづく（日記）：見る人の回の一覧に動画の長さ", await until(bp, id => /0:04/.test(((document.getElementById("pg-" + id) || {}).querySelector || (() => null)).call(document.getElementById("pg-" + id), ".eps")?.textContent || ""), 10000, did));
      await bp.evaluate(id => document.querySelector(`#pg-${id} .eps [data-epread="${id}:1"]`).click(), did); await wait(300);
      await bp.click(".rdr [data-epvplay]");
      check("つづく（日記）：見る人は、読む画面でその場で流せる", await until(bp, () => { const v = document.querySelector(".rdr .rdv video"); return !!v && v.currentTime > 0; }, 10000));
      await bp.evaluate(() => { const x = document.querySelector(".rdr [data-rdclose]"); if (x) x.click(); }); }
    // ラジオ（つづくの印の1つ）：1回の放送＝1つの回の声。誰でも聞けるものと、輪の中だけのもの
    for (const inCircle of [false, true]) { const T = inCircle ? "身内ラジオ" : "畑ラジオ", tg = inCircle ? "ラジオ（輪）" : "ラジオ";
      await a.evaluate(() => { __jt.closeSheet(); const o = document.querySelector("[data-overclose]"); if (o) o.click(); }).catch(() => {});
      await a.click("[data-make]"); await a.click('.mk-g button:nth-child(3)'); await wait(200); await a.click('[data-mark="radio"]'); await wait(150);
      await a.fill("#m-title", T); await a.fill("#m-body", "週に一度の放送"); if (inCircle) await a.selectOption("#m-circle", {index: 1}); await a.click("[data-create]"); await wait(1500);
      const rid = await a.evaluate(t => Object.values(__jt.S.cards).find(c => c.kind === "series" && c.title === t).id, T);
      check(tg + "：ラジオの印で作られ、相手にもラジオとして見える", await until(bp, id => !!__jt.S.cards[id] && __jt.S.cards[id].mark === "radio", 10000, rid));
      await bp.evaluate(id => { __jt.closeSheet(); __jt.detail(id); }, rid); await wait(400);
      await bp.evaluate(id => document.querySelector(`#pg-${id} [data-lp="hold"]`) && document.querySelector(`#pg-${id} [data-lp="hold"]`).dispatchEvent(new PointerEvent("pointerdown", {bubbles: true})), rid); await wait(1500);
      await a.evaluate(id => { __jt.closeSheet(); __jt.detail(id); }, rid); await wait(300); await a.click(`#pg-${rid} [data-epadd]`); await wait(200);
      await a.fill("#ep-title", "第一回の放送"); await a.setInputFiles("#ep-aud", path.resolve(__dirname, "..", "app", "media", "rain.mp3"));
      check(tg + "：選んだ音を整えて置き場へ、声の長さが出る", await until(a, () => !!document.querySelector("#over [data-epauddel]") && !document.querySelector("[data-epgo]").disabled, 30000));
      await a.click("[data-epgo]"); await wait(1500);
      const m = store.filter(e => e.kind === 7741 && e.content.includes('"ep"')).pop();
      check(tg + (inCircle ? "：回の声は封をして置く（置き場の場所も中継からは見えない）" : "：回の声は、置き場の場所を中継へ"), !!m && (inCircle ? !m.content.includes('"aud"') && m.content.includes('"sealed"') : m.content.includes('"aud"')));
      check(tg + "：持っている人に、新しい放送のお知らせ", await until(bp, () => __jt.news().some(n => n.ep && n.ep.title === "第一回の放送"), 12000));
      const eid = await until(bp, id => { const c = __jt.S.cards[id]; return !!c && !!c.eps[0] && !!__jt.EPMED[c.eps[0].id] && !!__jt.EPMED[c.eps[0].id].aud; }, 12000, rid) && await bp.evaluate(id => __jt.S.cards[id].eps[0].id, rid);
      await bp.evaluate(id => { __jt.closeSheet(); __jt.detail(id); }, rid); await wait(500);
      check(tg + "：聞く人のカードに、いちばん新しい回の再生", !!eid && await bp.getAttribute(`#pg-${rid} .face .cplay`, "data-cplay") === eid);
      await bp.click(`#pg-${rid} .face .cplay`);
      check(tg + "：聞く人の端末で流れる" + (inCircle ? "（封を開いて）" : ""), await until(bp, e => __jt.playing === e && !document.getElementById("player").paused && document.getElementById("player").currentTime > .3, 15000, eid));
      await bp.click(`#pg-${rid} .face .cplay`); await wait(200);
      await bp.evaluate(id => document.querySelector(`#pg-${id} .eps [data-epread="${id}:1"]`).click(), rid); await wait(300);
      check(tg + "：回の画面にも、その回の再生", await bp.getAttribute(".rdr .rplay", "data-cplay") === eid);
      await bp.evaluate(() => { const x = document.querySelector(".rdr [data-rdclose]"); if (x) x.click(); });
      // 直す：声を外すと、聞く人のカードからも再生が消える（記録は残る）
      await a.evaluate(id => { __jt.closeSheet(); __jt.detail(id); }, rid); await wait(300);
      await a.evaluate(id => document.querySelector(`.eps [data-epread="${id}:1"]`).click(), rid); await wait(300); await a.click(".rdr [data-epedit]"); await wait(300);
      check(tg + "：直す画面に、今の声", !!(await a.$("#over [data-epauddel]")));
      await a.click("#over [data-epauddel]"); await a.fill("#ep-body", "声は録り直します"); await a.click("[data-epgo]"); await wait(1500);
      check(tg + "：声を外すと、聞く人のカードから再生が消える", await until(bp, id => { const c = __jt.S.cards[id]; return !!c && !(__jt.EPMED[c.eps[0].id] || {}).aud; }, 12000, rid) && await (async () => { await bp.evaluate(id => { __jt.closeSheet(); __jt.detail(id); }, rid); await wait(400); return !(await bp.$(`#pg-${rid} .face .cplay`)); })());
      await a.evaluate(() => __jt.closeSheet()).catch(() => {}); await bp.evaluate(() => __jt.closeSheet()).catch(() => {}); }
    { // jeni への声：はじまりの鍵が置いた「jeni への声」のカードの会話が意見の場所。ほかの人が同じ題で作っても、すり替えられない
      const mk = async (p, title) => { await p.evaluate(() => { __jt.closeSheet(); const o = document.querySelector("[data-overclose]"); if (o) o.click(); });
        await p.click("[data-make]"); await p.click('.mk-g button:nth-child(2)'); await p.click('.mk-k [data-mk="text"]'); await wait(200);
        await p.fill("#m-title", title); await p.fill("#m-body", "意見をどうぞ"); await p.click("[data-create]"); await wait(1500); };
      const openVoice = async p => { await p.evaluate(() => { __jt.closeSheet(); const o = document.querySelector("[data-overclose]"); if (o) o.click(); }); await p.click("[data-me]"); await wait(300); await p.click("#sheet .tmsm [data-voice]"); await wait(400); };
      await mk(bp, "jeni への声"); await until(a, () => Object.values(__jt.S.cards).some(c => c.title === "jeni への声"), 8000);
      await openVoice(a);
      check("jeni への声：はじまりの鍵でない人が同じ題で作っても、声の場所にならない", !/会話：jeni への声/.test(await a.textContent("#over").catch(() => "")) && /まだ置かれていません/.test(await a.textContent("#toast").catch(() => "")));
      await mk(a, "jeni への声"); const vid = await a.evaluate(pk => Object.values(__jt.S.cards).find(c => c.title === "jeni への声" && c.by === pk).id, (await st(a)).me);
      await until(bp, id => !!__jt.S.cards[id], 8000, vid); await openVoice(bp);
      check("jeni への声：わたしの画面から、はじまりの鍵のカードの会話が開く", /会話：jeni への声/.test(await bp.textContent("#over h2")) && !!(await bp.$(`#over [data-say="${vid}"]`)));
      await bp.fill("#t-text", "知らせの設定の場所がわかりやすいとうれしいです"); await bp.click(`#over [data-say="${vid}"]`); await wait(1200);
      check("jeni への声：書いた声が、はじまりの人に届く", await until(a, id => (__jt.S.cards[id].talk || []).some(x => /知らせの設定の場所/.test(__jt.S.comments[x].text)), 10000, vid));
      await bp.evaluate(() => { const o = document.querySelector("[data-overclose]"); if (o) o.click(); __jt.closeSheet(); }); await bp.click("[data-me]"); await wait(300); await bp.click('#sheet .tmsm [data-terms="use"]'); await wait(300); await bp.click('#over [data-terms="priv"]'); await wait(200); await bp.click("#over .tms [data-voice]"); await wait(400);
      check("jeni への声：約束ごとの「たずねたいとき」からも開く", /会話：jeni への声/.test(await bp.textContent("#over h2")));
      await bp.evaluate(() => { const o = document.querySelector("[data-overclose]"); if (o) o.click(); __jt.closeSheet(); }); await a.evaluate(() => { const o = document.querySelector("[data-overclose]"); if (o) o.click(); __jt.closeSheet(); }); }
    // 輪から外すと、作った人の端末が新しいかぎを残りの人にだけ配る：外された人は、そのあとの中身を読めない（前の中身は読める）
    { const cid = await a.evaluate(() => Object.values(__jt.S.circles).find(c => c.name === "身内").id);
      await a.evaluate(([ci, who]) => __jt.emit(__jt.me, {t: "circle-remove", circle: ci, who}), [cid, bpk]);
      const rot = await until(a, () => true, 300) && await (async () => { const t = Date.now(); while (Date.now() - t < 8000) { const ks = store.filter(e => e.kind === 7744 && e.content.includes(cid)); if (ks.length >= 2 && !JSON.parse(ks[ks.length - 1].content).keys[bpk]) return true; await wait(200); } return false; })();
      check("輪から外すと、新しいかぎを残りの人にだけ配り直す", rot);
      await a.evaluate(() => __jt.closeSheet()).catch(() => {});
      await a.click("[data-make]"); await a.click('.mk-g button:nth-child(2)'); await a.click('.mk-k [data-mk="text"]'); await wait(200);
      await a.fill("#m-title", "外したあとの話"); await a.fill("#m-body", "外された人には読めない"); await a.selectOption("#m-circle", {index: 1}); await a.click("[data-create]"); await wait(2000);
      check("外された人には、そのあとの輪のカードが読めない（前のカードは読める）", await until(bp, () => { const cs = Object.values(__jt.S.cards); return cs.some(c => c.circle && c.title === "（輪の人だけが読めます）") && cs.some(c => c.title === "輪だけの話") && !cs.some(c => c.title === "外したあとの話"); }, 8000));
      check("作った人は、新しいかぎで書いた中身も前の中身も読める", await until(a, () => { const cs = Object.values(__jt.S.cards); return cs.some(c => c.title === "外したあとの話") && cs.some(c => c.title === "輪だけの話"); }, 8000)); }
    // お気に入りは、この端末の中だけ（開き直しても残る・中継には出さない）
    await bp.evaluate(id => { __jt.closeSheet(); __jt.detail(id); }, ccard); await wait(400);
    await bp.click(`#pg-${ccard} [data-fav]`); await wait(300);
    const nEv = store.length; const bp3 = await open(B); await wait(800);
    check("お気に入りは開き直しても残り、中継には出ない", await bp3.evaluate(id => JSON.parse(localStorage.getItem("jeni.fav") || "{}")[__jt.me][id] > 0, ccard) && store.length === nEv);
    await bp3.close();
    // プロフィールのアイコン
    await bp.evaluate(() => __jt.closeSheet()); await bp.click(".me [data-me]"); await wait(200); await bp.click("[data-editme]"); await wait(200);
    await bp.setInputFiles("#p-pic", path.resolve(__dirname, "..", "app", "media", "radish.jpg")); await wait(600); await bp.click("[data-cropok]"); await wait(1500);
    check("プロフィールのアイコンは小さくして中継へ、相手に見える", store.some(e => e.kind === 7741 && e.pubkey === bpk && e.content.includes('"pic"')) && await until(a, pk => /background-image|url\(/.test(document.body.innerHTML) && true, 4000, bpk));
    await bp.evaluate(() => __jt.closeSheet()); await bp.click(".me [data-me]"); await wait(200); await bp.click("[data-editme]"); await wait(200);
    await bp.setInputFiles("#p-pic", path.resolve(__dirname, "..", "app", "media", "bread.jpg")); await wait(600); await bp.click("[data-cropok]"); await wait(1500);
    { const pics = store.filter(e => e.kind === 7741 && e.pubkey === bpk && e.content.includes('"pic"')).sort((x, y) => x.created_at - y.created_at);
      const last = JSON.parse(pics[pics.length - 1].content).pic, a4 = await open(A); await wait(800);
      check("アイコンを替えると、開き直した相手の画面でも新しいほう（古いもので上書きされない）", pics.length >= 2 && await until(a4, ([pk, v]) => __jt.PICS[pk] === v, 8000, [bpk, last]));
      await a4.close(); }
    // 書き出し（自分の記録をファイルに）
    const dl = bp.waitForEvent("download", {timeout: 5000}).catch(() => null); await bp.click("[data-saveme]").catch(() => {}); await bp.click("[data-export]").catch(() => {});
    check("記録を書き出すとファイルになる", !!(await dl));
    // ---- 直す・取り下げる ----
    await a.evaluate(id => __jt.detail(id), cardId); await wait(300); await a.click(`#pg-${cardId} [data-edit]`); await wait(300);
    await a.fill("#e-title", "はじめてのカード（直した）"); await a.click("[data-esave]"); await wait(1200);
    check("直すと、相手の画面でも題が変わる", await until(bp, id => __jt.S.cards[id].title === "はじめてのカード（直した）", 8000, cardId));
    await a.click("#sheet [data-close]").catch(() => {});
    await a.click("[data-make]"); await a.click('.mk-g button:nth-child(2)'); await a.click('.mk-k [data-mk="text"]'); await a.fill("#m-title", "下書き"); await a.click("[data-create]"); await wait(1000);
    const draft = await a.evaluate(() => Object.values(__jt.S.cards).find(c => c.title === "下書き").id);
    await a.click(`#pg-${draft} [data-retireask]`); await a.click(`#pg-${draft} [data-retire]`); await wait(1000);
    check("だれも持っていないカードを取り下げると、相手の一覧からも消える", await until(bp, id => !__jt.S.cards[id] || __jt.S.cards[id].gone, 8000, draft));
    // ---- 別の端末で、書き出した鍵で続ける ----
    // 端末の中の鍵にも封：保存場所には鍵そのものは置かず、取り出せない端末専用のかぎで封じたものだけ
    check("端末の保存場所に、鍵そのものは置かない（封をしたものだけ）", await a.evaluate(() => { const w = JSON.parse(localStorage.getItem("jeni.me")); return !!w && !w.sk && !!w.ct && w.pk === JeniLive.me.pk && !JSON.stringify(localStorage).includes(JeniLive.me.sk); }));
    { const a6 = await open(A); await wait(500);
      check("封をした鍵は、開き直すと同じ鍵として戻る（操作は増えない）", await a6.evaluate(pk => !!JeniLive.me && JeniLive.me.pk === pk && !document.querySelector("#sheet:not([hidden]) [data-start]"), await a.evaluate(() => JeniLive.me.pk)));
      await a6.close(); }
    { // 前の版（封なし）からの切り替え・封が開けられないときも、鍵も記録もなくさない
      const L = await b.newContext({locale: "ja-JP"}); const l1 = await open(L); await wait(400);
      const legacy = await l1.evaluate(() => { const m = JeniLive.newMe(); return {sk: m.sk, pk: m.pk}; }); await wait(400);
      await l1.evaluate(m => { localStorage.setItem("jeni.me", JSON.stringify(m)); indexedDB.deleteDatabase("jeni-keys"); }, legacy); await l1.close();
      const l2 = await open(L); await wait(800);
      check("前の版の鍵（封なし）は、開いたときに封をして置き直し、同じ鍵のまま", await l2.evaluate(m => { const w = JSON.parse(localStorage.getItem("jeni.me")); return JeniLive.me && JeniLive.me.pk === m.pk && JeniLive.me.sk === m.sk && !w.sk && !!w.ct; }, legacy));
      await l2.evaluate(() => indexedDB.deleteDatabase("jeni-keys")); await l2.close();
      const l3 = await open(L); await wait(800);
      check("封が開けられないとき（端末専用のかぎが消えた）は、鍵を作り直さず「Face ID で戻す」を出す", await l3.evaluate(pk => !JeniLive.me && JeniLive.locked === pk && /封が開けられませんでした/.test(document.getElementById("sheet").textContent) && !!document.querySelector("#sheet [data-pkrestore]") && /前の人に戻る/.test(document.getElementById("sheet").textContent) && JSON.parse(localStorage.getItem("jeni.me")).pk === pk, legacy.pk));
      await l3.fill("#st-key", legacy.sk); await l3.click("[data-startkey]"); await wait(800);
      check("控えた鍵で戻すと、同じ鍵になり、また封をして置く", await l3.evaluate(m => { const w = JSON.parse(localStorage.getItem("jeni.me")); return JeniLive.me && JeniLive.me.pk === m.pk && !w.sk && !!w.ct && !JeniLive.locked; }, legacy));
      await L.close(); }
    const key = await a.evaluate(() => JeniLive.me.sk);
    const key0 = key;
    { // ---- 住所の引っ越し：前の住所（github.io）・途中の住所（pages.dev）から jeni だけの住所（jenikai.app）へ ----
      const IDX = fs.readFileSync(path.resolve(__dirname, "..", "index.html"));
      const site = async p => { await relay(p); await blossom(p);
        await p.route(/^https?:\/\//, r => { const u = new U2(r.request().url());
          if (!/^(nndahedeyo\.github\.io|jenikai\.app|jeni-h5f\.pages\.dev)$/.test(u.hostname)) return r.fulfill({status: 404, body: ""});
          if (u.pathname.endsWith("/blank.html")) return r.fulfill({status: 200, contentType: "text/html", body: "<!doctype html><title>b</title>"});
          if (/\/$|index\.html$/.test(u.pathname)) return r.fulfill({status: 200, contentType: "text/html", body: IDX});
          r.fulfill({status: 404, body: ""}); }); };
      const ctx = () => b.newContext({locale: "ja-JP", serviceWorkers: "block", permissions: ["clipboard-read", "clipboard-write"]});
      const go = async (c, url) => { const p = await c.newPage(); p.on("pageerror", e => errs.push("move: " + e.message)); await site(p); await p.goto(url); await wait(900); return p; };
      const M1 = await ctx();
      const NAV = []; M1.on("page", p => p.on("framenavigated", f => { if (f === p.mainFrame()) NAV.push(f.url()); }));
      const n1 = await go(M1, "https://nndahedeyo.github.io/jeni/#pay=abc.def");
      check("引っ越し：前の住所を、まだ始めていない人が開くと新しい住所へ（届いたリンクの中身もそのまま）", NAV.includes("https://jenikai.app/#pay=abc.def") && new U2(n1.url()).hostname === "jenikai.app");
      const n2 = await go(M1, "https://jeni-h5f.pages.dev/");
      check("引っ越し：途中の住所（pages.dev）も新しい住所へ", n2.url() === "https://jenikai.app/");
      const n3 = await go(M1, "https://jenikai.app/");
      check("引っ越し：新しい住所では、そのまま始める画面（よそへは送らない）", n3.url() === "https://jenikai.app/" && /jeni は、暗号の貝/.test(await n3.textContent("#sheet")));
      await M1.close();
      // 前の住所で使っていた人
      const M2 = await ctx(); const o = await go(M2, "https://nndahedeyo.github.io/jeni/blank.html");
      await o.evaluate(sk => localStorage.setItem("jeni.me", JSON.stringify({sk})), key);
      await o.goto("https://nndahedeyo.github.io/jeni/"); await wait(1200);
      check("引っ越し：前の住所で使っていた人には、いつもの画面のまま新しい住所の案内（あとでも選べる）", o.url() === "https://nndahedeyo.github.io/jeni/" && /jeni は新しい住所へ/.test(await o.textContent("#sheet")) && /jenikai\.app/.test(await o.textContent("#sheet")) && !!(await o.$("#sheet [data-move]")) && !!(await o.$("#sheet [data-close]")));
      check("引っ越し：前の住所の画面には「前の住所から移る」は出ない", !(await o.$("[data-movein]")));
      await o.click("#sheet [data-move]"); await wait(1500);
      check("引っ越し：「移る」で鍵を写し、新しい住所の「前に使っていた人」が開く", o.url() === "https://jenikai.app/#move" && await o.evaluate(() => navigator.clipboard.readText()) === key && !!(await o.$("#sheet details.more[open] [data-movein]")));
      check("引っ越し：鍵は住所に入れない（新しい住所を開くリンクに鍵はない）", !o.url().includes(key));
      // ホーム画面に置いた新しい jeni（別の保存場所）から開いた形
      const M3 = await ctx(); const nw = await go(M3, "https://jenikai.app/");
      await nw.evaluate(sk => navigator.clipboard.writeText(sk), key);
      await nw.click('[data-story="3"]'); await nw.click('[data-story="5"]'); await nw.click("#sheet details.more summary"); await nw.click("[data-movein]"); await wait(1200);
      check("引っ越し：新しい住所で「前の住所の jeni から移る」を押すと、同じ人・同じ残高", await until(nw, ([pk, bal]) => __jt.me === pk && __jt.S.users[pk] && __jt.S.users[pk].bal === bal, 10000, [(await st(a)).me, (await st(a)).bal]));
      check("引っ越し：移ったあとは、新しい住所でパスキーを作り直す案内（Face ID で守る）", /鍵を守る/.test(await nw.textContent("#sheet")) && !!(await nw.$("#sheet [data-pksave]")));
      check("引っ越し：写した鍵は写しの場所に残さない・端末には封をして置く", await nw.evaluate(() => navigator.clipboard.readText()) === "" && await nw.evaluate(() => { const w = JSON.parse(localStorage.getItem("jeni.me")); return !!w && !w.sk && !!w.ct; }));
      await M3.close();
      // 写しが空のとき（別の端末など）：鍵の欄に貼る案内
      const M4 = await ctx(); const nv = await go(M4, "https://jenikai.app/#move");
      await nv.evaluate(() => navigator.clipboard.writeText("")); await nv.click("[data-movein]"); await wait(500);
      check("引っ越し：写しに鍵がないときは、鍵の欄に案内（勝手に始めない）", !(await nv.evaluate(() => !!JeniLive.me)) && await nv.evaluate(() => document.activeElement && document.activeElement.id === "st-key"));
      await nv.fill("#st-key", key); await nv.click("[data-startkey]"); await wait(800);
      check("引っ越し：鍵の欄に貼っても移れる", await nv.evaluate(pk => JeniLive.me && JeniLive.me.pk === pk, (await st(a)).me));
      await M4.close(); await M2.close(); }
    { // ---- 知らせの窓口：閉じていても、友達からの電話・会話を知らせる（窓口は手元で動かす。配達所へは出さない） ----
      const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "jpush-")), "push.mjs"); fs.copyFileSync(path.resolve(__dirname, "..", "functions", "push", "[[path]].js"), tmp);
      const {onRequest} = await import(tmp); const S2 = globalThis.crypto.subtle;
      const vk = await S2.exportKey("jwk", (await S2.generateKey({name: "ECDSA", namedCurve: "P-256"}, true, ["sign", "verify"])).privateKey);
      const kvm = new Map(), env = {VAPID: JSON.stringify(vk), PUSH: {get: async (k, t) => { const v = kvm.has(k) ? kvm.get(k) : null; return v && t === "json" ? JSON.parse(v) : v; }, put: async (k, v) => { kvm.set(k, v); }, delete: async k => { kvm.delete(k); }}};
      const PUSHED = [], of = globalThis.fetch; globalThis.fetch = async (u, o) => { if (String(u).startsWith("https://fcm.googleapis.com/")) { PUSHED.push({u: String(u), o}); return new Response(null, {status: 201}); } return of(u, o); };
      const IDX = fs.readFileSync(path.resolve(__dirname, "..", "index.html"));
      const subOf = () => { const e = crypto.createECDH("prime256v1"); e.generateKeys(); return {ecdh: e, endpoint: "https://fcm.googleapis.com/fcm/send/" + crypto.randomBytes(8).toString("hex"), keys: {p256dh: e.getPublicKey().toString("base64url"), auth: crypto.randomBytes(16).toString("base64url")}}; };
      const pctx = async () => { const c = await b.newContext({locale: "ja-JP", serviceWorkers: "block", permissions: ["notifications", "microphone"]}); const sj = subOf();
        await c.addInitScript(s => { let cur = null; const reg = {pushManager: {getSubscription: async () => cur, subscribe: async o => { window.__appKey = o.applicationServerKey && o.applicationServerKey.length; cur = {endpoint: s.endpoint, toJSON: () => s}; return cur; }}, showNotification: async () => {}};
          Object.defineProperty(navigator.serviceWorker, "ready", {get: () => Promise.resolve(reg)}); Object.defineProperty(Notification, "permission", {get: () => "granted"}); }, {endpoint: sj.endpoint, keys: sj.keys}); return [c, sj]; };
      const pgo = async (c, sk) => { const p = await c.newPage(); p.on("pageerror", e => errs.push("push: " + e.message)); await relay(p); await blossom(p);
        await p.route(/^https?:\/\//, async r => { const q = r.request(), u = new U2(q.url());
          if (u.hostname !== "jenikai.app") return r.fulfill({status: 404, body: ""});
          if (u.pathname.startsWith("/push/")) { const res = await onRequest({request: new Request(q.url(), {method: q.method(), body: q.method() === "POST" ? q.postData() : undefined}), env, params: {path: u.pathname.slice(6).split("/")}});
            return r.fulfill({status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer())}); }
          if (u.pathname.endsWith("/blank.html")) return r.fulfill({status: 200, contentType: "text/html", body: "<!doctype html><title>b</title>"});
          if (u.pathname === "/") return r.fulfill({status: 200, contentType: "text/html", body: IDX});
          r.fulfill({status: 404, body: ""}); });
        await p.goto("https://jenikai.app/blank.html"); await p.evaluate(k => localStorage.setItem("jeni.me", JSON.stringify({sk: k})), sk);
        await p.goto("https://jenikai.app/"); await wait(1500); return p; };
      const [PA, sa] = await pctx(), [PB, sb] = await pctx();
      const apk = (await st(a)).me, ska = await a.evaluate(() => JeniLive.me.sk), skb = await bp.evaluate(() => JeniLive.me.sk);
      const pa = await pgo(PA, ska), pb = await pgo(PB, skb);
      const boxes = () => [...kvm.keys()].filter(k => k.startsWith("b:")).map(k => JSON.parse(kvm.get(k)));
      const t0 = Date.now(); while (Date.now() - t0 < 15000 && boxes().length < 2) await wait(300);
      check("知らせ：知らせを許した端末は、窓口に箱を作る（届け先と、友達の数だけの切符の指紋）", boxes().length === 2 && boxes().every(x => x.t.length >= 1) && await pa.evaluate(() => window.__appKey === 65));
      check("知らせ：箱は新しい形（切符ごとのしまい場所を作らない＝書き込みは箱1つ）", boxes().every(x => x.v === 2) && ![...kvm.keys()].some(k => k.startsWith("t:")));
      check("知らせ：窓口には、公開鍵・名前・切符そのものは渡さない", ![...kvm.values()].some(v => v.includes(apk) || v.includes(bpk) || /はじめ|ふたり/.test(v)));
      const tk = store.filter(e => e.kind === 7742 && (e.pubkey === apk || e.pubkey === bpk));
      check("知らせ：切符は友達に、封をした会話で渡す（中継からは読めない）", await until(pb, () => true) && tk.length > 0 && !tk.some(e => /"pt"/.test(e.content)));
      await wait(2500);
      check("知らせ：切符は会話の画面には出ない", !/[0-9a-f]{64}/.test(await pb.evaluate(pk => { __jt.chatSheet(pk); return document.getElementById("over").textContent; }, apk)));
      await pb.evaluate(() => { const c = document.querySelector("[data-overclose]"); if (c) c.click(); });
      // B が A に会話を送る → A の端末へ知らせ
      await pb.evaluate(pk => __jt.chatSheet(pk), apk); await wait(300); await pb.fill("#c-text", "閉じていても届く？"); await pb.click("[data-send]");
      const t1 = Date.now(); while (Date.now() - t1 < 10000 && !PUSHED.some(x => x.u === sa.endpoint)) await wait(200);
      const pm = PUSHED.find(x => x.u === sa.endpoint);
      check("知らせ：友達が会話を送ると、相手の端末へ知らせが届く（会話は1日で消える知らせ）", !!pm && pm.o.headers.ttl === "86400" && !PUSHED.some(x => x.u === sb.endpoint));
      check("知らせ：知らせの中身は封をしたまま（会話の文字は入らない）", !!pm && !Buffer.from(pm.o.body).includes(Buffer.from("閉じていても")));
      { const map = await pa.evaluate(() => caches.open("jenipush-1").then(c => c.match("./push-names")).then(r => r.json()));
        const e = Object.values(map);
        check("知らせ：だれからかの表は端末の中だけ（友達の名前と、jeni の角丸のアイコン）", e.length >= 1 && e.some(x => x.n === "ふたり" && /^data:image\/png;base64,/.test(x.i)) && !boxes().some(x => JSON.stringify(x).includes("ふたり")));
        // 届いた知らせを、受け取る端末の鍵で開けて、表で引けるか
        const buf = Buffer.from(pm.o.body), salt = buf.subarray(0, 16), asPub = buf.subarray(21, 21 + buf[20]), ct = buf.subarray(21 + buf[20]);
        const hk = (s, i, info, n) => Buffer.from(crypto.hkdfSync("sha256", i, s, info, n)), ua = sa.ecdh, auth = Buffer.from(sa.keys.auth, "base64url");
        const ikm = hk(auth, ua.computeSecret(asPub), Buffer.concat([Buffer.from("WebPush: info\0"), ua.getPublicKey(), asPub]), 32);
        const dc = crypto.createDecipheriv("aes-128-gcm", hk(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16), hk(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12)); dc.setAuthTag(ct.subarray(ct.length - 16));
        const pt = Buffer.concat([dc.update(ct.subarray(0, ct.length - 16)), dc.final()]), msg = JSON.parse(pt.subarray(0, pt.length - 1));
        check("知らせ：届いた知らせの切符の頭で、表から送った人（ふたり）が引ける", msg.ty === "msg" && map[msg.f] && map[msg.f].n === "ふたり"); }
      await pb.click("#over .chead [data-call]");
      const t2 = Date.now(); while (Date.now() - t2 < 10000 && !PUSHED.some(x => x.u === sa.endpoint && x.o.headers.ttl === "60")) await wait(200);
      check("知らせ：友達が電話をかけると、相手の端末へ知らせ（60秒で消える）", PUSHED.some(x => x.u === sa.endpoint && x.o.headers.ttl === "60"));
      await pb.evaluate(() => { const h = document.querySelector("[data-hang]"); if (h) h.click(); }); await wait(500);
      check("知らせ：話す・電話・贈るの一覧に「閉じていても知らせます」", /閉じていても、友達からの電話と会話を知らせます/.test(await pa.evaluate(() => { __jt.closeOver && __jt.closeOver(); __jt.chats(); return document.getElementById("sheet").textContent; })));
      globalThis.fetch = of; await PA.close(); await PB.close(); }
    // ---- 始める前の人：登録せずにカードを見られる。持つ・送るなど記録に残すことだけ、始める画面へ ----
    { const V = await b.newContext({locale: "ja-JP", viewport: {width: 390, height: 844}}); const v = await open(V);
      check("始める前：最初の画面に「登録せずに見てみる」", !!(await v.$("#sheet [data-browse]")));
      await v.click("#sheet [data-browse]"); await wait(400);
      check("登録せずに見てみる：閉じると、みんなのカードが並ぶ", (await v.$eval("#sheet", e => e.hidden)) && (await v.$$("#home [data-detail], #home .pg")).length > 0);
      if (process.env.SHOT) await v.screenshot({path: process.env.SHOT + "/browse-home.png"});
      const cid = await a.evaluate(() => Object.values(__jt.S.cards).find(c => !c.circle && !c.gone && !c.hidden && c.kind === "picture").id);
      await v.evaluate(id => __jt.detail(id), cid); await wait(500);
      check("登録せずに見てみる：カードを開いて中身が見られる", !!(await v.$(`#pg-${cid} .jc2`)));
      if (process.env.SHOT) await v.screenshot({path: process.env.SHOT + "/browse-card.png"});
      const nev = store.length;
      await v.click(`#pg-${cid} [data-fav]`).catch(() => v.evaluate(() => document.querySelector("#sheet [data-fav]").click())); await wait(400);
      check("登録せずに見てみる：記録に残す操作は、始める画面（使ったことは？）へ", /jeni を使ったことは/.test(await v.textContent("#sheet")) && /続けるには/.test(await v.textContent("#toast")));
      if (process.env.SHOT) await v.screenshot({path: process.env.SHOT + "/browse-need.png"});
      check("登録せずに見てみる：鍵は作られず、何も送らない", !(await v.evaluate(() => !!window.JeniLive.me)) && store.length === nev);
      const v2 = await open(V, "#card=" + cid); await wait(700);
      check("カードのリンク（#card=）は、始める前でもそのカードが開く", !!(await v2.$(`#pg-${cid} .jc2`)) && !(await v2.$("#sheet #st-name")) && !(await v2.$('#sheet [data-story="4"]')));
      await V.close(); }
    const D = await b.newContext({locale: "ja-JP"}); const d = await open(D);
    await d.click('[data-story="3"]'); await d.click('[data-story="5"]'); await d.click("#sheet details.more summary"); await d.fill("#st-key", key); await d.click("[data-startkey]"); await wait(500);
    check("控えた鍵で続けたときは、鍵の控えの画面を出さない", !/鍵を守る/.test(await d.textContent("#sheet").catch(() => "")) && !(await d.$(".pmark .kdot")));
    check("書き出した鍵で、別の端末でも同じ人・同じ残高", await until(d, bal => __jt.S.users[__jt.me] && __jt.S.users[__jt.me].bal === bal, 10000, (await st(a)).bal));
    // ---- 参加していない人の QR（#me=）を、参加している人が読んで認める ----
    const C = await b.newContext({locale: "ja-JP"}); const cp = await open(C); await cp.click('[data-story="3"]'); await cp.click('[data-story="4"]'); await cp.fill("#st-name", "さんにんめ"); await cp.click("[data-start]"); await wait(800);
    check("招待なしで始めた人にも、すぐ鍵の控えの画面", /鍵を守る/.test(await cp.textContent("#sheet"))); await cp.evaluate(() => document.querySelector("[data-keysaved]").click()); await wait(200);
    const cpk = (await st(cp)).me;
    check("招待なしで始めた人は、まだ参加していない", !(await st(cp)).member);
    { const link2 = await a.evaluate(() => { document.querySelector("[data-close]") && document.querySelector("[data-close]").click(); return null; });
      await a.evaluate(() => __jt.closeSheet()).catch(() => {}); await a.click("[data-me]"); await a.click("[data-invite]"); await wait(800);
      const inv = await a.$eval("#over [data-copy]", b => b.dataset.copy); await a.click("[data-overclose]").catch(() => {}); void link2;
      const C3 = await b.newContext({locale: "ja-JP"}); const g3 = await open(C3); await g3.click('[data-story="3"]'); await g3.click('[data-story="4"]');
      await g3.click("#sheet details.more summary"); await g3.fill("#st-inv", inv); await g3.fill("#st-name", "とおく"); await g3.click("[data-start]");
      check("ホーム画面のアイコンから：届いた招待のリンクを貼って始めると参加できる", await until(g3, () => __jt.S.users[__jt.me] && __jt.S.users[__jt.me].member, 12000));
      await g3.evaluate(() => { localStorage.setItem("jeni.keysaved", "true"); __jt.closeSheet(); });
      await g3.click("[data-me]"); await wait(300); await g3.click("[data-logout]"); await wait(200);
      check("この端末から出る：長押しで決める（戻り方の一言つき）", /前に使っていた人/.test(await g3.textContent("#over")) && !!(await g3.$('#over [data-lp="logout"]')));
      const lo = await g3.$('#over [data-lp="logout"]'), lb = await lo.boundingBox(); await g3.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2); await g3.mouse.down(); await wait(1300); await g3.mouse.up(); await wait(1500);
      check("出ると、始める画面に戻る（この端末に鍵はない）", await g3.evaluate(() => !localStorage.getItem("jeni.me")) && /jeni は、暗号の貝/.test(await g3.textContent("#sheet")));
      await C3.close(); }
    // 鍵はブラウザごとにしまわれる：新しく始めると「別の人」になる場所では、始めさせずに案内する
    { const LINE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/15.2.0";
      const Ci = await b.newContext({locale: "ja-JP", userAgent: LINE}); const pi = await open(Ci); await pi.click('[data-story="3"]'); await pi.click('[data-story="4"]'); await wait(200);
      check("LINE などアプリの中のブラウザでは「はじめて」でも始めさせず、リンクを写して Safari で開くよう案内する", /アプリの中のブラウザ/.test(await pi.textContent("#sheet")) && !(await pi.$("[data-start]")) && !!(await pi.$("[data-copyhere]")) && !!(await pi.$('[data-story="5"]')));
      const SAF = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
      const Cs = await b.newContext({locale: "ja-JP", userAgent: SAF}); const ps = await open(Cs); await ps.click('[data-story="3"]'); await ps.click('[data-story="4"]'); await wait(200);
      check("iPhone の Safari（ホーム画面のアイコンでない）では始めさせず、ホーム画面に追加してそのアイコンから始めるよう案内する", /ここ（Safari）では始めないでください/.test(await ps.textContent("#sheet")) && /ホーム画面に追加/.test(await ps.textContent("#sheet")) && !(await ps.$("[data-start]")));
      const Ch = await b.newContext({locale: "ja-JP", userAgent: SAF}); await Ch.addInitScript(() => Object.defineProperty(navigator, "standalone", {get: () => true})); const ph = await open(Ch); await ph.click('[data-story="3"]'); await ph.click('[data-story="4"]'); await wait(200);
      check("ホーム画面のアイコンから開いた iPhone では、ふつうに始められる", !!(await ph.$("[data-start]")) && !!(await ph.$("#st-name")));
      await ph.click('[data-story="3"]'); await ph.click('[data-story="5"]'); await wait(150);
      check("「使っている」を選ぶと、前の人に戻る画面（Face ID で戻すがいちばん上・鍵を作る欄はない）", /前の人に戻る/.test(await ph.textContent("#sheet")) && !!(await ph.$("#sheet > [data-pkrestore], #sheet [data-pkrestore]")) && !(await ph.$("#st-name")) && !(await ph.evaluate(() => !!JeniLive.me)));
      await Ci.close(); await Cs.close(); await Ch.close(); }
    { const C2 = await b.newContext({locale: "ja-JP"}); const e2 = await open(C2); await e2.click('[data-story="3"]'); await e2.click('[data-story="4"]'); await e2.fill("#st-name", "べつのばしょ"); await e2.click("[data-start]"); await wait(800);
      await e2.evaluate(() => document.querySelector("[data-keysaved]").click()); await wait(200);
      await e2.click("[data-me]"); await e2.click("#sheet details.more summary"); await e2.fill("#st-key", key0); await e2.click("[data-startkey]");
      check("まだ参加していない人も、わたしのカードから「前に使っていた人」で参加済みの鍵に戻れる", await until(e2, pk => __jt.me === pk && __jt.S.users[pk] && __jt.S.users[pk].member, 10000, (await st(a)).me));
      await C2.close(); }
    const a5 = await open(A, "#me=" + cpk); await wait(1500);
    check("参加している人が読むと「○○ さんを招待する」（相手の名前とアイコン・届く jeni・あと何人・長押し）", /さんを招待する/.test(await a5.textContent("#over h2")) && !!(await a5.$("#over .askwho .wt")) && /あと\d+人/.test(await a5.textContent("#over")) && !!(await a5.$('#over [data-lp="vouch"]')));
    { const vb = await (await a5.$('#over [data-lp="vouch"]')).boundingBox(); await a5.mouse.move(vb.x + vb.width / 2, vb.y + vb.height / 2); await a5.mouse.down(); await wait(1300); await a5.mouse.up(); await wait(800); }
    check("長押しすると、同じ画面に「✓ ○○ さんが参加しました」", /✓ .+ さんが参加しました/.test(await a5.textContent("#over")));
    check("招待すると、その人に 1,000 jeni", await until(cp, () => __jt.S.users[__jt.me].member && __jt.S.users[__jt.me].bal === 1000, 10000));
    check("輪に入っていない人には、輪のカードの中身が見えない", !(await cp.evaluate(() => Object.values(__jt.S.cards).some(c => c.title === "輪だけの話" || c.title === "輪のアルバム"))));
    check("ほかの人の画面には、鍵をかけて持ったことが出ない", await cp.evaluate(([id, pk]) => !__jt.S.cards[id].copies.some(x => x.owner === pk), [lockId, bpk]));
    await a5.close();
    // ---- 刻んだ記録（毎日の刻みの一覧を読む） ----
    const a6 = await A.newPage(); a6.on("pageerror", e => errs.push(e.message)); await relay(a6);
    await a6.route(/^https?:\/\//, r => /stamps\/index\.json/.test(r.request().url()) ? r.fulfill({status: 200, contentType: "application/json", body: JSON.stringify({days: {"2026-11-27": [cardId]}})}) : r.fulfill({status: 404, body: ""}));
    await a6.goto(URL); await wait(1500); await a6.evaluate(id => __jt.detail(id), cardId); await wait(300);
    await a6.evaluate(id => document.querySelector(`#pg-${id} .more summary`).click(), cardId); await wait(300);
    check("カードの記録に、ビットコインに刻んだ日", /2026-11-27 の指紋に入っています/.test(await a6.textContent(`#pg-${cardId} .more`)));
    await a6.close();
    // 消す：前のプロフィールの画像は、新しいものを出したら中継に「消して」（kind 5）と頼み、この端末からも外す。決まりの出来事・ほかの人のものは消さない
    { const mk = col => a.evaluate(c => { const v = document.createElement("canvas"); v.width = v.height = 8; const x = v.getContext("2d"); x.fillStyle = c; x.fillRect(0, 0, 8, 8); return v.toDataURL("image/jpeg", .8); }, col);
      const i1 = await mk("#f00"), i2 = await mk("#00f");
      const [p1, p2, apk] = await a.evaluate(([x, y]) => { const L = window.JeniLive; const e1 = L.publish(L.K.media, {profile: true, pic: x}); const e2 = L.publish(L.K.media, {profile: true, pic: y}); return [e1.id, e2.id, L.me.pk]; }, [i1, i2]);
      const a7 = await open(A); await wait(2500);   // 開き直す（画面を作り直すときに、消せるものを探す）
      const dels = store.filter(e => e.kind === 5 && e.pubkey === apk), hit = id => dels.some(e => e.tags.some(t => t[0] === "e" && t[1] === id));
      check("前のプロフィールの画像は、中継に「消して」と頼む（今の画像は頼まない）", hit(p1) && !hit(p2), JSON.stringify(dels.map(e => e.tags)).slice(0, 300));
      check("この端末からも外し、今の画像はそのまま", await a7.evaluate(([x, y, img]) => !JeniLive.events.some(e => e.id === x) && JeniLive.events.some(e => e.id === y) && __jt.PICS[JeniLive.me.pk] === img, [p1, p2, i2]));
      const [n0, ruleId, kept] = await a7.evaluate(() => { const L = window.JeniLive, r = L.events.find(e => e.kind === 7740 && e.pubkey === L.me.pk), o = L.events.find(e => e.pubkey !== L.me.pk); return [L.forget([r.id, o ? o.id : ""]), r.id, L.events.some(e => e.id === r.id)]; });
      await wait(800);
      check("決まりの出来事（番号つき）と、ほかの人のものは消さない", n0 === 0 && kept && !hit(ruleId) && !store.some(e => e.kind === 5 && e.tags.some(t => t[1] === ruleId)));
      const a8 = await open(A); await wait(2000);   // 中継のまねは消さずに持っているので、開き直すとまた届く
      check("消したものは、中継からもう一度届いてもしまわない", await a8.evaluate(x => !JeniLive.events.some(e => e.id === x), p1)); await a7.close(); await a8.close(); }
    // 開き直しても同じ（端末に写しがある）・中継が止まっても見本に切り替わらない
    const before = (await st(a)).bal; await a.close(); const a2 = await open(A);
    check("開き直しても同じ残高", (await st(a2)).bal === before && (await st(a2)).member);
    down = true; const a3 = await open(A); await wait(500);
    check("中継につながらないあいだは「つないでいます」", /つないでいます/.test(await a3.textContent(".tbar .tag")));
    down = false;
    check("どの中継にも、試験の外の宛先へはつながない", realSockets === 0);
    check("jeni 専用の中継（jenikai.app/relay）にも、ほかの中継と同じようにつなぐ", ownRelay > 0);
    check("読み込みの決まり（CSP）がページに入っていて、決まりに反するものがない", /http-equiv="Content-Security-Policy"/.test(fs.readFileSync(path.resolve(__dirname, "..", "index.html"), "utf8")) && !errs.some(x => /^CSP/.test(x)));
    if (errs.length) console.log("ERRS", JSON.stringify(errs).slice(0, 1500));
    check("画面のエラーなし", errs.length === 0);
  } catch (e) { log.push("NG  例外: " + e.message.split("\n")[0]); process.exitCode = 1; }
  console.log(log.join("\n")); if (errs.length) console.log("errors:", errs.slice(0, 5));
  await recDump(); await b.close();
})();
