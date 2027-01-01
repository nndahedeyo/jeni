// テスト版（つながない）の画面の確かめ。使い方: node tests/test.e2e.js（どこにも送らない）
const {chromium} = require("playwright"); const http = require("http"), fs = require("fs"), path = require("path");
const RECP = []; const RECSET = new Set();
async function recDump() { if (!process.env.REC) return;
  const fs2 = require("fs"); let prev = []; try { prev = fs2.readFileSync(process.env.REC, "utf8").split("\n").filter(Boolean); } catch (e) {} fs2.writeFileSync(process.env.REC, [...new Set([...prev, ...RECSET])].sort().join("\n") + "\n"); }
const root = path.join(__dirname, "..", "app");
// 置き場と同じく、一部だけの読み込み（Range・206）に応える（動画の途中へ飛ぶのに要る）
const TYPES = {".mp4": "video/mp4", ".mp3": "audio/mpeg", ".jpg": "image/jpeg", ".html": "text/html; charset=utf-8", ".js": "text/javascript"};
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split("?")[0]));
  if (!(fs.existsSync(f) && fs.statSync(f).isFile())) return r.writeHead(404).end();
  const n = fs.statSync(f).size, ty = TYPES[path.extname(f)] || "application/octet-stream", m = /bytes=(\d*)-(\d*)/.exec(q.headers.range || "");
  if (!m) { r.writeHead(200, {"Content-Type": ty, "Content-Length": n, "Accept-Ranges": "bytes"}); return fs.createReadStream(f).pipe(r); }
  const a = m[1] ? +m[1] : 0, z = m[2] ? Math.min(+m[2], n - 1) : n - 1;
  r.writeHead(206, {"Content-Type": ty, "Content-Length": z - a + 1, "Content-Range": `bytes ${a}-${z}/${n}`, "Accept-Ranges": "bytes"}); fs.createReadStream(f, {start: a, end: z}).pipe(r); }).listen(8781);
let ok = 0, ng = 0; const check = (n, v) => { v ? ok++ : ng++; console.log((v ? "OK " : "NG ") + n); };
const SHOT = process.env.SHOT;
const K = c => c.repeat(64);
// 変換の部品（Mediabunny）は、ネットにつながず手元の写しを使う（MB_DIST に tsc で組み立てたもの。なければ変換の確かめはとばす）
const MB_DIST = process.env.MB_DIST || "";
const os = require("os"), cp = require("child_process");
let VID = "";
try { if (MB_DIST && fs.existsSync(MB_DIST)) { VID = path.join(os.tmpdir(), "jeni-t12.mp4"); if (!fs.existsSync(VID)) cp.execSync(`ffmpeg -loglevel error -y -f lavfi -i testsrc2=size=1280x720:rate=30 -f lavfi -i sine=frequency=440:sample_rate=48000 -t 12 -c:v libx264 -preset veryfast -b:v 4M -c:a aac -b:a 128k -pix_fmt yuv420p ${VID}`); } } catch (e) { VID = ""; }
async function routeMB(p) {
  await p.route("https://cdn.jsdelivr.net/**", r => { const u = r.request().url(), h = {"access-control-allow-origin": "*"};
    if (u.endsWith("mediabunny.min.mjs")) return r.fulfill({contentType: "text/javascript", headers: h, body: 'export * from "./m/modules/src/index.js";'});
    const m = u.match(/dist\/bundles\/m\/(.*)$/); if (m && MB_DIST && fs.existsSync(path.join(MB_DIST, m[1]))) return r.fulfill({contentType: "text/javascript", headers: h, body: fs.readFileSync(path.join(MB_DIST, m[1]))});
    r.fulfill({status: 404, body: ""}); });
}
(async () => {
  const b = await chromium.launch();
  for (const [w, cs] of [[390, "dark"], [320, "light"]]) {
    const p = await b.newPage({locale: process.env.LANG_EN ? "en-US" : "ja-JP", viewport: {width: w, height: 844}, colorScheme: cs, deviceScaleFactor: SHOT ? 2 : 1, hasTouch: true}); const errs = []; if (process.env.REC) { await p.exposeFunction("__jaRec", x => RECSET.add(x)).catch(() => {}); await p.addInitScript({path: path.join(__dirname, "i18n", "rec.js")}); } if (process.env.LANG_EN) await p.addInitScript(() => { Object.defineProperty(navigator, "languages", {get: () => ["en-US", "en"]}); Object.defineProperty(navigator, "language", {get: () => "en-US"}); });
    // 「くわしく」の中にあるものを押すときは、人と同じように先に「くわしく」を開く
    const click0 = p.click.bind(p);
    const rec = async id => { await p.evaluate(id => { const d = document.querySelector(`#pg-${id} .more`); if (!d.open) d.querySelector("summary").click(); }, id); await p.waitForTimeout(150); };
    p.click = async (sel, o) => { await p.evaluate(sl => { const el = document.querySelector(sl); const d = el && el.closest("details.more"); if (d && !d.open) d.querySelector("summary").click(); }, sel).catch(() => {}); return click0(sel, o); };
    p.on("pageerror", e => errs.push(e.message)); await routeMB(p);
    await p.goto("http://localhost:8781/_t.html"); await p.waitForTimeout(400);
    const tag = `[${w} ${cs}]`;
    const id = t => p.evaluate(t => Object.values(__jt.S.cards).find(c => c.title === t).id, t);
    const bal = () => p.evaluate(() => __jt.S.users[__jt.me].bal);
    const total = () => p.evaluate(() => Object.values(__jt.S.users).reduce((s, u) => s + u.bal, 0) === Object.values(__jt.S.users).filter(u => u.member).length * 1000);
    const lp = async sel => { const el = await p.$(sel); const bx = await el.boundingBox(); await p.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); await p.mouse.down(); await p.waitForTimeout(1300); await p.mouse.up(); await p.waitForTimeout(300); };
    const tap = async sel => { const el = await p.$(sel); const bx = await el.boundingBox(); await p.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); await p.mouse.down(); await p.waitForTimeout(150); await p.mouse.up(); await p.waitForTimeout(250); };
    check(tag + " 横にはみ出さない", !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
    if (SHOT) await p.screenshot({path: `${SHOT}/home-${w}.png`});
    // 一覧の行を押すと、カードが1枚ずつのページで開く
    const rain = await id("雨の作業小屋");
    await p.click(`#home [data-detail="${rain}"].line`); await p.waitForTimeout(400);
    check(tag + " カードのページで開く（上下にめくれる）", await p.evaluate(id => document.getElementById("sheet").classList.contains("feed") && !!document.getElementById("pg-" + id) && document.querySelectorAll(".pg").length > 3, rain));
    check(tag + " 1ページにカードと押すものだけ（画面に収まる）", await p.evaluate(id => { const g = document.getElementById("pg-" + id).getBoundingClientRect(); return g.height <= innerHeight; }, rain));
    if (SHOT) await p.screenshot({path: `${SHOT}/page-${w}.png`});
    // 短く押しても持たない。長押しで持つ（印が現れる）
    const b0 = await bal();
    await tap(`#pg-${rain} [data-lp="hold"]`);
    check(tag + " 短く押しただけでは jeni が動かない", await bal() === b0);
    await lp(`#pg-${rain} [data-lp="hold"]`); await p.waitForTimeout(1500);
    check(tag + " 長押しで持つ・40 jeni 減る・印が現れる", await bal() === b0 - 40 && await p.$eval(`#pg-${rain} .jc2`, e => e.classList.contains("held")));
    if (SHOT) await p.screenshot({path: `${SHOT}/held-${w}.png`});
    // 見せ方を変える
    await p.click(`#pg-${rain} [data-vis]`); await p.waitForTimeout(200);
    check(tag + " 見せ方を「かくす（分け前あり）」に変えられる", (await p.textContent(`#pg-${rain} .minor`)).includes("かくす（分け前あり）"));
    // 投げ銭：金額を選んで長押し
    const waves = await id("Ambient Waves");
    await p.evaluate(id => document.getElementById("pg-" + id).scrollIntoView(), waves); await p.waitForTimeout(200);
    check(tag + " 投げ銭の額は最初に届く量に合わせた段（はじめ 1）", (await p.textContent(`#pg-${waves} [data-tipstep]`)) === "1");
    await p.click(`#pg-${waves} [data-tipstep]`);
    check(tag + " 額を押すと 1→5 に変わる（画面はそのまま）", (await p.textContent(`#pg-${waves} [data-tipstep]`)) === "5");
    const b1 = await bal(); await lp(`#pg-${waves} [data-lp="tip"]`);
    check(tag + " となりを長押しで投げ銭（5 jeni）・合計は変わらない", await bal() === b1 - 5 && await total());
    // 動画はカードの中で再生
    const field = await id("畑の一日");
    await p.evaluate(id => document.getElementById("pg-" + id).scrollIntoView(), field);
    await p.click(`#pg-${field} [data-cplay]`); await p.waitForTimeout(800);
    check(tag + " 動画はカードの中で再生", await p.evaluate(id => { const v = document.querySelector(`#pg-${id} video.inplay`); return !!v && !v.paused; }, field));
    if (SHOT) await p.screenshot({path: `${SHOT}/video-${w}.png`});
    { const bar = await p.$(`#pg-${field} .cbar[data-seek]`), bx = await bar.boundingBox();
      await p.mouse.click(bx.x + bx.width * .4, bx.y + bx.height / 2); await p.waitForTimeout(2600);
      const st = await p.evaluate(id => [...document.querySelectorAll(`#pg-${id} video.inplay`)].map(v => ({src: v.getAttribute("src") || "", on: !v.paused, d: v.duration})), field);
      check(tag + " 分けて置いた動画：1つ目が終わると、2つ目が続けて流れる（先に取っておいた2つ目）", st.length === 1 && st[0].on && (/field-2/.test(st[0].src) || /^blob:/.test(st[0].src)));
      await p.mouse.click(bx.x + bx.width * .2, bx.y + bx.height / 2); await p.waitForTimeout(500);
      const st2 = await p.evaluate(id => [...document.querySelectorAll(`#pg-${id} video.inplay`)].map(v => ({src: v.getAttribute("src") || "", on: !v.paused, t: v.currentTime})), field);
      check(tag + " 下の線を押すと、その所へ（前の部分にも戻れる）", st2.some(v => /field-1/.test(v.src) && v.on && v.t < 3));
      const wb = await p.$eval(`#cbar-${field}`, e => parseFloat(e.style.width));
      check(tag + " 線の長さは全体の中の位置", wb > 10 && wb < 45);
      await p.click(`#pg-${field} [data-cplay]`); }
    // アルバム：カードの表で自動でめくれ、押すと大きく
    { const alb = await id("田んぼと畑の朝");
      await p.evaluate(id => { __jt.detail(id); document.getElementById("pg-" + id).scrollIntoView(); }, alb); await p.waitForTimeout(4700);
      check(tag + " アルバム：カードの表で自動でめくれる・枚数が出る", await p.$eval(`#pg-${alb} .face[data-album]`, f => +f.dataset.ai >= 1 && /写真・3枚/.test(f.textContent)));
      await p.click(`#pg-${alb} .cview`); await p.waitForTimeout(500);
      check(tag + " 押すと大きく1枚ずつ（何枚目か出る）", !!(await p.$("#over .album img")) && /\d \/ 3/.test(await p.textContent("#over .adots")));
      await p.click('#over [data-astep="1"]'); await p.waitForTimeout(300);
      check(tag + " 右を押すと次の写真", /\d \/ 3/.test(await p.textContent("#over .adots")));
      await p.click("#over [data-overclose]"); }
    // 中身はだれでも全部（文章）
    const soil = await id("土を耕すということ");
    check(tag + " 文章は持っていなくても全部読める", (await p.textContent(`#pg-${soil} .body`)).includes("小さな道ができました"));
    // 記録（下から）：持っている人
    check(tag + " 記録のリンクはなく、くわしく・記録にまとまっている", !(await p.$(`#pg-${waves} [data-rec]`)) && /くわしく・記録/.test(await p.textContent(`#pg-${waves} .more summary`)));
    await rec(waves);
    check(tag + " くわしく・記録を開くと持っている人", (await p.textContent(`#pg-${waves} .more`)).includes("持っている人"));
    if (SHOT) await p.screenshot({path: `${SHOT}/rec-${w}.png`});
    // 押している途中ではなすと、持たない（印も消える）
    const curry = await id("特製スパイスカレー"), paddy = await id("田んぼと畑の朝");
    await p.evaluate(id => document.getElementById("pg-" + id).scrollIntoView(), paddy);
    { const el = await p.$(`#pg-${paddy} [data-lp="hold"]`); const bx = await el.boundingBox(); await p.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); await p.mouse.down(); await p.waitForTimeout(500);
      check(tag + " 押しているあいだ印が描かれていく", await p.$eval(`#pg-${paddy} .jc2`, e => e.classList.contains("drawing")));
      await p.mouse.up(); await p.waitForTimeout(300);
      check(tag + " 途中ではなすと持たない", !(await p.$eval(`#pg-${paddy} .jc2`, e => e.classList.contains("drawing") || e.classList.contains("held")))); }
    // 全画面：カードだけ
    await p.click("[data-imm]"); await p.waitForTimeout(200);
    check(tag + " 全画面ではカードだけ", await p.evaluate(id => document.getElementById("sheet").classList.contains("imm") && getComputedStyle(document.querySelector(`#pg-${id} .acts2`)).display === "none", paddy));
    if (SHOT) await p.screenshot({path: `${SHOT}/imm-${w}.png`});
    await p.click("[data-imm]"); void curry;
    { const tap2 = async () => { await p.$eval(`#pg-${paddy} .face`, e => e.scrollIntoView({block: "center"})); await p.waitForTimeout(100); const fb = await (await p.$(`#pg-${paddy} .face`)).boundingBox(), x = fb.x + fb.width * 0.25, y = fb.y + fb.height * 0.42; await p.mouse.click(x, y); await p.waitForTimeout(90); await p.mouse.click(x, y); await p.waitForTimeout(250); };
      await tap2(); const on = await p.evaluate(() => document.getElementById("sheet").classList.contains("imm"));
      await tap2(); const off = await p.evaluate(() => !document.getElementById("sheet").classList.contains("imm"));
      check(tag + " カードを2回たたくと全画面、もう一度2回たたくと戻る", on && off); }
    // 左へスワイプしても戻らない（右へスワイプで戻る）
    await p.evaluate(() => { const s = (x, y, type) => { const t = new Touch({identifier: 1, target: document.body, clientX: x, clientY: y}); document.dispatchEvent(new TouchEvent(type, {touches: type === "touchend" ? [] : [t], changedTouches: [t], bubbles: true})); }; s(300, 400, "touchstart"); s(60, 410, "touchend"); });
    await p.waitForTimeout(200);
    check(tag + " 左へスワイプでは戻らない", await p.evaluate(() => !document.getElementById("sheet").hidden));
    // 横にスワイプで戻る
    await p.touchscreen.tap(5, 400).catch(() => {});
    await p.evaluate(() => { const s = (x, y, type) => { const t = new Touch({identifier: 1, target: document.body, clientX: x, clientY: y}); document.dispatchEvent(new TouchEvent(type, {touches: type === "touchend" ? [] : [t], changedTouches: [t], bubbles: true})); }; s(40, 400, "touchstart"); s(260, 410, "touchend"); });
    await p.waitForTimeout(300);
    check(tag + " 横にスワイプすると一覧へ戻る", await p.evaluate(() => document.getElementById("sheet").hidden));
    // 一覧を左右にはらっても項目は変わらない（項目はアイコンを横に滑らせて選ぶ）。アイコンの並びの上でのはらいは、並びが滑るだけ
    await p.evaluate(() => { const s = (x, y, type) => { const t = new Touch({identifier: 1, target: document.querySelector("#home .list"), clientX: x, clientY: y}); document.querySelector("#home .list").dispatchEvent(new TouchEvent(type, {touches: type === "touchend" ? [] : [t], changedTouches: [t], bubbles: true})); }; s(300, 600, "touchstart"); s(60, 610, "touchend"); });
    await p.waitForTimeout(300);
    check(tag + " 一覧を左右にはらっても項目は変わらない", await p.$eval('[data-f="all"]', e => e.getAttribute("aria-pressed") === "true"));
    await p.evaluate(() => { const m = document.querySelector(".menu"); const s = (x, y, type) => { const t = new Touch({identifier: 1, target: m, clientX: x, clientY: y}); m.dispatchEvent(new TouchEvent(type, {touches: type === "touchend" ? [] : [t], changedTouches: [t], bubbles: true})); }; s(60, 300, "touchstart"); s(300, 302, "touchend"); });
    await p.waitForTimeout(200);
    check(tag + " アイコンの並びの上で右へはらっても、ほかの画面は動かない", await p.$eval('[data-f="all"]', e => e.getAttribute("aria-pressed") === "true") && await p.evaluate(() => document.getElementById("sheet").hidden));
    check(tag + " 選んでいるアイコンがはっきり（緑の地に白）・名前と枚数はしぼりとアイコンの間に控えめに", await p.evaluate(() => getComputedStyle(document.querySelector('.menu [aria-pressed="true"]')).color === "rgb(255, 255, 255)") && /すべて・\d+枚/.test(await p.textContent(".me .mcap")) && await p.evaluate(() => { const c = document.querySelector(".me .mcap").getBoundingClientRect(), m = document.querySelector(".menu-w").getBoundingClientRect(), d = document.querySelector(".mods").getBoundingClientRect(); return c.bottom <= m.top + 1 && c.top >= d.bottom - 1 && parseFloat(getComputedStyle(document.querySelector(".me .mcap")).fontSize) <= 10.5; }) && !(await p.$(".cap")));
    check(tag + " 自分のカードの比率は 1.586 のまま・中身がはみ出さない", await p.evaluate(() => { const m = document.querySelector(".me"), r = m.getBoundingClientRect(); return Math.abs(r.width / r.height - 1.586) < .02 && m.scrollHeight <= m.clientHeight + 1 && [...m.querySelectorAll(".menu-w, .comm, .me-top, .mcap")].every(x => x.getBoundingClientRect().bottom <= r.bottom + 1); }));
    check(tag + " 知らせの赤い印は小さい", await p.evaluate(() => { const b = document.querySelector(".comm b"); return !b || b.getBoundingClientRect().width <= 6; }));
    check(tag + " 地図の項目はない", !(await p.$('[data-f="place"]')));
    // その場で売る（Kenji が売り、Farmer_S が買う）→ 貝が降る
    await p.click("[data-make]"); await p.click('.mk-g [data-mk="sale"]'); await p.click('[data-sample="media/bread.jpg"]');
    await p.fill("#m-title", "焼きたてのパン"); await p.fill("#m-price", "120"); await p.click("[data-create]"); await p.waitForTimeout(300);
    const kb = await bal();
    await p.click(`[data-buyas="${K("b")}"]`); await p.click("[data-pay]"); await p.waitForTimeout(500);
    check(tag + " 払い終わり・貝が現れる・売った人に 120 jeni", (await p.textContent("#sheet")).includes("払い終わりました") && !!(await p.$(".done .coin")) && await bal() === kb + 120);
    if (SHOT) await p.screenshot({path: `${SHOT}/paid-${w}.png`});
    await p.click('#sheet [data-detail]'); await p.waitForTimeout(300);
    const sale = await p.evaluate(() => Object.values(__jt.S.cards).find(c => c.title === "焼きたてのパン").id);
    await rec(sale);
    await p.click(`#pg-${sale} [data-refund="${K("b")}"]`); await p.waitForTimeout(200);
    check(tag + " 返すと 120 jeni が戻る・合計は変わらない", await bal() === kb && await total());
    await p.click("#sheet [data-close]");
    // プロフィールを編集（名前・ひとこと・見せ方）
    await p.click("[data-me]"); await p.click("[data-editme]"); await p.fill("#p-name", "けんじ"); await p.fill("#p-line", "畑と音のあいだ"); await p.check(`[name="p-vis"][value="hide"]`); await p.click("[data-saveme]"); await p.waitForTimeout(200);
    await p.click("#sheet [data-close]");
    // QR を読む：ブラウザに QR を読む機能がない端末（iPhone など）でも、同梱の部品でカメラから読める（カメラは試験用の絵にさしかえ）
    { const until = async (pg, fn, ms, arg) => { const t = Date.now(); while (Date.now() - t < ms) { if (await pg.evaluate(fn, arg)) return true; await pg.waitForTimeout(200); } return false; };
      const cid = await p.evaluate(() => Object.values(__jt.S.cards).find(c => c.kind === "picture" && !c.circle).id);
      await p.evaluate(async url => {
        delete window.BarcodeDetector;
        const img = new Image(); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(qrSvg(url).replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ')); await img.decode();
        const c = document.createElement("canvas"); c.width = c.height = 480; const x = c.getContext("2d");
        const draw = () => { x.fillStyle = "#777"; x.fillRect(0, 0, 480, 480); x.drawImage(img, 60, 60, 360, 360); }; draw(); window.__qrDraw = setInterval(draw, 100);
        const st = c.captureStream(10); window.__qrTrack = st.getVideoTracks()[0];
        navigator.mediaDevices.getUserMedia = async () => st;
      }, "https://nndahedeyo.github.io/jeni/#card=" + cid);
      await p.evaluate(() => scanSheet());
      check(tag + " QRを読む：機能のない端末では、同梱の部品を読み込んで読む", await until(p, () => !!window.jsQR, 8000));
      check(tag + " QRを読む：カメラに写ったカードのQRを読んで、そのカードが開く", await until(p, id => !!document.querySelector(`#pg-${id}`) && document.getElementById("over").hidden, 10000, cid));
      check(tag + " QRを読む：読んだあとはカメラを止める", await p.evaluate(() => window.__qrTrack.readyState === "ended"));
      // 読まずに閉じても、カメラは止まる
      await p.evaluate(() => { clearInterval(window.__qrDraw); const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"); x.fillStyle = "#888"; x.fillRect(0, 0, 64, 64); window.__qrDraw = setInterval(() => x.fillRect(0, 0, 64, 64), 100); const st = c.captureStream(5); window.__qrTrack2 = st.getVideoTracks()[0]; navigator.mediaDevices.getUserMedia = async () => st; });
      await p.evaluate(() => scanSheet()); await p.waitForTimeout(600);
      check(tag + " QRを読む：写っている間は「枠の中に写して」と出る", /枠の中に写して/.test(await p.textContent("#over")));
      await p.evaluate(() => closeOver()); await p.waitForTimeout(100);
      check(tag + " QRを読む：読まずに閉じても、カメラは止まる", await p.evaluate(() => window.__qrTrack2.readyState === "ended"));
      await p.evaluate(() => { clearInterval(window.__qrDraw); __jt.closeSheet && __jt.closeSheet(); }); }
    // ほかの SNS（作者側）：@ や URL のままでも名前だけになる・変な名前は止まる・並んで本人の確かめ方が出る
    { await p.click("[data-me]"); await p.click("[data-editme]");
      await p.evaluate(() => { const d = document.querySelector('[data-sns="x"]').closest("details"); d.open = true; });
      await p.fill('[data-sns="tiktok"]', "けんじ畑"); await p.click("[data-saveme]"); await p.waitForTimeout(150);
      check(tag + " ほかの SNS：英数字でない名前は保存されず知らせが出る", /英数字/.test(await p.textContent("#toast")) && !(await p.evaluate(() => (__jt.S.users[__jt.me].links || []).length)));
      await p.fill('[data-sns="tiktok"]', ""); await p.fill('[data-sns="instagram"]', "https://www.instagram.com/kenji_hata/?hl=ja"); await p.fill('[data-sns="x"]', "@kenji.x");
      await p.click("[data-saveme]"); await p.waitForTimeout(200);
      const L = await p.evaluate(() => __jt.S.users[__jt.me].links);
      check(tag + " ほかの SNS：URL や @ は名前だけにして記録", JSON.stringify(L) === JSON.stringify([{s: "x", h: "kenji.x"}, {s: "instagram", h: "kenji_hata"}]));
      check(tag + " ほかの SNS：自分のプロフィールに並び、開く先が正しい", !!(await p.$('#sheet .snsl a[href="https://www.instagram.com/kenji_hata"][target="_blank"]')) && !!(await p.$('#sheet .snsl a[href="https://x.com/kenji.x"]')));
      const code = await p.evaluate(() => "jeni:" + __jt.me.slice(0, 10));
      check(tag + " ほかの SNS：作者には自己紹介欄に書く印が見える", (await p.textContent("#sheet .snsl + p")).includes(code) && (await p.textContent("#sheet")).includes("と書いておくと"));
      await p.click("#sheet [data-close]"); }
    { await p.click("[data-me]"); await p.click("[data-editme]"); await p.setInputFiles("#p-pic", path.join(root, "media", "radish.jpg")); await p.waitForSelector("#crop-img", {timeout: 3000}).catch(() => {});
      const t0 = await p.$eval("#crop-img", e => e.style.transform).catch(() => ""); const bx = await p.$eval("#crop", e => { const r = e.getBoundingClientRect(); return {x: r.x + r.width / 2, y: r.y + r.height / 2}; });
      await p.$eval("#crop-z", e => { e.value = "2"; e.dispatchEvent(new Event("input", {bubbles: true})); }); await p.mouse.move(bx.x, bx.y); await p.mouse.down(); await p.mouse.move(bx.x + 40, bx.y + 30, {steps: 4}); await p.mouse.up();
      const t1 = await p.$eval("#crop-img", e => e.style.transform);
      check(tag + " アイコンの位置：指で動かす・大きさを変えると、写る所が変わる", !!t0 && t1 !== t0);
      await p.click("[data-cropok]"); await p.waitForTimeout(200);
      check(tag + " アイコンの位置を決めると、アイコンが変わる", /data:image\/jpeg/.test(await p.innerHTML("#sheet")) && (await p.$eval("#over", e => e.hidden)));
      await p.click("#sheet [data-close]").catch(() => {}); }
    check(tag + " プロフィールの名前とひとことが変わる", (await p.textContent("#home .me")).includes("けんじ") && (await p.textContent("#home .me")).includes("畑と音のあいだ"));
    const bread = await id("天然酵母カンパーニュ");
    await p.click(`#home [data-detail="${bread}"].line`); await p.waitForTimeout(300);
    await lp(`#pg-${bread} [data-lp="hold"]`); await p.waitForTimeout(300);
    check(tag + " 見せ方の決まり（かくす）で持つ", await p.evaluate(id => __jt.S.cards[id].copies.filter(x => x.owner === __jt.me).pop().vis === "hide", bread));
    await p.click("#sheet [data-close]");
    // 仲間の輪
    await p.click('[data-f="circle"]');
    check(tag + " 輪の人には輪のカードが見える", (await p.textContent("#home .list")).includes("来週の種まき"));
    await p.selectOption("#who", K("d")); await p.click('[data-f="circle"]');
    check(tag + " 輪の外の人には見えない", !(await p.textContent("#home .list")).includes("来週の種まき"));
    // 参加：ゆず を Haru に認めてもらう → 貝が降る
    await p.selectOption("#who", K("e")); await p.click("[data-me]"); await p.waitForTimeout(300);
    check(tag + " わたしの画面のいちばん下に「jeni への声」「約束ごと」（まだ認められていない人にも）", !!(await p.$('#sheet .tmsm [data-terms="use"]')) && !!(await p.$('#sheet .tmsm [data-voice]')));
    await p.click('#sheet .tmsm [data-voice]'); await p.waitForTimeout(200);
    check(tag + " jeni への声：まだ認められていない人は読めるが、書く欄はない", /会話：jeni への声/.test(await p.textContent("#over h2")) && !(await p.$("#over #t-text")));
    await p.click("#over [data-overclose]"); await p.waitForTimeout(100);
    await p.click(`[data-vouchby="${K("c")}"]`); await p.waitForTimeout(400);
    check(tag + " 認められると 1,000 jeni・貝が現れる", (await p.textContent("#sheet")).includes("1,000 jeni が届きました") && !!(await p.$(".done .coin")));
    if (SHOT) await p.screenshot({path: `${SHOT}/joined-${w}.png`});
    check(tag + " 合計は 参加人数×1000 のまま", await total());
    await p.click("#sheet [data-close]");
    // 会話：書くと会話に出る
    await p.selectOption("#who", K("a"));
    const paddy2 = await id("田んぼと畑の朝");
    await p.evaluate(id => __jt.detail(id), paddy2); await p.click(`#pg-${paddy2} [data-talk]`); await p.waitForTimeout(200);
    check(tag + " 会話が読める（持っている・作った人の印）", (await p.textContent("#over")).includes("冬至のころ") && (await p.textContent("#over")).includes("作った人"));
    await p.fill("#t-text", "来年の春に行きます"); await p.click("[data-say]"); await p.waitForTimeout(200);
    check(tag + " 会話を書ける", (await p.textContent("#over")).includes("来年の春に行きます"));
    if (SHOT) await p.screenshot({path: `${SHOT}/talk-${w}.png`});
    await p.click("[data-overclose]");
    // 人のカード：お互いに友達なら話せる・通話（見本）
    // ほかの SNS（見る側）：相手が並べた SNS と、本人かどうかの確かめ方が出る
    const pdBy = await p.evaluate(id => { const by = __jt.S.cards[id].by, u = __jt.S.users[by]; __jt.emit(by, {t: "profile", name: u.name, line: u.line, links: [{s: "youtube", h: "paddy_ch"}, {s: "x", h: "<b>x"}]}); return by; }, paddy2);
    await p.click(`#pg-${paddy2} [data-person]`); await p.waitForTimeout(200);
    check(tag + " ほかの SNS：相手のカードに並ぶ（決まりに合わない名前は入らない）", !!(await p.$('#sheet .snsl a[href="https://www.youtube.com/@paddy_ch"]')) && (await p.$$("#sheet .snsl a")).length === 1);
    check(tag + " ほかの SNS：見る側には「開いた先にこの印があれば本人」と出る", (await p.textContent("#sheet")).includes("jeni:" + pdBy.slice(0, 10)) && (await p.textContent("#sheet")).includes("この人本人です"));
    check(tag + " お互いに友達なら、相手のカードの中（右下）に連絡は吹き出しひとつ", !!(await p.$("#sheet .jc2 .pcomm [data-chat]")) && !(await p.$("#sheet .jc2 .pcomm [data-call]")) && !(await p.$("#sheet .jc2 .pcomm [data-vcall]")));
    check(tag + " プロフィールカードのアイコンは、決めた位置のまま枠いっぱいに（ずれない）", await p.evaluate(() => { const v = document.querySelector("#sheet .jc2 .pav"), cs = v && getComputedStyle(v); return !!cs && /url\(/.test(cs.backgroundImage) && cs.backgroundSize === "cover" && cs.backgroundPosition === "50% 50%" && cs.backgroundRepeat === "no-repeat"; }));
    await p.click("[data-chat]"); await p.fill("#c-text", "土曜はよろしく"); await p.click("[data-send]"); await p.waitForTimeout(150);
    check(tag + " 2人の会話を送れる", (await p.textContent("#over")).includes("土曜はよろしく"));
    check(tag + " 会話：日付の区切り（今日）と時刻が出る", await p.evaluate(() => { const d = [...document.querySelectorAll("#c-talk .cday")].pop(), b = [...document.querySelectorAll("#c-talk .bub.mymsg time")].pop(); return !!d && d.textContent === "今日" && !!b && /^\d{1,2}:\d\d$/.test(b.textContent); }));
    await p.click("[data-cplus]"); await p.setInputFiles("#c-pic", path.join(root, "media", "paddy.jpg")); await p.waitForFunction(() => !!document.querySelector("#c-talk .cpics img[src]"), null, {timeout: 10000}).catch(() => {});
    check(tag + " 会話：写真を送れる", !!(await p.$("#c-talk .bub.mymsg .cpics img[src]")));
    await p.click("#c-talk .cpics img"); await p.waitForTimeout(100);
    check(tag + " 会話：写真を押すと大きく", !!(await p.$(".lbx img"))); await p.click(".lbx");
    await p.click("[data-cplus]"); await p.setInputFiles("#c-file", {name: "見積もり.txt", mimeType: "text/plain", buffer: Buffer.from("大根 10本")}); await p.waitForTimeout(400);
    check(tag + " 会話：ファイルを送れる（名前と大きさ）", /見積もり\.txt/.test(await p.textContent("#c-talk")) && !!(await p.$("#c-talk [data-cfile]")));
    await p.click("[data-cplus]"); await p.click("[data-ccard]"); await p.waitForTimeout(100);
    { const cc = await p.$("[data-csendcard]"); if (cc) { const t = await cc.textContent(); await cc.click(); await p.waitForTimeout(200); check(tag + " 会話：カードを送れる（押すと開ける）", !!(await p.$("#c-talk .ccard[data-detail]")) && (await p.textContent("#c-talk .ccard")).includes(t.trim().slice(0, 6))); } else check(tag + " 会話：カードを送れる（押すと開ける）", false); }
    await p.fill("#c-text", "土曜はよろしく"); await p.click("[data-send]"); await p.waitForTimeout(150);
    if (SHOT) await p.screenshot({path: `${SHOT}/chat-${w}.png`});
    check(tag + " 会話の右上に、電話とビデオ通話（ふつうのメッセンジャーのように）", !!(await p.$("#over .chead [data-call]")) && !!(await p.$("#over .chead [data-vcall]")));
    await p.click("#over .chead [data-call]"); await p.waitForTimeout(200);
    check(tag + " 通話の画面（見本）", (await p.textContent("#over")).includes("終える"));
    await p.click("[data-hang]"); await p.waitForTimeout(150);
    check(tag + " 通話を終えると会話に戻り、電話の記録が会話の中に並ぶ", !(await p.evaluate(() => document.getElementById("over").hidden)) && !!(await p.$("#over .chead")) && /電話をかけました/.test(await p.textContent("#c-talk .ccall:last-of-type")));
    await p.click("[data-overclose]");
    // 会話を書いた人の名前から、その人のカードへ
    await p.click("#sheet [data-close]");
    await p.evaluate(id => __jt.detail(id), paddy2); await p.click(`#pg-${paddy2} [data-talk]`); await p.waitForTimeout(200);
    await p.click("#over .cm [data-person]"); await p.waitForTimeout(200);
    check(tag + " 会話の名前から、その人のカード", await p.evaluate(() => document.getElementById("over").hidden && /プロフィール/.test(document.getElementById("sheet").textContent)));
    await p.click("#sheet [data-close]");
    // 自分のプロフィールカードから「話す」：お互いに友達の人の一覧 → 会話・通話
    check(tag + " 右側に上から 残高・話す（吹き出し）と鈴・金の＋（作る）・螺旋（わたしのカード）、文字は付けない", await p.evaluate(() => { const g = s => document.querySelector(s).getBoundingClientRect(), b = g(".bal"), c = g(".comm"), mk = g(".me-r .make"), pm = g(".me-r .pmark"), me = g(".me"), ks = [...document.querySelectorAll(".comm [data-fx]")].map(x => x.dataset.fx); return ks.join() === "chats,news" && c.top >= b.bottom - 2 && mk.top >= c.bottom - 2 && pm.top >= mk.bottom - 2 && pm.bottom <= me.bottom && [b, c, mk, pm].every(r => r.right > me.right - 40) && !document.querySelector(".me-r .make").textContent.trim() && !document.querySelector('[data-fx="chats"]').textContent.trim() && !!document.querySelector('[data-fx="chats"] use[href="#i-pair"]'); }));
    check(tag + " 不在着信と新しい会話は、吹き出しの小さな赤い印（数ではなく）", !(await p.$('[data-fx="phones"]')) && !/\d/.test(await p.textContent(".comm")));
    // 贈る：会話の＋から（人から人へ直接渡すものは、会話にまとめる）→ jeni を長押しで。会話の中と相手のお知らせに残る
    { const me0 = await p.evaluate(() => __jt.me);
      await p.click('[data-fx="chats"]'); await p.waitForTimeout(150);
      const to = await p.$eval("#sheet .crow[data-chat]", b => b.dataset.chat); await p.click(`#sheet .crow[data-chat="${to}"]`); await p.waitForTimeout(150);
      await p.click("[data-cplus]"); await p.click("[data-cgift]"); await p.waitForTimeout(150);
      check(tag + " 贈る画面：取り消せないと書いてあり、長押しで決める", /取り消せません/.test(await p.textContent("#over")) && !!(await p.$('#over [data-lp="gsend"]')));
      await p.fill("#g-amt", "25"); const b0 = await bal(); await lp('#over [data-lp="gsend"]');
      check(tag + " jeni を長押しで贈れる", /25 jeni を贈りました/.test(await p.textContent("#over")) && await bal() === b0 - 25);
      await p.click('#over [data-chat]'); await p.waitForTimeout(150);
      check(tag + " 贈ったあと会話にもどり、会話の中に「25 jeni を贈りました」", /25 jeni を贈りました/.test(await p.textContent("#c-talk")));
      await p.click("#over [data-overclose]"); await p.click("#sheet [data-close]");
      await p.selectOption("#who", to); await p.waitForTimeout(150);
      check(tag + " 受け取った人の鈴に印、お知らせに「から 25 jeni が届きました」", !!(await p.$('[data-fx="news"] b')) && await (async () => { await p.click('[data-fx="news"]'); await p.waitForTimeout(150); const r = /から 25 jeni が届きました/.test(await p.textContent("#sheet")); await p.click("#sheet [data-close]"); return r; })());
      await p.selectOption("#who", me0); await p.waitForTimeout(150);
      // ビデオ通話（見本）：会話の右上から
      await p.click('[data-fx="chats"]'); await p.waitForTimeout(150); await p.click("#sheet .crow[data-chat]"); await p.waitForTimeout(150);
      const vc = await p.$("#over .chead [data-vcall]");
      if (vc) { await vc.click(); await p.waitForTimeout(150); check(tag + " ビデオ通話：相手の映像と自分の小さな映像・カメラを切る・終える", !!(await p.$("#over #rtc-v")) && !!(await p.$("#over #rtc-me")) && !!(await p.$("#over [data-camoff]")) && !!(await p.$("#over [data-hang]"))); await p.click("#over [data-hang]"); await p.waitForTimeout(150); }
      else check(tag + " ビデオ通話のボタン（かけられる人がいれば）", true);
      await p.click("#over [data-overclose]").catch(() => {});
      await p.click("#sheet [data-close]").catch(() => {}); }
    await p.click('[data-fx="chats"]'); await p.waitForTimeout(200);
    check(tag + " 吹き出しから、話せる人の一覧（最後のひとこと・電話つき）", /Farmer_S/.test(await p.textContent("#sheet")) && /土曜はよろしく|電話をかけました/.test(await p.textContent("#sheet")) && !/Bakery_Haru/.test(await p.textContent("#sheet")));
    const cpk = await p.$eval("#sheet .crow[data-chat]", b => b.dataset.chat);
    await p.click("#sheet .crow[data-chat]"); await p.waitForTimeout(150);
    check(tag + " 一覧から会話を開ける（新しい順のいちばん上）", /土曜はよろしく/.test(await p.textContent("#over")));
    await p.click("[data-overclose]"); await p.waitForTimeout(100);
    check(tag + " 会話を開くと、その人の行の印が消える", await p.evaluate(pk => !document.querySelector(`#sheet .crow[data-chat="${pk}"]`).parentElement.querySelector(".nb"), cpk));
    await p.click("#sheet [data-close]");
    await p.click('[data-f="people"]'); await p.waitForTimeout(150);
    { const n = (await p.$$("#home .list .row[data-pn]")).length; check(tag + " 並びの「人」：参加している人のプロフィールカードが並び、探す欄がある", n >= 2 && !!(await p.$("#pq")) && /人・\d+人/.test(await p.textContent(".mcap")));
      await p.fill("#pq", "farmer"); await p.waitForTimeout(100);
      const vis = await p.$$eval("#home .list .row[data-pn]", rs => rs.filter(r => !r.hidden).map(r => r.textContent));
      check(tag + " 人を名前で探せる（大文字小文字は問わない）", vis.length >= 1 && vis.length < n && vis.every(t => /Farmer/i.test(t)));
      await p.fill("#pq", "だれもいない名前"); await p.waitForTimeout(100);
      check(tag + " 見つからないときは一言", !(await p.$eval("#pq-none", e => e.hidden)));
      await p.fill("#pq", "farmer"); await p.click("#home .list .row:not([hidden]) [data-person]"); await p.waitForTimeout(200);
      check(tag + " 押すとその人のプロフィールカード", !(await p.$eval("#sheet", e => e.hidden)) && /Farmer/.test(await p.textContent("#sheet")));
      await p.click("#sheet [data-close]"); await p.fill("#pq", ""); await p.evaluate(() => { document.getElementById("pq").dispatchEvent(new Event("input", {bubbles: true})); }); await p.click('[data-f="all"]'); }
    { await p.waitForTimeout(150); const n = (await p.$$("#home .list .row[data-pn]")).length;
      await p.fill("#pq", "大根"); await p.waitForTimeout(100);
      const vis = await p.$$eval("#home .list .row[data-pn]", rs => rs.filter(r => !r.hidden).map(r => r.dataset.pn));
      check(tag + " カードも探せる（題・作った人・場所）", n > 3 && vis.length >= 1 && vis.length < n && vis.every(t => /大根/.test(t)));
      await p.fill("#pq", ""); await p.waitForTimeout(100); check(tag + " 探す言葉を消すと全部に戻る", (await p.$$eval("#home .list .row[data-pn]", rs => rs.filter(r => !r.hidden).length)) === n); }
    await p.selectOption("#lite", "1"); await p.waitForTimeout(150);
    check(tag + " 見せ方を比べる：はじめは少なく（しぼり・並び・お知らせが隠れ、作る・話すは残る）", await p.evaluate(() => { const vis = sel => { const e = document.querySelector(sel); return !!e && getComputedStyle(e).display !== "none"; }; return !vis(".mods") && vis("[data-make]") && !vis('[data-fx="news"]') && vis('[data-fx="chats"]') && vis('[data-f="people"]') && !vis('[data-f="music"]'); }));
    await p.selectOption("#lite", ""); await p.waitForTimeout(150);
    check(tag + " すべての機能に戻せる", await p.evaluate(() => getComputedStyle(document.querySelector("[data-make]")).display !== "none"));
    await p.evaluate(() => { __jt.CALLS.push({from: __jt.P.farmer.pk, to: __jt.me, at: __jt.clock + 1, missed: true}); __jt.home(); }); await p.waitForTimeout(150);
    check(tag + " 新しい不在着信は、吹き出しの小さな赤い印", !!(await p.$('[data-fx="chats"] b')));
    await p.click('[data-fx="chats"]'); await p.waitForTimeout(150);
    check(tag + " 不在着信は、会話の一覧にその人の行で出る（赤）", /不在着信/.test(await p.textContent("#sheet .crow .warnc")));
    { const pk = await p.$eval("#sheet .crow .warnc", e => e.closest(".crow").dataset.chat); await p.click(`#sheet .crow[data-chat="${pk}"]`); await p.waitForTimeout(150);
      check(tag + " 会話を開くと、不在着信が会話の中に並ぶ", /不在着信/.test(await p.textContent("#c-talk"))); await p.click("[data-overclose]"); await p.waitForTimeout(100); }
    await p.click("#sheet [data-close]");
    check(tag + " 不在着信を見たあとは吹き出しの印が消える", !(await p.$('[data-fx="chats"] b')));
    // 友達でない人とは話せない（SoundArchitect は Kenji を友達にしていない）
    await p.evaluate(() => __jt.person(__jt.P.sound.pk)); await p.waitForTimeout(150);
    check(tag + " お互いに友達でなければ「話す」は出ない", !(await p.$("[data-chat]")));
    await p.click("#sheet [data-close]");
    // 現物の引き換え：持っている人が QR を出し、お店が読む
    const bread2 = await id("天然酵母カンパーニュ");
    await p.evaluate(id => __jt.detail(id), bread2); await p.click(`#pg-${bread2} [data-redeem]`); await p.waitForTimeout(200);
    check(tag + " 引き換えの一度きりの QR", !!(await p.$("#over .qrwrap svg")));
    if (SHOT) await p.screenshot({path: `${SHOT}/redeem-${w}.png`});
    await p.click("[data-overclose]"); await rec(bread2);
    check(tag + " 持っている人の名前から、その人のカードへ", !!(await p.$(`#pg-${bread2} .more .who-row [data-person]`)));
    await p.click(`#pg-${bread2} [data-redeem]`); await p.waitForTimeout(200);
    const usedBefore = await p.evaluate(id => __jt.S.cards[id].copies.filter(x => x.used).length, bread2);
    await p.click("[data-shopread]"); await p.waitForTimeout(200);
    check(tag + " お店が読むと「使った」になる", await p.evaluate(id => __jt.S.cards[id].copies.filter(x => x.used).length, bread2) === usedBefore + 1);
    // プロジェクト：自分のカードをつなぐ
    await p.selectOption("#who", K("c"));
    const pj = await id("みんなの種の地図");
    await p.evaluate(id => __jt.detail(id), pj); await p.click(`#pg-${pj} [data-attachask]`); await p.click("[data-attach]"); await p.waitForTimeout(200);
    check(tag + " プロジェクトに自分のカードをつなげる", await p.evaluate(id => __jt.S.cards[id].items.length, pj) === 4);
    if (SHOT) await p.screenshot({path: `${SHOT}/project-${w}.png`});
    await p.click("#sheet [data-close]");
    // 危ないカード：実績のある、おたがいに無関係な2人で隠れる（a は c を招待した人なので、a と c だけでは隠れない）
    const soil2 = await id("土を耕すということ");
    await p.selectOption("#who", K("a")); await p.evaluate(id => __jt.detail(id), soil2); await rec(soil2); await p.click(`#pg-${soil2} [data-flagcard]`); await p.waitForTimeout(150); await p.click("#sheet [data-close]");
    await p.selectOption("#who", K("c")); await p.evaluate(id => __jt.detail(id), soil2); await rec(soil2); await p.click(`#pg-${soil2} [data-flagcard]`); await p.waitForTimeout(150); await p.click("#sheet [data-close]");
    check(tag + " 身内（招待した人とされた人）2人の知らせでは隠れない", !(await p.evaluate(id => __jt.S.cards[id].hidden, soil2)));
    for (const who of ["d"]) { await p.selectOption("#who", K(who)); await p.evaluate(id => __jt.detail(id), soil2); await rec(soil2); await p.click(`#pg-${soil2} [data-flagcard]`); await p.waitForTimeout(150); await p.click("#sheet [data-close]"); }
    check(tag + " 実績のある2人の知らせでカードが隠れる", await p.evaluate(id => __jt.S.cards[id].hidden, soil2) && !(await p.textContent("#home .list")).includes("土を耕す"));
    await p.selectOption("#who", K("a"));
    await p.evaluate(id => __jt.detail(id), soil2); await p.waitForTimeout(150);
    check(tag + " 隠れたカードには投げ銭のボタンを出さない", !(await p.$(`#pg-${soil2} [data-tipstep]`)));
    await p.click("#sheet [data-close]");
    // 作る：まず何をカードにするか選び、要る欄だけ出る
    await p.selectOption("#who", K("a")); await p.click('[data-f="all"]');
    await p.click("[data-make]"); await p.waitForTimeout(150);
    check(tag + " 作る：問いや説明のステップなしで、すぐ入力の欄（はじめは並びの最初＝もの・体験の現物）", !(await p.$(".gdesc")) && !/何を作る/.test(await p.textContent("#sheet")) && !!(await p.$("#m-title")) && await p.$eval('.mk-g [aria-pressed="true"]', e => /もの・体験/.test(e.textContent)) && await p.$eval('.mk-k [aria-pressed="true"]', e => /現物/.test(e.textContent)));
    const mk = async (grp, kind) => { await p.click(`.mk-g button:nth-child(${["thing", "data", "series", "bundle", "sale"].indexOf(grp) + 1})`); await p.waitForTimeout(100); if (kind) { await p.click(`.mk-k [data-mk="${kind}"]`); await p.waitForTimeout(120); } };
    if (SHOT) await p.screenshot({path: `${SHOT}/make1-${w}.png`});
    await mk("data", "picture");
    check(tag + " まとまりを選ぶと、中の種類と、選んだ種類の欄がすぐ下に", (await p.$$(".mk-k [data-mk]")).length === 5 && await p.$eval('.mk-k [aria-pressed="true"]', e => e.textContent.includes("写真")) && !!(await p.$("#m-title")));
    check(tag + " 写真のカード：写真を選ぶ欄と、またはリンクの欄", !!(await p.$("#m-pics")) && !!(await p.$("#m-ln")));
    await mk("data", "text");
    check(tag + " 文章のカード：画像は選べる（なくてもよい）、数・URL の欄は出ない", !!(await p.$("#m-body")) && !!(await p.$("#m-photo")) && !(await p.$("#m-supply")) && !(await p.$("#m-url")) && !(await p.$eval("[data-create]", e => e.disabled)));
    await mk("thing", "event");
    check(tag + " もの・体験：数の欄（イベントは定員）と地図", !!(await p.$("#m-supply")) && !!(await p.$("[data-mappick]")));
    await (await p.$("[data-mappick]")).scrollIntoViewIfNeeded(); const box = await (await p.$("[data-mappick]")).boundingBox(); await p.mouse.click(box.x + box.width * .7, box.y + box.height * .45); await p.waitForTimeout(150);
    check(tag + " 地図を押すと点が置ける", !!(await p.$("[data-mappick] .mpin")));
    check(tag + " 作る画面に QR の選びはない（QR はいつもカードを開くだけ）", !(await p.$("#m-qr")));
    check(tag + " イベント：日時・場所・定員の欄", !!(await p.$("#m-when")) && !!(await p.$("#m-place")) && /定員/.test(await p.textContent("#sheet")));
    await p.fill("#m-title", "パンづくり教室"); await p.fill("#m-when", "1月10日 10:00"); await p.fill("#m-place", "東京"); await p.fill("#m-supply", "2"); await p.fill("#m-price", "30"); await p.click("[data-create]"); await p.waitForTimeout(200);
    const evt = await id("パンづくり教室");
    check(tag + " イベントを出せる：日時・場所・定員・地図がカードに", /1月10日 10:00/.test(await p.textContent(`#pg-${evt}`)) && /残り 2 \/ 2/.test(await p.textContent(`#pg-${evt}`)) && !!(await p.$(`#pg-${evt} svg.map .mpin`)));
    check(tag + " 裏のQRは「読むと、このカードが開きます」", /読むと、このカードが開きます/.test(await p.textContent(`#pg-${evt} .back`)));
    await p.click("#sheet [data-close]"); await p.click("[data-make]");
    await mk("data", "app");
    await p.fill("#m-title", "苗の記録帳"); await p.fill("#m-url", "http://だめ"); await p.click("[data-create]"); await p.waitForTimeout(150);
    check(tag + " アプリのURLは https:// でないと出せない", !(await p.evaluate(() => Object.values(__jt.S.cards).some(c => c.title === "苗の記録帳"))));
    await p.fill("#m-url", "https://example.com/nae"); await p.fill("#m-price", "20"); await p.click("[data-create]"); await p.waitForTimeout(200);
    check(tag + " アプリのカードを出せる", await p.evaluate(() => Object.values(__jt.S.cards).some(c => c.title === "苗の記録帳" && c.kind === "app")));
    if (SHOT) await p.screenshot({path: `${SHOT}/make2-${w}.png`});
    await p.click("#sheet [data-close]");
    // 音楽のカード：音を選ばないと出せない。選ぶと長さが入る
    await p.click("[data-make]"); await mk("data", "music");
    check(tag + " 音楽のカード：音を選ぶまで出せない", await p.$eval("[data-create]", e => e.disabled) && !!(await p.$("#m-media")));
    await p.fill("#m-title", "畑の朝の音"); await p.click('[data-msample]'); await p.waitForTimeout(600); await p.click('[data-sample="media/paddy.jpg"]'); await p.waitForTimeout(150);
    check(tag + " 音を選ぶと題を残したまま長さが入る", await p.$eval("#m-title", e => e.value) === "畑の朝の音" && /0:\d\d/.test(await p.textContent(".ph-pick.mp")));
    await p.click("[data-create]"); await p.waitForTimeout(200);
    const mus = await id("畑の朝の音");
    check(tag + " 音楽のカードを出せて、画像つきで、カードの中で再生できる", !!(await p.$(`#pg-${mus} [data-cplay]`)) && !!(await p.$(`#pg-${mus} img.bgimg`)));
    await p.click("#sheet [data-close]");
    // 写真のアルバムを作る（見本の画像を2枚）
    await p.click("[data-make]"); await mk("data", "picture");
    check(tag + " 写真：20枚まで選べる欄（写真かリンクがないと出せない）", !!(await p.$("#m-pics[multiple]")));
    await p.click('[data-sample="media/paddy.jpg"]'); await p.waitForTimeout(100); await p.click('[data-sample="media/field.jpg"]'); await p.waitForTimeout(100);
    check(tag + " 2枚選ぶと並び、1枚目が表", (await p.$$(".alb .ali:not(.add)")).length === 2 && /表/.test(await p.textContent(".alb .ali")));
    await p.fill("#m-title", "畑のアルバム"); await p.click("[data-create]"); await p.waitForTimeout(200);
    { const al = await id("畑のアルバム"); check(tag + " アルバムのカードを出せる（写真・2枚）", /写真・2枚/.test(await p.textContent(`#pg-${al} .face`))); }
    { const al = await id("畑のアルバム"); await p.click(`#pg-${al} [data-edit]`); await p.waitForTimeout(150);
      check(tag + " 直す：アルバムの写真が並び、足す欄がある", (await p.$$("#over .alb .ali:not(.add)")).length === 2 && !!(await p.$("#e-pics[multiple]")));
      await p.setInputFiles("#e-pics", [path.join(root, "media", "paddy.jpg"), path.join(root, "media", "field.jpg")]);
      await p.waitForFunction(() => document.querySelectorAll("#over .alb .ali:not(.add)").length === 4, null, {timeout: 15000}).catch(() => {});
      await p.click('#over [data-epicdel="1"]'); await p.waitForTimeout(100);
      check(tag + " 直す：写真を足したり外したりできる（書きかけの題はそのまま）", (await p.$$("#over .alb .ali:not(.add)")).length === 3 && await p.$eval("#e-title", e => e.value) === "畑のアルバム");
      await p.click("#over [data-esave]"); await p.waitForTimeout(400);
      check(tag + " 直すと、アルバムの写真が増える（写真・3枚）", /写真・3枚/.test(await p.textContent(`#pg-${al} .face`)) && await p.evaluate(id => __jt.MEDIA[id].pics.length === 3 && !!__jt.MEDIA[id].img, al)); }
    await p.click("#sheet [data-close]");
    check(tag + " 写真・音・動画のカードでは、見せる相手を選ぶ前に決める（輪なら鍵で封をして置くと出る）", await (async () => { await p.click("[data-make]"); await mk("data", "video");
      const sel = await p.$("#m-circle"); if (!sel) { await p.click("#sheet [data-close]"); return true; }
      const before = await p.evaluate(() => !!(document.getElementById("m-circle").compareDocumentPosition(document.getElementById("m-media")) & 4));
      const v = await p.$eval("#m-circle option:nth-child(2)", o => o.value); await p.selectOption("#m-circle", v); await p.evaluate(() => document.getElementById("m-circle").dispatchEvent(new Event("change", {bubbles: true}))); await p.waitForTimeout(100);
      const note = /鍵で封をしてから置きます/.test(await p.textContent("#sheet")); await p.click("#sheet [data-close]"); return before && note; })());
    // 動画のファイルを選ぶと、その場で軽くして（進み具合）、出せる
    if (VID) {
      await p.click("[data-make]"); await mk("data", "video"); await p.fill("#m-title", "試しの動画");
      await p.setInputFiles("#m-media", VID); await p.waitForTimeout(300);
      check(tag + " 動画を選ぶと進み具合が出る", /動画を軽くして置いています|準備しています|選びました/.test(await p.textContent("#sheet")));
      await p.waitForFunction(() => /動画を選びました/.test(document.getElementById("sheet").textContent) || /warnc/.test((document.getElementById("m-job") || {}).className || ""), null, {timeout: 120000}).catch(() => {});
      check(tag + " 軽くし終わると長さが出て、題はそのまま", /動画を選びました（0:12/.test(await p.textContent("#sheet")) && await p.$eval("#m-title", e => e.value) === "試しの動画");
      await p.click("[data-create]"); await p.waitForTimeout(300);
      const tv = await id("試しの動画");
      check(tag + " 変えた動画のカード：表紙が動画から作られ、長さつき", await p.evaluate(id => { const m = __jt.MEDIA[id]; return !!m && m.parts && m.parts.length >= 1 && /^data:image/.test(m.img) && m.len === "0:12"; }, tv));
      await p.click(`#pg-${tv} [data-cplay]`); await p.waitForTimeout(1200);
      check(tag + " その動画がカードの中で流れる", await p.evaluate(id => [...document.querySelectorAll(`#pg-${id} video.inplay`)].some(v => !v.paused && v.currentTime > 0), tv));
      await p.click(`#pg-${tv} [data-cplay]`);
      check(tag + " 変えた動画に音が入っている", await p.evaluate(async id => { const m = __jt.MEDIA[id]; const b = await (await fetch(m.parts[0].u)).blob(); const M = await JeniMedia.lib(); const inp = new M.Input({source: new M.BlobSource(b), formats: M.ALL_FORMATS}); return !!(await inp.getPrimaryAudioTrack()); }, tv));
      await p.click(`#pg-${tv} [data-edit]`); await p.waitForTimeout(150);
      check(tag + " 直す：動画を入れ替えられる", !!(await p.$("#e-media")));
      await p.click("#over [data-overclose]"); await p.click("#sheet [data-close]");
    }
    // アプリのカード：持っている人は「アプリを開く」
    const app = await id("在来種の地図（アプリ）");
    await p.evaluate(id => __jt.detail(id), app); await p.waitForTimeout(200);
    check(tag + " 持っているアプリのカードに「アプリを開く」", !!(await p.$(`#pg-${app} [data-openapp]`)));
    if (SHOT) await p.screenshot({path: `${SHOT}/app-${w}.png`});
    check(tag + " 会話のしるしはカードの中", !!(await p.$(`#pg-${app} .jc2 [data-talk]`)));
    await p.click("#sheet [data-close]");
    await p.click('[data-f="music"]');
    check(tag + " 音楽の項目", /雨の作業小屋/.test(await p.textContent("#home .list")) && !/田んぼと畑の朝/.test(await p.textContent("#home .list")));
    check(tag + " 一覧の外に切り替えの帯を出さない", !(await p.$(".wsub")));
    // 全画面：中身が画面いっぱい（カードの枠なし）・1枚ずつ
    const fld = await id("畑の一日");
    await p.evaluate(id => __jt.detail(id), fld); await p.click("[data-imm]"); await p.waitForTimeout(250);
    check(tag + " 全画面：カードが画面いっぱい、写真は全体が見える大きさ", await p.evaluate(id => { const j = document.querySelector("#pg-" + id + " .jc2").getBoundingClientRect(), im = document.querySelector("#pg-" + id + " .bgimg"); return Math.abs(j.width - innerWidth) < 2 && Math.abs(j.height - innerHeight) < 2 && (!im || getComputedStyle(im).objectFit === "contain"); }, fld));
    await p.click(`#pg-${fld} [data-cplay]`); await p.waitForTimeout(400);
    check(tag + " 再生すると、操作が少し出て、時間（すぎた・のこり）が出る", await p.evaluate(id => { const f = document.querySelector(`#pg-${id} .face`); return f.classList.contains("pl") && f.classList.contains("ui") && /^\d:\d\d$/.test(document.getElementById("ct-" + id).textContent) && /^-\d:\d\d$/.test(document.getElementById("ctr-" + id).textContent); }, fld));
    await p.waitForTimeout(3300);
    check(tag + " 再生中は絵だけ（再生ボタン・題・全画面の切り替えは隠れる）", await p.evaluate(id => { const f = document.querySelector(`#pg-${id} .face`), op = sel => +getComputedStyle(f.querySelector(sel)).opacity; return f.classList.contains("pl") && !f.classList.contains("ui") && op(".cplay") === 0 && op(".txt") === 0 && +getComputedStyle(document.querySelector("#sheet .ftop")).opacity === 0; }, fld));
    await p.mouse.click(195, 400); await p.waitForTimeout(300);
    check(tag + " 画面を押すと操作が出る（止めるボタンに変わっている）", await p.evaluate(id => { const f = document.querySelector(`#pg-${id} .face`); return f.classList.contains("ui") && +getComputedStyle(f.querySelector(".cplay")).opacity > .9 && getComputedStyle(f.querySelector(".cplay .i-pz")).display !== "none"; }, fld));
    await p.click(`#pg-${fld} [data-cplay]`); await p.waitForTimeout(300);
    check(tag + " 止めると、カードがもとどおり見える", await p.evaluate(id => { const f = document.querySelector(`#pg-${id} .face`); return !f.classList.contains("pl") && +getComputedStyle(f.querySelector(".txt")).opacity > .9; }, fld));
    await p.click(`#pg-${fld} [data-cplay]`); await p.waitForTimeout(400);
    { const pos = () => p.$eval(`#cbar-${fld}`, e => parseFloat(e.style.width) || 0), ui = () => p.evaluate(id => document.querySelector(`#pg-${id} .face`).classList.add("ui"), fld);
      await ui(); { const b0 = await (await p.$(`#pg-${fld} .cbar[data-seek]`)).boundingBox(); await p.mouse.click(b0.x + b0.width * .05, b0.y + b0.height / 2); await p.waitForTimeout(300); }
      await ui(); const v0 = await pos(); const bx = await (await p.$(`#pg-${fld} .cskip.sk-f`)).boundingBox(); await p.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); await p.mouse.down(); await p.waitForTimeout(760);
      const r2 = await p.evaluate(id => [...document.querySelectorAll(`#pg-${id} video.inplay`)].map(v => v.playbackRate)[0], fld); await p.mouse.up(); await p.waitForTimeout(150); const v1 = await pos();
      check(tag + " すすめるを長押しすると、もどすと同じ速さで早送り（倍速にはしない）", r2 === 1 && v1 > v0 + 5);
      await ui(); const bar = await (await p.$(`#pg-${fld} .cbar[data-seek]`)).boundingBox(); await p.mouse.click(bar.x + bar.width * .8, bar.y + bar.height / 2); await p.waitForTimeout(400);
      await ui(); const w0 = await pos(); await p.click(`#pg-${fld} .cskip.sk-b`); await p.waitForTimeout(300); const w1 = await pos();
      await ui(); await p.click(`#pg-${fld} .cskip.sk-f`); await p.waitForTimeout(300); const w2 = await pos();
      check(tag + " 再生ボタンの左右：10秒もどす・すすめる", w1 < w0 - 5 && w2 > w1 + 5);
      check(tag + " 操作の丸は、うしろが透ける", await p.evaluate(id => [".cplay", ".cskip"].every(sel => { const cs = getComputedStyle(document.querySelector(`#pg-${id} ${sel}`)); return /blur/.test(cs.backdropFilter || cs.webkitBackdropFilter || ""); }), fld)); 
      await ui(); const b2 = await (await p.$(`#pg-${fld} .cbar[data-seek]`)).boundingBox(); await p.mouse.click(b2.x + b2.width * .05, b2.y + b2.height / 2); await p.waitForTimeout(300);
      if (await p.evaluate(id => [...document.querySelectorAll(`#pg-${id} video.inplay`)].some(v => !v.paused), fld)) { await ui(); await p.click(`#pg-${fld} [data-cplay]`); } await p.waitForTimeout(300); }
    await p.click("[data-imm]"); await p.click("#sheet [data-close]");
    // 招待：一度きりのリンクとQR → まだ参加していない人が開くと参加
    await p.click(".me [data-me]"); await p.waitForTimeout(150);
    await p.click("[data-invite]"); await p.waitForTimeout(150);
    check(tag + " 招待：リンクとQR（7日間・1人）", /#join=/.test(await p.textContent("#over")) && !!(await p.$("#over .qrbox svg")));
    { const l1 = await p.$eval("#over [data-copy]", b => b.dataset.copy); await p.click("[data-overclose]"); await p.waitForTimeout(150); const left0 = await p.textContent("#sheet [data-invite]");
      await p.click("[data-invite]"); await p.waitForTimeout(150);
      check(tag + " 招待：押し直しても、まだ使われていない同じリンク（あと○人は変わらない）", await p.$eval("#over [data-copy]", b => b.dataset.copy) === l1 && await (async () => { await p.click("[data-overclose]"); await p.waitForTimeout(150); const t = await p.textContent("#sheet [data-invite]"); await p.click("[data-invite]"); await p.waitForTimeout(150); return t; })() === left0); }
    await p.click("[data-joinas]"); await p.waitForTimeout(200);
    check(tag + " 招待のリンクから参加すると 1,000 jeni", /1,000 jeni が届きました/.test(await p.textContent("#sheet")) && await p.evaluate(() => __jt.S.users["e".repeat(64)].member));
    await p.click("#sheet [data-close]"); await p.selectOption("#who", K("a")); await p.waitForTimeout(150);
    // きまりの版・記録の控え（書き出し・要約を刻む）・ウォレットの場所
    check(tag + " 出来事にきまりの版と通し番号が付く", await p.evaluate(() => __jt.EV.every(e => JSON.parse(e.content).v === 6 && Number.isInteger(JSON.parse(e.content).n))));
    await p.click(".me [data-me]"); await p.waitForTimeout(150);
    check(tag + " わたしのカード：記録の控え（書き出す・刻む）", !!(await p.$("[data-export]")) && /刻んだ要約 1日分/.test(await p.textContent("#sheet")));
    await p.click("[data-anchor]"); await p.waitForTimeout(150);
    check(tag + " いま刻むと2日分に", /刻んだ要約 2日分/.test(await p.textContent("#sheet")));
    await p.click("[data-export]"); await p.waitForTimeout(100);
    check(tag + " 書き出しの知らせ", /書き出しました/.test(await p.textContent("#toast")));
    check(tag + " ウォレットの説明は、ふだんは出さない", !/開発者を募集/.test(await p.textContent("#sheet")));
    await p.click("#dcard [data-flip]"); await p.waitForTimeout(700);
    await p.click("#dcard .back .wal [data-wallet]"); await p.waitForTimeout(150);
    check(tag + " 裏のウォレット（開発中）を押したときだけ、説明と開発者募集", /開発者を募集/.test(await p.textContent("#over")) && /シードフレーズ/.test(await p.textContent("#over")));
    await p.click("#over [data-overclose]");
    check(tag + " ウォレットには jeni の印を使わない・受け取る/送るは大きく（裏の右側の下 0.382）", !(await p.$("#dcard .wal .coin")) && await p.evaluate(() => { const w = document.querySelector("#dcard .wal").getBoundingClientRect(), c = document.querySelector("#dcard .back").getBoundingClientRect(), b = document.querySelector("#dcard .wal .wb button").getBoundingClientRect(); return Math.abs(w.height / c.height - 0.382) < .03 && b.height > c.height * .2; }));
    await p.click("#sheet [data-close]");
    const rad = await id("朝採り大根 3本セット");
    await p.evaluate(id => __jt.detail(id), rad); await rec(rad);
    check(tag + " カードの記録：刻んだ指紋に入っている証明", /日目の指紋に入っています（その日にはもうあった、と確かめられます・証明 \d段）/.test(await p.textContent(`#pg-${rad} .more`)));
    await p.click("#sheet [data-close]");
    check(tag + " 名前の前にプロフィールアイコン（角丸の四角）", await p.evaluate(() => { const a = document.querySelector("#home .list .avs"); return !!a && getComputedStyle(a).borderRadius !== "50%"; }));
    // 近く：現在地から近い順（ほかの項目と同じ一覧・距離つき）
    await p.click('[data-f="all"]'); await p.click('[data-mod="near"]'); await p.waitForTimeout(200);
    check(tag + " しぼりはアイコンの上（持っている・お気に入り・近く）、アイコンに印は付けない", await p.evaluate(() => { const m = document.querySelector(".mods").getBoundingClientRect(), n = document.querySelector(".menu").getBoundingClientRect(); return m.bottom <= n.top + 1 && document.querySelectorAll(".mods [data-mod]").length === 3 && getComputedStyle(document.querySelector('.menu [data-f="music"]'), "::after").content === "none"; }));
    check(tag + " 近く：近い順に距離つき、地図の点のないカードは出ない", await p.evaluate(() => { const ds = [...document.querySelectorAll("#home .list .dist")].map(x => x.textContent); const km = ds.map(t => t.endsWith("km") ? parseFloat(t) : parseFloat(t) / 1000); return ds.length >= 3 && km.every((k, i) => !i || k >= km[i - 1]); }) && !/Ambient Waves/.test(await p.textContent("#home .list")) && !(await p.$("#home svg.map")));
    await p.click('[data-f="rwa"]'); await p.waitForTimeout(150);
    check(tag + " 近く×現物：現物だけが近い順に", await p.evaluate(() => [...document.querySelectorAll("#home .list .line")].length >= 1) && !/パンの焼き方/.test(await p.textContent("#home .list")) && /朝採り大根/.test(await p.textContent("#home .list")));
    await p.click('[data-mod="near"]'); await p.click('[data-f="all"]');
    // カードのページはどれも同じ並び：カード・人と持つ・（受け取る）・くわしく（たたんである）
    check(tag + " カードのページ：くわしくはたたんである・どのカードも同じ並び", await p.evaluate(() => { __jt.detail(Object.keys(__jt.S.cards)[0]); const pgs = [...document.querySelectorAll("#sheet .pg")]; return pgs.length > 5 && pgs.every(g => { const k = [...g.children].map(x => x.className.split(" ")[0]).filter(x => x !== "tipbox" && x !== "recv"); return /^jc2,acts2,basic(,box)?(,own)?,more$/.test(k.join()) && !!g.querySelector(".basic .bl") && /くわしく・記録/.test(g.querySelector(".more>summary").textContent); }); }));
    await p.click("#sheet [data-close]");
    // その場で使うQR：作った人が「QRを出す」→ 読んだ人には確かめて長押しだけ（カードを開かない）
    const wv2 = await id("Ambient Waves");
    await p.selectOption("#who", K("d")); await p.waitForTimeout(100);
    await p.evaluate(id => __jt.detail(id), wv2); await p.click(`#pg-${wv2} [data-qrshow]`); await p.waitForTimeout(150);
    check(tag + " 作った人のボタンは「QRで受け取る」：読んだ人に 持つ・投げ銭、読んでも jeni は動かないと書いてある", /QRで受け取る/.test(await p.textContent("#over h2")) && !(await p.$("#over [data-qk]")) && /読んだ人が長押しすると届きます（持つ.*投げ銭）/.test(await p.textContent("#over")) && /読んだだけで jeni は動きません/.test(await p.textContent("#over")) && !!(await p.$("#over [data-qrwatch] .qth")));
    await p.click("#over [data-qas]"); await p.waitForTimeout(200);
    const qb = await bal();
    check(tag + " QRを読んだ人の画面は「QRで払う」：カードを開かずに 持つ と 投げ銭 が1つに", /QRで払う/.test(await p.textContent("#over h2")) && !!(await p.$('#over [data-lp="qtip"]')) && (!!(await p.$('#over [data-lp="qhold"]')) || /もう持っています/.test(await p.textContent("#over"))) && await p.evaluate(() => document.getElementById("sheet").hidden));
    const qn = +(await p.textContent("#over [data-tipstep]")); await lp('#over [data-lp="qtip"]');
    check(tag + " 長押しで投げ銭（額のとおり）・小さなカードの枠が光り、jeni の印が出る", await bal() === qb - qn && /贈りました/.test(await p.textContent("#over")) && !!(await p.$("#over .qth.got")) && !!(await p.$("#over .done .coin")));
    await p.click("#over [data-overclose]"); await p.waitForTimeout(500);
    check(tag + " 閉じると QR を出していた人の画面に戻り、同じ動きで「投げ銭が届きました」", /投げ銭が届きました/.test(await p.textContent("#qr-got")) && !!(await p.$("#over [data-qrwatch] .qth.got")));
    await p.click("#over [data-overclose]");
    await p.selectOption("#who", K("d")); await p.evaluate(id => __jt.detail(id), wv2); await p.click(`#pg-${wv2} [data-qrshow]`); await p.waitForTimeout(100);
    await p.click("#over [data-qas]"); await p.waitForTimeout(200);
    { const hb = await bal(), can = !!(await p.$('#over [data-lp="qhold"]'));
      if (can) { const el = await p.$('#over [data-lp="qhold"]'), bx = await el.boundingBox(); await p.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); await p.mouse.down(); await p.waitForTimeout(500);
        check(tag + " QRから持つ：長押しのあいだ、小さなカードの上に黄金螺旋を描く", !!(await p.$("#over .qth.drawing .qsp")));
        await p.waitForTimeout(800); await p.mouse.up(); await p.waitForTimeout(300);
        check(tag + " 描き終わると螺旋が残り、枠が光る", !!(await p.$("#over .qth.drawn.got"))); }
      check(tag + " QRで払う画面から長押しで持つ（持っていなければ）", !can || (/持ちました/.test(await p.textContent("#over")) && await bal() < hb)); }
    await p.evaluate(() => { const x = document.querySelector("#over [data-overclose]"); if (x) x.click(); });
    await p.click("[data-overclose]").catch(() => {}); await p.evaluate(() => { const x = document.querySelector("#over [data-overclose]"); if (x) x.click(); __jt.closeSheet(); }); await p.selectOption("#who", K("a")); await p.waitForTimeout(100);
    // 直す・取り下げる（作った人だけ）
    await p.click("[data-make]"); await p.click(".mk-g button:nth-child(2)"); await p.click('.mk-k [data-mk="text"]'); await p.fill("#m-title", "試しの文"); await p.fill("#m-body", "はじめの文"); await p.click("[data-create]"); await p.waitForTimeout(200);
    const tx = await id("試しの文");
    await p.click(`#pg-${tx} [data-edit]`); await p.waitForTimeout(150);
    check(tag + " 直す：値段・数は直せないと書いてある", /値段・数・種類は直せません/.test(await p.textContent("#over")));
    await p.fill("#e-title", "試しの文（直した）"); await p.fill("#e-body", "直した文"); await p.click("[data-esave]"); await p.waitForTimeout(200);
    check(tag + " 直すと題と本文が変わり、「直した 1回」", /試しの文（直した）/.test(await p.textContent(`#pg-${tx}`)) && /直した 1回/.test(await p.textContent(`#pg-${tx}`)));
    // 本文のリンク：押せるが、押すとまず行き先を見せる（日本語・句読点・あぶない書き方はリンクにしない）
    await p.click(`#pg-${tx} [data-edit]`); await p.waitForTimeout(150); await p.fill("#e-body", "くわしくはhttps://example.com/a?b=1を見てください。<b>太字</b> javascript:alert(1) と http://example.org/x)。"); await p.click("[data-esave]"); await p.waitForTimeout(200);
    const L0 = await p.evaluate(id => [...document.querySelectorAll(`#pg-${id} .body a.ext`)].map(a => a.getAttribute("href")), tx);
    check(tag + " 本文の https:// は押せるリンクになる（前後の日本語・閉じかっこ・句読点は入れない）", JSON.stringify(L0) === JSON.stringify(["https://example.com/a?b=1", "http://example.org/x"]), JSON.stringify(L0));
    check(tag + " 本文の <b> や javascript: は、文字のまま（動かない）", await p.evaluate(id => { const b = document.querySelector(`#pg-${id} .body`); return !b.querySelector("b") && /<b>太字<\/b>/.test(b.textContent) && /javascript:alert\(1\)/.test(b.textContent) && !b.querySelector('a[href^="javascript"]'); }, tx));
    if (process.env.LINKSHOT && tag.includes("390 dark")) { await p.evaluate(id => document.querySelector(`#pg-${id} .body`).scrollIntoView({block: "center"}), tx); await p.screenshot({path: "/tmp/jl1.png"}); }
    const u0 = p.url(); await p.click(`#pg-${tx} .body a.ext`); await p.waitForTimeout(200); if (process.env.LINKSHOT && tag.includes("390 dark")) await p.screenshot({path: "/tmp/jl2.png"});
    check(tag + " リンクを押すと、すぐには開かず、行き先（example.com）と住所を見せる", p.url() === u0 && /jeni の外のページを開きます/.test(await p.textContent("#over")) && (await p.textContent("#over .extd")).trim() === "example.com");
    check(tag + " 「開く」は別の画面で開く（jeni はそのまま）", await p.evaluate(() => { const a = document.querySelector("#over a.extgo"); return !!a && a.target === "_blank" && a.getAttribute("href") === "https://example.com/a?b=1" && /noopener/.test(a.rel); }));
    await p.click("#over [data-overclose]"); await p.waitForTimeout(150);
    // リンク欄：文章は本文かリンク、写真は写真かリンク。ほかの種類にもリンク欄。押すと行き先を見せてから
    const ids0 = await p.evaluate(() => Object.keys(__jt.S.cards)); await p.evaluate(() => __jt.closeSheet()); await p.waitForTimeout(150);
    await p.click("[data-make]"); await p.click(".mk-g button:nth-child(2)"); await p.click('.mk-k [data-mk="text"]');
    check(tag + " 文章の作る画面に「またはリンク」の欄", await p.isVisible("#m-ln") && /またはリンク/.test(await p.textContent("#sheet")));
    await p.fill("#m-title", "リンクだけの文"); await p.fill("#m-ln", "http://example.net/a"); await p.click("[data-create]"); await p.waitForTimeout(150);
    check(tag + " リンクは https:// だけ", /リンクは https:\/\/ から/.test(await p.textContent("#toast")));
    await p.fill("#m-ln", "https://example.net/a"); await p.click("[data-create]"); await p.waitForTimeout(250);
    const tl = await p.evaluate(ids => Object.keys(__jt.S.cards).find(id => !ids.includes(id) && __jt.S.cards[id].title === "リンクだけの文"), ids0);
    check(tag + " 本文がなくても、リンクがあれば文章のカードを出せる", !!tl);
    check(tag + " カードに「↗ example.net を開く」", await p.evaluate(id => { const a = document.querySelector(`#pg-${id} a.lnk`); return !!a && /example\.net を開く/.test(a.textContent) && a.dataset.ext === "https://example.net/a"; }, tl));
    await p.click(`#pg-${tl} a.lnk`); await p.waitForTimeout(200);
    check(tag + " リンク欄のリンクも、押すとまず行き先を見せる", (await p.textContent("#over .extd")).trim() === "example.net"); await p.click("#over [data-overclose]"); await p.waitForTimeout(150);
    await p.evaluate(() => __jt.closeSheet()); await p.waitForTimeout(150); await p.click("[data-make]"); await p.click(".mk-g button:nth-child(2)"); await p.click('.mk-k [data-mk="picture"]');
    check(tag + " 写真の作る画面にも「またはリンク」、写真がなくても「カードを出す」が押せる", await p.isVisible("#m-ln") && !(await p.isDisabled("[data-create]")));
    await p.fill("#m-title", "リンクだけの写真"); await p.click("[data-create]"); await p.waitForTimeout(150);
    check(tag + " 写真もリンクもないときは、どちらかを求める", /写真を選ぶか、リンクを入れてください/.test(await p.textContent("#toast")));
    await p.fill("#m-ln", "https://photos.example.org/album/1"); await p.click("[data-create]"); await p.waitForTimeout(250);
    const pl = await p.evaluate(ids => Object.keys(__jt.S.cards).find(id => !ids.includes(id) && __jt.S.cards[id].title === "リンクだけの写真"), ids0);
    check(tag + " 写真がなくても、リンクがあれば写真のカードを出せる", !!pl && await p.evaluate(id => !!document.querySelector(`#pg-${id} a.lnk`), pl));
    await p.evaluate(() => __jt.closeSheet()); await p.waitForTimeout(150); await p.click("[data-make]"); await p.click(".mk-g button:nth-child(1)"); await p.click('.mk-k [data-mk="event"]');
    check(tag + " ほかの種類（イベント）にもリンク欄", await p.isVisible("#m-ln") && /リンク（なくてもよい）/.test(await p.textContent("#sheet"))); await p.evaluate(() => __jt.closeSheet()); await p.waitForTimeout(150);
    await p.evaluate(id => __jt.detail ? __jt.detail(id) : 0, tx); await p.waitForTimeout(200); await p.click(`#pg-${tx} [data-edit]`); await p.waitForTimeout(150); await p.fill("#e-ln", "https://example.com/more"); await p.click("[data-esave]"); await p.waitForTimeout(250);
    check(tag + " 直すで、あとからリンクを足せる", await p.evaluate(id => { const a = document.querySelector(`#pg-${id} a.lnk`); return !!a && a.dataset.ext === "https://example.com/more"; }, tx));
    await p.click(`#pg-${tx} [data-retireask]`); await p.waitForTimeout(100);
    check(tag + " 取り下げる前に、画面の中で確かめる（だれも持っていないので消える）", /カードは消えます/.test(await p.textContent(`#pg-${tx}`)) && !!(await p.$(`#pg-${tx} [data-retireno]`)));
    await p.click(`#pg-${tx} [data-retire]`); await p.waitForTimeout(200);
    check(tag + " 取り下げると一覧から消える", !/試しの文/.test(await p.textContent("#home .list")));
    // 会話を消す
    const wv = await id("Ambient Waves");
    await p.evaluate(id => __jt.detail(id), wv); await p.click(`#pg-${wv} [data-talk]`); await p.waitForTimeout(150);
    await p.fill("#t-text", "消すための一言"); await p.click("[data-say]"); await p.waitForTimeout(150);
    await p.click("#over [data-uncm]"); await p.waitForTimeout(150);
    check(tag + " 自分の会話を消せる（消したことは残る）", !/消すための一言/.test(await p.textContent("#over")) && /書いた人が消しました/.test(await p.textContent("#over")));
    await p.click("[data-overclose]"); await p.click("#sheet [data-close]");
    // お気に入り：☆で入れる・外す。項目「お気に入り」に集まる。記録には出ない
    await p.click('[data-mod="fav"]');
    check(tag + " お気に入りのしぼり（見本は Ambient Waves）", /Ambient Waves/.test(await p.textContent("#home .list")) && /お気に入り/.test(await p.textContent(".me .mcap")));
    await p.click('[data-f="music"]');
    await p.click('[data-mod="mine"]'); await p.waitForTimeout(100);
    check(tag + " 持っている×お気に入り（重ねがけ）：持っていてお気に入りのものだけ", /持っている・お気に入り/.test(await p.textContent(".me .mcap")) && await p.evaluate(() => [...document.querySelectorAll("#home .list .line")].every(l => { const c = __jt.S.cards[l.dataset.detail]; return c.copies.some(x => x.owner === __jt.me); })));
    await p.click('[data-mod="mine"]');
    check(tag + " ☆×音楽：お気に入りの音楽だけ", /Ambient Waves/.test(await p.textContent("#home .list")) && !/雨の作業小屋/.test(await p.textContent("#home .list")));
    await p.click('[data-f="all"]');
    const rainF = await id("雨の作業小屋"), evN = await p.evaluate(() => __jt.S.ok ? 0 : 0);
    await p.evaluate(id => __jt.detail(id), rainF); await p.waitForTimeout(150);
    const evBefore = await p.evaluate(() => document.querySelectorAll("*").length >= 0 && window.__jt.S && Object.keys(__jt.S.cards).length);
    await p.click(`#pg-${rainF} [data-fav]`); await p.waitForTimeout(150);
    check(tag + " ☆を押すとお気に入りに（しるしが金色）", await p.$eval(`#pg-${rainF} [data-fav]`, e => e.getAttribute("aria-pressed") === "true"));
    await p.click("#sheet [data-close]");
    check(tag + " お気に入りの項目に入る", /雨の作業小屋/.test(await p.textContent("#home .list")));
    await p.evaluate(id => __jt.detail(id), rainF); await p.click(`#pg-${rainF} [data-fav]`); await p.waitForTimeout(150); await p.click("#sheet [data-close]");
    check(tag + " もう一度押すと外れる", !/雨の作業小屋/.test(await p.textContent("#home .list")));
    void evN; void evBefore;
    await p.click('[data-mod="fav"]');
    // 常連・会員：お知らせ（鈴）に、常連のお店に新しくつながったカード
    check(tag + " 常連のお店に新しいカード → 鈴に赤い印", !!(await p.$('[data-fx="news"] b')));
    await p.click('[data-fx="news"]'); await p.waitForTimeout(150);
    check(tag + " お知らせ：Bakery_Haru に「パンの焼き方を教えます」", /Bakery_Haru に「パンの焼き方を教えます」/.test(await p.textContent("#sheet")));
    check(tag + " お知らせ：お気に入りのカードの新しい会話", /Ambient Waves の会話/.test(await p.textContent("#sheet")) && /続きの曲/.test(await p.textContent("#sheet")));
    await p.click("#sheet [data-close]");
    check(tag + " 見たあとは鈴の印が消える", !(await p.$('[data-fx="news"] b')));
    const shop = await id("Bakery_Haru");
    await p.evaluate(id => __jt.detail(id), shop); await p.waitForTimeout(150);
    check(tag + " 常連のお店のページに「常連をやめる」、jeni の値段は出ない", !!(await p.$(`#pg-${shop} [data-leave]`)) && !/jeni →/.test(await p.textContent(`#pg-${shop} .fline`)));
    const kb1 = await bal(); await p.click(`#pg-${shop} [data-leave]`); await p.waitForTimeout(150);
    check(tag + " 常連をやめられる（jeni は動かない）", !!(await p.$(`#pg-${shop} [data-lp="hold"]`)) && await bal() === kb1);
    await lp(`#pg-${shop} [data-lp="hold"]`); await p.waitForTimeout(300);
    check(tag + " 長押しでまた常連になる", !!(await p.$(`#pg-${shop} [data-leave]`)) && await bal() === kb1);
    await rec(shop);
    check(tag + " 記録は「常連の人」、譲る・贈るは出ない", /常連の人/.test(await p.textContent(`#pg-${shop} .more`)) && !(await p.$(`#pg-${shop} [data-giftask]`)));
    { // つづく：作った人だけが回を足す（足すだけ・前の回は変わらない）。新しい回から並び、持っている人にお知らせ
      const sid = await p.evaluate(() => Object.values(__jt.S.cards).find(c => c.kind === "series").id);
      await p.evaluate(() => __jt.closeSheet()); await p.evaluate(id => __jt.detail(id), sid); await p.waitForTimeout(300);
      const heads = await p.$$eval(`#pg-${sid} .ep .eph b`, xs => xs.map(x => x.textContent));
      check(tag + " つづく：新しい回から2回まで並び、前の回はあとで開く", heads.join() === "第3回,第2回" && !!(await p.$(`#pg-${sid} [data-epall]`)));
      await p.click(`#pg-${sid} [data-epall]`); await p.waitForTimeout(200);
      check(tag + " つづく：前の回を開くと全部", (await p.$$(`#pg-${sid} .ep`)).length === 3);
      check(tag + " つづく：動画の回は、回の一覧に動画の長さ", /0:08/.test(await p.textContent(`#pg-${sid} .eps [data-epread="${sid}:2"]`)));
      check(tag + " つづく：持っている人に、新しい回のお知らせ（持ったあとの回だけ）", await p.evaluate(() => __jt.news().filter(n => n.ep && n.b.title === "在来大根の一年").map(n => n.ep.n).join() === "3"));
      check(tag + " ラジオ：持っている人に、新しい放送（回）のお知らせ（持ったあとの回だけ）", await p.evaluate(() => __jt.news().filter(n => n.ep && n.b.mark === "radio").map(n => n.ep.n).join() === "2"));
      check(tag + " つづく：写真のある回は、一覧の小さなカードと同じ角丸の正方形の窓と残りの枚数", await p.evaluate(id => { const t = document.querySelector(`#pg-${id} .epth`), th = document.querySelector("#home .th"); if (!t || !th) return false; const r = t.getBoundingClientRect(), q = th.getBoundingClientRect(); return Math.abs(r.width - q.width) < 1 && Math.abs(r.width - r.height) < 1 && getComputedStyle(t).borderRadius === getComputedStyle(th).borderRadius && /＋1/.test(t.textContent); }, sid));
      check(tag + " つづく：表紙は、いちばん新しい写真のある回の写真（一覧の小さなカードも）", await p.evaluate(id => { const img = document.querySelector(`#pg-${id} .face .bgimg`); return !!img && /radish/.test(img.getAttribute("src")) && !!document.querySelector(`#pg-${id} .cview[data-epread="${id}:3"]`); }, sid));
      await p.click(`#pg-${sid} .face .cview`); await p.waitForTimeout(700);
      check(tag + " つづく：表紙をたたくと、その写真の回が開く", await p.evaluate(() => { const r = document.querySelector(".rdr"); const ok = !!r && /間引き菜を食べた/.test(r.textContent); if (r) r.querySelector("[data-rdclose]").click(); return ok; }));
      await p.click(`#pg-${sid} .eps [data-epread="${sid}:3"]`); await p.waitForTimeout(300);
      check(tag + " つづく：回を押すと全画面の読む画面（題・写真・本文・前の回へ）", await p.evaluate(() => { const r = document.querySelector(".rdr"); return !!r && /間引き菜を食べた/.test(r.textContent) && r.querySelectorAll(".rdp img").length === 2 && !!r.querySelector('[data-rdgo$=":2"]'); }));
      await p.click('.rdr [data-rdgo$=":2"]'); await p.waitForTimeout(200);
      check(tag + " つづく：前の回・次の回へ続けて読める", await p.evaluate(() => /芽が出た/.test(document.querySelector(".rdr").textContent) && !!document.querySelector('.rdr [data-rdgo$=":3"]')));
      check(tag + " つづく：動画の回は、読む画面に動画と再生ボタン（表紙の1コマつき）", await p.evaluate(() => { const v = document.querySelector(".rdr .rdv video"); return !!v && /field/.test(v.getAttribute("poster") || "") && !!document.querySelector(".rdr [data-epvplay]"); }));
      await p.click(".rdr [data-epvplay]"); await p.waitForTimeout(1200);
      check(tag + " つづく：動画の回を押すと、その場で流れる", await p.evaluate(() => { const v = document.querySelector(".rdr .rdv video"); return !!v && !v.paused && v.currentTime > 0; }));
      await p.click(".rdr [data-epvplay]"); await p.waitForTimeout(100);
      await p.click(".rdr [data-rdclose]"); await p.waitForTimeout(150);
      const cm = await p.evaluate(() => Object.values(__jt.S.cards).find(c => c.kind === "series" && c.mark === "serial").id);
      await p.evaluate(id => __jt.detail(id), cm); await p.waitForTimeout(300); await p.click(`#pg-${cm} .eps [data-epread="${cm}:1"]`); await p.waitForTimeout(400);
      const mg = await p.evaluate(() => { const r = document.querySelector(".rdr"), g = r && r.querySelector(".mpg"); return !!g && g.getAttribute("dir") === "rtl" && g.querySelectorAll(".mp").length === 3 && /1 \/ 3/.test(r.querySelector(".pgc").textContent); });
      await p.evaluate(() => { const g = document.querySelector(".mpg"); g.scrollLeft = -g.clientWidth; }); await p.waitForTimeout(400);
      check(tag + " つづく：漫画は1ページずつ右から左へめくり、ページ数が出る", mg && /2 \/ 3/.test(await p.textContent(".rdr .pgc")));
      await p.click(".rdr .mpg"); await p.waitForTimeout(100);
      check(tag + " つづく：漫画の画面をたたくと操作が消える", await p.evaluate(() => document.querySelector(".rdr").classList.contains("bare")));
      await p.evaluate(() => document.querySelector(".rdr [data-rdclose]").click()); await p.waitForTimeout(150);
      await p.evaluate(id => __jt.detail(id), sid); await p.waitForTimeout(300);
      const r = await p.evaluate(id => { const n = __jt.S.cards[id].eps.length; __jt.emit(__jt.me, {t: "ep", card: id, title: "勝手に", body: "足せないはず"}); return __jt.S.cards[id].eps.length === n; }, sid);
      check(tag + " つづく：作った人でなければ回を足せない", r);
      const who = await p.evaluate(id => { const w = __jt.me; __jt.me = __jt.S.cards[id].by; __jt.detail(id); return w; }, sid); await p.waitForTimeout(300);
      await p.click(`#pg-${sid} [data-epadd]`);
      check(tag + " つづく：どのつづくでも、回に写真・声・音・動画を入れられる", !!(await p.$("#over #ep-pics")) && !!(await p.$("#over [data-eprec]")) && /video/.test(await p.getAttribute("#over #ep-aud", "accept")) && /音・動画を選ぶ/.test(await p.textContent("#over .epa")));
      await p.fill("#ep-title", "葉が増えた"); await p.fill("#ep-body", "本葉が五枚。"); await p.click("[data-epgo]"); await p.waitForTimeout(300);
      check(tag + " つづく：作った人が回を足すと、第4回がいちばん上に", (await p.$eval(`#pg-${sid} .ep .eph b`, x => x.textContent)) === "第4回" && /葉が増えた/.test(await p.textContent(`#pg-${sid} .eps`)));
      // 直す：ほかのカードと同じく直せる。直した日と直す前の題・本文は記録に残る
      await p.click(`#pg-${sid} .eps [data-epread="${sid}:4"]`); await p.waitForTimeout(300); await p.click(".rdr [data-epedit]"); await p.waitForTimeout(200);
      check(tag + " つづく：直す画面に今の題と本文が入っている", await p.inputValue("#ep-title") === "葉が増えた" && await p.inputValue("#ep-body") === "本葉が五枚。");
      await p.fill("#ep-title", "本葉が出た"); await p.click("[data-epgo]"); await p.waitForTimeout(300);
      check(tag + " つづく：直すと新しい題になり、直す前が記録に残る", await p.evaluate(id => { const x = __jt.S.cards[id].eps[3]; return x.title === "本葉が出た" && x.history.length === 1 && x.history[0].title === "葉が増えた"; }, sid) && /直しあり/.test(await p.textContent(`#pg-${sid} .eps`)));
      await p.click(`#pg-${sid} .eps [data-epread="${sid}:4"]`); await p.waitForTimeout(300);
      check(tag + " つづく：読む画面に直した日と「直す前を見る」", await p.evaluate(() => { const r = document.querySelector(".rdr"); return /直した日/.test(r.textContent) && /葉が増えた/.test(r.querySelector(".rdhist").textContent); }));
      await p.click(".rdr [data-rdclose]");
      const ng = await p.evaluate(([w, id]) => { const x = __jt.S.cards[id].eps[3]; __jt.emit(w, {t: "epedit", card: id, ep: x.id, title: "勝手に", body: ""}); return __jt.S.cards[id].eps[3].title === "本葉が出た"; }, [who, sid]);
      check(tag + " つづく：作った人でなければ回を直せない", ng);
      await p.evaluate(([w, id]) => { __jt.me = w; __jt.detail(id); }, [who, sid]); await p.waitForTimeout(200); }
    { // ラジオ：つづくの印の1つ。1回の放送＝1つの回（声）。カードからいちばん新しい回を、回の画面からどの回も聞ける
      const rid = await id("夜の作業小屋ラジオ");
      await p.evaluate(() => __jt.closeSheet()); await p.evaluate(id => __jt.detail(id), rid); await p.waitForTimeout(300);
      const [e1, e2] = await p.evaluate(id => __jt.S.cards[id].eps.map(x => x.id), rid);
      check(tag + " ラジオ：つづくと同じ場所に、ラジオの印（マイク）と回の声の長さ", /ラジオ/.test(await p.textContent(`#pg-${rid} .eps h3`)) && !!(await p.$(`#pg-${rid} .eps h3 use[href="#i-m-radio"]`)) && /0:24/.test(await p.textContent(`#pg-${rid} .eps .ep:nth-of-type(1) .eph`)) && /0:18/.test(await p.textContent(`#pg-${rid} .eps`)) && (await p.$$(`#pg-${rid} .eps .eph use[href="#i-m-radio"]`)).length === 2);
      check(tag + " ラジオ：カードには、いちばん新しい回の再生・10秒もどす/すすめる・位置の線（音楽と同じ）", await p.getAttribute(`#pg-${rid} .face .cplay`, "data-cplay") === e2 && !!(await p.$(`#pg-${rid} .face [data-skip="${e2}"]`)) && !!(await p.$(`#pg-${rid} .face .cbar[data-seek="${e2}"]`)));
      await p.click(`#pg-${rid} .face .cplay`); await p.waitForTimeout(900);
      check(tag + " ラジオ：カードの再生で、いちばん新しい回が流れる", await p.evaluate(e => __jt.playing === e && !document.getElementById("player").paused, e2) && await p.evaluate(id => document.querySelector(`#pg-${id} .face .cplay`).classList.contains("on"), rid));
      await p.click(`#pg-${rid} .face .cplay`); await p.waitForTimeout(300);
      check(tag + " ラジオ：もう一度押すと止まる", await p.evaluate(() => __jt.playing === "" && document.getElementById("player").paused));
      await p.click(`#pg-${rid} .eps [data-epread="${rid}:1"]`); await p.waitForTimeout(300);
      check(tag + " ラジオ：回の画面に、その回の声の再生（前の回も聞ける）", await p.getAttribute(".rdr .rplay", "data-cplay") === e1 && /0:18/.test(await p.textContent(".rdr .rpl")));
      await p.click(".rdr .rplay"); await p.waitForTimeout(900);
      check(tag + " ラジオ：回の画面で押すと、その回が流れる", await p.evaluate(e => __jt.playing === e && document.querySelector(".rdr .rplay").classList.contains("on"), e1));
      await p.click(".rdr .rplay"); await p.waitForTimeout(200);
      await p.evaluate(() => document.querySelector(".rdr [data-rdclose]").click()); await p.waitForTimeout(150);
      // 作る：つづくの印の列にラジオ。足す画面に「声を録る・音を選ぶ」（ラジオだけ）
      await p.evaluate(() => __jt.closeSheet()); await p.click("[data-make]"); await p.click(".mk-g button:nth-child(3)"); await p.waitForTimeout(150);
      check(tag + " ラジオ：作る → つづく の印の列に、ほかの印と同じ形でラジオ（6つが1列にはみ出さず並ぶ）", await p.evaluate(() => { const bs = [...document.querySelectorAll('.mk-k [data-mark]')], k = document.querySelector(".mk-k").getBoundingClientRect();
        return bs.length === 6 && bs[5].dataset.mark === "radio" && !!bs[5].querySelector('use[href="#i-m-radio"]') && bs.every(b => { const r = b.getBoundingClientRect(); return r.left >= k.left - 1 && r.right <= k.right + 1 && b.scrollWidth <= b.clientWidth + 1; }); }));
      await p.click('.mk-k [data-mark="radio"]'); await p.waitForTimeout(100);
      check(tag + " ラジオ：ラジオの印を選べる", await p.getAttribute('.mk-k [data-mark="radio"]', "aria-pressed") === "true");
      await p.evaluate(() => __jt.closeSheet());
      const by = await p.evaluate(id => { const w = __jt.me; __jt.me = __jt.S.cards[id].by; __jt.detail(id); return w; }, rid); await p.waitForTimeout(300);
      await p.click(`#pg-${rid} [data-epadd]`); await p.waitForTimeout(200);
      check(tag + " ラジオ：回を足す画面に「声を録る」「音を選ぶ」（ラジオは声だけ・動画は選ばない）", !!(await p.$("#over [data-eprec]")) && !!(await p.$("#over #ep-aud")) && !/video/.test(await p.getAttribute("#over #ep-aud", "accept")));
      await p.setInputFiles("#ep-aud", path.resolve(__dirname, "..", "app", "media", "rain.mp3")); await p.waitForTimeout(2500);
      check(tag + " ラジオ：音を選ぶと、声の長さが出る（外せる）", /声 0:1\d/.test(await p.textContent("#over")) && !!(await p.$("#over [data-epauddel]")));
      await p.fill("#ep-title", "三回目の放送"); await p.click("[data-epgo]"); await p.waitForTimeout(400);
      const e3 = await p.evaluate(id => __jt.S.cards[id].eps[2] && __jt.S.cards[id].eps[2].id, rid);
      check(tag + " ラジオ：足した回が、カードのいちばん新しい回になる", !!e3 && await p.getAttribute(`#pg-${rid} .face .cplay`, "data-cplay") === e3 && /第3回/.test(await p.textContent(`#pg-${rid} .eps`)));
      check(tag + " ラジオ以外のつづく（日記）の足す画面は、声と、音・動画を選べる", await p.evaluate(() => { const c = Object.values(__jt.S.cards).find(x => x.title === "在来大根の一年"); __jt.me = c.by; __jt.detail(c.id); return c.id; }).then(async sid2 => { await p.waitForTimeout(250); await p.click(`#pg-${sid2} [data-epadd]`); await p.waitForTimeout(150); const r = !!(await p.$("#over [data-eprec]")) && /video/.test(await p.getAttribute("#over #ep-aud", "accept")); await p.evaluate(() => document.querySelector("#over [data-overclose]") && document.querySelector("#over [data-overclose]").click()); return r; }));
      await p.evaluate(w => { __jt.me = w; }, by); await p.waitForTimeout(200); }
    await p.click("#sheet [data-close]");
    await p.click('[data-f="shop"]');
    check(tag + " お店の項目", /Bakery_Haru/.test(await p.textContent("#home .list")) && !/在来種/.test(await p.textContent("#home .list")));
    await p.click('[data-f="project"]');
    check(tag + " プロジェクトの項目", (await p.textContent("#home .list")).includes("みんなの種の地図") && !(await p.textContent("#home .list")).includes("在来種の地図（アプリ）"));
    await p.click('[data-f="app"]');
    check(tag + " アプリの項目", (await p.textContent("#home .list")).includes("在来種の地図（アプリ）") && !(await p.textContent("#home .list")).includes("みんなの種の地図"));
    check(tag + " 項目は1行で横に滑る・螺旋はその右に見えている", await p.evaluate(() => { const m = document.querySelector(".menu"), bs = [...m.querySelectorAll("button")], pl = document.querySelector(".me-r .pmark").getBoundingClientRect(), mr = m.getBoundingClientRect(); return bs.length === 14 && new Set(bs.map(b => Math.round(b.offsetTop))).size === 1 && bs.every(b => b.getBoundingClientRect().width >= 30) && m.scrollWidth > m.clientWidth && pl.left >= mr.right - 1 && pl.right <= innerWidth; }));
    check(tag + " 選んだ項目が見える位置まで滑っている", await p.evaluate(() => { const b = document.querySelector('.menu [aria-pressed="true"]').getBoundingClientRect(), m = document.querySelector(".menu").getBoundingClientRect(); return b.left >= m.left - 1 && b.right <= m.right + 1; }));
    if (SHOT) await p.screenshot({path: `${SHOT}/home2-${w}.png`});
    await p.click('[data-f="all"]');
    const pj2 = await id("みんなの種の地図");
    await p.evaluate(id => __jt.detail(id), pj2); await p.waitForTimeout(200);
    check(tag + " プロジェクトに状態・求めているもの・関わった人", /進行中/.test(await p.textContent(`#pg-${pj2}`)) && /在来種の写真/.test(await p.textContent(`#pg-${pj2}`)) && /関わった人/.test(await p.textContent(`#pg-${pj2}`)));
    if (SHOT) await p.screenshot({path: `${SHOT}/project2-${w}.png`, fullPage: false});
    const rain2 = await id("雨の作業小屋");
    await p.evaluate(id => __jt.detail(id), rain2); await p.waitForTimeout(200);
    check(tag + " 持っているデジタルのカードに「元のデータを受け取る」", !!(await p.$(`#pg-${rain2} [data-orig]`)));
    if (SHOT) await p.screenshot({path: `${SHOT}/page2-${w}.png`});
    await p.click("#sheet [data-close]");
    { // jeni のきまり（残高を押すと開く）：約束ごとと同じ形。上の3つで切りかえ、それぞれ8項目
      await p.click("[data-rules]"); await p.waitForTimeout(250);
      const tabs = await p.$$eval("#sheet [data-rtab]", bs => bs.map(b => b.textContent + ":" + b.getAttribute("aria-pressed")));
      check(tag + " きまり：上に3つ（きまり・見えるもの・しくみ）、はじめはきまり", tabs.join() === "きまり:true,見えるもの:false,しくみ:false" && (await p.$$("#sheet .tms li")).length === 8 && /はじめる/.test(await p.textContent("#sheet .tms")));
      await p.click('#sheet [data-rtab="see"]'); await p.waitForTimeout(150);
      check(tag + " きまり：見えるもの（8項目・見せ方は3つ）", (await p.$$("#sheet .tms li")).length === 8 && /持つときの見せ方は3つ/.test(await p.textContent("#sheet .tms")) && await p.getAttribute('#sheet [data-rtab="see"]', "aria-pressed") === "true");
      await p.click('#sheet [data-rtab="how"]'); await p.waitForTimeout(150);
      check(tag + " きまり：しくみ（8項目・QRは3つを3行で）", (await p.$$("#sheet .tms li")).length === 8 && (await p.$$("#sheet .tms li:nth-child(3) p")).length === 3 && /長押しのときだけ/.test(await p.textContent("#sheet .tms")));
      check(tag + " きまり：切りかえは1列に収まり、画面からはみ出さない", await p.evaluate(() => { const bs = [...document.querySelectorAll("#sheet [data-rtab]")]; return new Set(bs.map(b => Math.round(b.getBoundingClientRect().top))).size === 1 && [...bs, ...document.querySelectorAll("#sheet .tms li")].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }); }));
      await p.click("#sheet [data-close]"); await p.waitForTimeout(100); }
    // 変わったところ：それぞれ押すと画面が開く
    const want = [/持っている/, /雨の作業小屋/, /名前・ひとことで探す|人・\d+人/, /畑の収穫体験/, /Ambient Waves/, /畑の一日/, /QRで受け取る/, /田んぼと畑の朝/, /贈る/, /Farmer_S さん/, /見せ方/, /見せる相手|写真を選ぶ/, /畑の一日/, /動画を選ぶ/, /jeni は、暗号の貝/, /招待する/, /直す/, /定員/, /Farmer_S/, /Farmer_S/, /記録の控え/, /天然酵母/, /持っている人/, /来週の種まき/, /jeni のきまり/];
    for (let i = 0; i < want.length; i++) {
      await p.click("#guide"); await p.waitForTimeout(150); await p.click(`[data-go="${i}"]`); await p.waitForTimeout(300);
      const txt = (await p.evaluate(() => document.getElementById("sheet").hidden ? "" : document.getElementById("sheet").textContent)) + (await p.textContent("#over")) + (await p.textContent("#home"));
      check(`${tag} 変わったところ ${i + 1}`, want[i].test(txt) && !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
      await p.evaluate(() => { const o = document.getElementById("over"); if (!o.hidden) document.querySelector("[data-overclose]").click(); });
    }
    // カードのページから贈る：相手を選ぶ → 長押しで決める（取り消せない）
    { await p.evaluate(() => { const x = document.querySelector("#over [data-overclose]"); if (x) x.click(); __jt.closeSheet(); }); await p.selectOption("#who", K("a")); await p.waitForTimeout(100);
      const gc = await p.evaluate(() => { const c = Object.values(__jt.S.cards).find(c => c.copies.some(x => x.owner === __jt.me && !x.used && x.vis !== "lock") && !["shop", "org", "project"].includes(c.kind)); return c && c.id; });
      await p.evaluate(id => __jt.detail(id), gc); await p.waitForTimeout(150);
      await p.evaluate(id => { const d = document.querySelector(`#pg-${id} details.more`); if (d) d.open = true; }, gc);
      await p.click(`#pg-${gc} [data-giftask]`); await p.waitForTimeout(150);
      const to = await p.$eval("#over [data-giftto]", b => b.dataset.giftto); await p.click(`#over [data-giftto="${to}"]`); await p.waitForTimeout(150);
      check(tag + " カードを贈るときも、取り消せないと書いてあり長押しで決める", /取り消せません/.test(await p.textContent("#over")) && !!(await p.$('#over [data-lp="gcard"]')));
      await lp('#over [data-lp="gcard"]');
      check(tag + " 長押しでカードが相手のものになる", /贈りました/.test(await p.textContent("#over")) && await p.evaluate(([id, pk]) => __jt.S.cards[id].copies.some(x => x.owner === pk), [gc, to])); }
    // 運用版の最初の流れを、見本の画面でも
    { await p.evaluate(() => { const x = document.querySelector("#over [data-overclose]"); if (x) x.click(); __jt.closeSheet(); });
      await p.click("[data-firstrun]"); await p.waitForTimeout(200);
      check(tag + " はじまり：jeni とは（貝は待っている・1枚目）", /jeni は、暗号の貝/.test(await p.textContent("#sheet")) && !!(await p.$("#sheet .story .coin.idle")));
      await p.click("[data-story]"); await p.waitForTimeout(100); await p.click("[data-story]"); await p.waitForTimeout(100);
      check(tag + " 3枚目：カードを持つと jeni が作った人へ・「はじめる」", /作った人へ/.test(await p.textContent("#sheet")) && /はじめる/.test(await p.textContent("#sheet [data-story]")));
      await p.click("[data-story]"); await p.waitForTimeout(150);
      check(tag + " 3枚のあと「jeni を使ったことは？」→ はじめて", /jeni を使ったことは/.test(await p.textContent("#sheet"))); await p.click('[data-story="4"]'); await p.waitForTimeout(150);
      check(tag + " 始める画面：始めると約束ごとに同意したことになる、と1行（約束ごとを開ける）", /始めると、約束ごと（利用のきまり・個人情報の扱い）に同意したことになります/.test(await p.textContent("#sheet")) && !!(await p.$('#sheet .tmsl [data-terms="use"]')));
      await p.click('#sheet .tmsl [data-terms]'); await p.waitForTimeout(200);
      check(tag + " 約束ごと：利用のきまり（8項目・版の日付）", /利用のきまり/.test(await p.textContent("#over h2")) && (await p.$$("#over .tms li")).length === 8 && /jeni はお金ではありません/.test(await p.textContent("#over")) && /2026年12月版/.test(await p.textContent("#over")));
      await p.click('#over [data-terms="priv"]'); await p.waitForTimeout(150);
      check(tag + " 約束ごと：上の切りかえで個人情報の扱い（8項目）", /個人情報の扱い/.test(await p.textContent("#over h2")) && (await p.$$("#over .tms li")).length === 8 && /集めないもの/.test(await p.textContent("#over")) && await p.getAttribute('#over [data-terms="priv"]', "aria-pressed") === "true");
      check(tag + " 約束ごと：たずねたいときは「jeni への声」へ（ボタンで開く）", /jeni への声/.test(await p.textContent("#over .tms li:last-child")) && !!(await p.$("#over .tms [data-voice]")));
      await p.click("#over .tms [data-voice]"); await p.waitForTimeout(200);
      check(tag + " jeni への声：会話が開き、前の声が読める", /会話：jeni への声/.test(await p.textContent("#over h2")) && /順番を入れかえ/.test(await p.textContent("#over .talk")));
      await p.click("#over [data-overclose]"); await p.waitForTimeout(150); await p.click('#sheet .tmsl [data-terms]'); await p.waitForTimeout(150); await p.click('#over [data-terms="priv"]'); await p.waitForTimeout(150);
            check(tag + " 約束ごと：画面からはみ出さない", await p.evaluate(() => [...document.querySelectorAll("#over .tmst .pill, #over .tms li")].every(e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })));
      await p.click("#over [data-overclose]"); await p.waitForTimeout(100);
      check(tag + " 上の「はじめての画面」から、最初の画面：大事な3つと名前の欄", /名前は、みんなに見えます/.test(await p.textContent("#sheet")) && /消せません/.test(await p.textContent("#sheet")) && !!(await p.$("#st-name")));
      await p.fill("#st-name", "ためし"); await p.click("[data-start]"); await p.waitForTimeout(200);
      check(tag + " 始めると、すぐ鍵を守る画面（パスキー・見本の鍵と注意）", !!(await p.$("[data-pksave]")) && /鍵を守る/.test(await p.textContent("#sheet")) && /見本の鍵/.test(await p.textContent("#sheet")) && /人に見せない/.test(await p.textContent("#sheet")));
      await p.click("[data-pksave]"); await p.waitForTimeout(150); check(tag + " パスキーで守る（見本）で閉じる", await p.evaluate(() => document.getElementById("sheet").hidden)); }
    {   // 裏の QR：裏を開くと画像になり、QR を長押しでコピー。「送る」は QR の画像とリンク
      await p.evaluate(() => { __jt.closeSheet(); __jt.me = __jt.P.kenji.pk; __jt.home(); });
      const cid = await p.evaluate(() => Object.values(__jt.S.cards).find(c => !c.hidden && !c.circle).id);
      await p.evaluate(id => __jt.detail(id), cid); await p.waitForTimeout(300);
      check(tag + " 裏の QR：表のままでは画像にしない（軽いまま）・カードの下に別の「送る」はない", await p.evaluate(id => !document.querySelector(`#pg-${id} .qr img`) && !document.querySelector(`#pg-${id} .sendl`), cid));
      await p.evaluate(id => document.querySelector(`#pg-${id} .mark[data-flip]`).click(), cid);
      check(tag + " 裏の QR：裏を開くと画像になり「QR を長押しでコピー」と「送る」", await p.waitForFunction(id => { const i = document.querySelector(`#pg-${id} .qr img`); return i && /^blob:/.test(i.src) && i.naturalWidth === 720; }, cid, {timeout: 5000}).then(() => true, () => false) && /長押しでコピー/.test(await p.textContent(`#pg-${cid} .back`)) && !(await p.$(`#pg-${cid} [data-qrcopy]`)) && !!(await p.$(`#pg-${cid} .back [data-shareurl$="#card=${cid}"]`)));
      await p.evaluate(() => { window.__clip = null; window.__shared = null;
        navigator.clipboard.write = items => { window.__clip = items; return Promise.resolve(); };
        navigator.canShare = d => !!(d && d.files); navigator.share = d => { window.__shared = d; return Promise.resolve(); }; });
      const pe = (t, id) => p.evaluate(([t, id]) => { const el = document.querySelector(`#pg-${id} .back .qr`), r = el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent(t, {bubbles: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, pointerType: "touch"})); if (t === "pointerup") el.dispatchEvent(new MouseEvent("click", {bubbles: true})); }, [t, id]);
      await pe("pointerdown", cid); await p.waitForTimeout(200); await pe("pointerup", cid); await p.waitForTimeout(150);
      check(tag + " 裏の QR：短く押しただけではコピーしない", await p.evaluate(() => !window.__clip));
      await p.evaluate(id => document.querySelector(`#pg-${id} .jc2`).classList.add("on"), cid);
      await pe("pointerdown", cid); await p.waitForTimeout(650);
      check(tag + " 裏の QR：長押しでゲージがたまり、しるしが出る", await p.evaluate(id => document.querySelector(`#pg-${id} .qr`).classList.contains("lpok"), cid));
      await pe("pointerup", cid); await p.waitForTimeout(200);
      check(tag + " 裏の QR：指を離すと QR の画像（PNG）をコピーし、カードは裏のまま", await p.evaluate(id => window.__clip && window.__clip[0].types.includes("image/png") && document.querySelector(`#pg-${id} .jc2`).classList.contains("on"), cid) && /QR をコピーしました/.test(await p.textContent("#toast")));
      await p.evaluate(id => document.querySelector(`#pg-${id} .back [data-shareurl]`).click(), cid); await p.waitForTimeout(150);
      check(tag + " 裏の QR：「送る」で QR の画像とリンクをいっしょに（写真に保存・LINE・メッセージ）", await p.evaluate(id => { const d = window.__shared; return d && d.files && d.files[0].type === "image/png" && d.files[0].name === "jeni-qr.png" && d.text.endsWith("#card=" + id); }, cid));
      await p.evaluate(id => document.querySelector(`#pg-${id} .back .bt`).click(), cid);
      check(tag + " 裏の QR：ほかのところを押すと表にもどる", await p.evaluate(id => !document.querySelector(`#pg-${id} .jc2`).classList.contains("on"), cid));
      await p.evaluate(() => __jt.closeSheet()); await p.click("[data-me]"); await p.waitForTimeout(200); await p.evaluate(() => document.querySelector("#dcard .mark[data-flip]").click());
      check(tag + " 裏の QR：プロフィールの裏も画像になり、長押しでコピー・送る（#me）", await p.waitForFunction(() => { const i = document.querySelector("#dcard .qr img"); return i && /^blob:/.test(i.src); }, null, {timeout: 5000}).then(() => true, () => false) && /長押しでコピー/.test(await p.textContent("#dcard .back")) && !!(await p.$('#dcard [data-shareurl*="#me="]')));
      await p.evaluate(() => __jt.closeSheet());
    }
    if (w === 390) {   // まとめる（きまりの版6）：招待と同じ形（QR を読んで長押し）・鍵をなくしたとき
      await p.evaluate(() => { const o = document.querySelector("#over [data-overclose]"); if (o) o.click(); __jt.closeSheet(); __jt.home(); });
      const PK = await p.evaluate(() => ({A: __jt.P.kenji.pk, B: __jt.P.farmer.pk, C: __jt.P.haru.pk, D: __jt.P.sound.pk, E: __jt.P.yuzu.pk}));
      const b0 = await p.evaluate(k => [__jt.S.users[k.B].bal, __jt.S.users[k.C].bal], PK);
      await p.evaluate(k => { __jt.me = k.B; __jt.mergeQrSheet(); }, PK); await p.waitForTimeout(200);
      const ml = await p.getAttribute("#over [data-copy]", "data-copy");
      check(tag + " まとめる：QR とリンク（招待と同じ形）", /#merge=/.test(ml) && !!(await p.$("#over .qrbox svg")));
      await p.evaluate(([k, l]) => { __jt.closeSheet(); document.querySelector("#over [data-overclose]").click(); __jt.me = k.C; __jt.link("merge", l.split("#merge=")[1]); }, [PK, ml]); await p.waitForTimeout(200);
      check(tag + " まとめる：もう一方で開くと、だれ→だれ・まとめたあとの jeni・取り消せない・長押し", (await p.$$("#over .askwho .wt")).length === 2 && (await p.textContent("#over")).includes((b0[0] + b0[1] - 1000).toLocaleString("ja-JP")) && /取り消せません/.test(await p.textContent("#over")));
      await lp('#over [data-lp="merge"]'); await p.waitForTimeout(300);
      check(tag + " まとめる：長押しで、すぐまとまる（✓ まとめました・jeni は合わせて1000引く・総量は参加人数×1000）", /✓ まとめました/.test(await p.textContent("#over")) && await p.evaluate(([k, b0]) => __jt.S.users[k.C].merged === k.B && __jt.S.users[k.B].bal === b0[0] + b0[1] - 1000, [PK, b0]) && await total());
      await p.evaluate(() => document.querySelector("#over [data-overclose]").click()); await p.waitForTimeout(150);
      check(tag + " まとめる：まとめた側の一覧に「ここではもう使えません」", /ここではもう使えません/.test(await p.textContent("#home")));
      check(tag + " まとめる：同じ QR は二度使えない", await p.evaluate(([k, l]) => { __jt.me = k.D; __jt.link("merge", l.split("#merge=")[1]); return true; }, [PK, ml]) && await (async () => { if (await p.$('#over [data-lp="merge"]')) await lp('#over [data-lp="merge"]'); return p.evaluate(k => !__jt.S.users[k.D].merged, PK); })());
      // 鍵をなくした：SoundArchitect（Farmer が招待）を、まだ参加していない「ゆず」へ
      await p.evaluate(k => { const o = document.querySelector("#over [data-overclose]"); if (o) o.click(); __jt.me = k.E; __jt.mergeQrSheet(); document.querySelector("#over details").open = true; }, PK); await p.waitForTimeout(150);
      await p.fill("#mg-q", "Sound"); await p.waitForTimeout(150); await p.click(`#mg-r [data-moveask="${PK.D}"]`); await p.waitForTimeout(150);
      const vl = await p.getAttribute("#mg-r [data-copy]", "data-copy");
      check(tag + " 鍵をなくした：前のアカウントを名前で探し、招待した人に送るリンクが出る", vl.endsWith(`#movevouch=${PK.D}.${PK.E}`) && /Farmer_S さんに送る/.test(await p.textContent("#mg-r")));
      await p.evaluate(k => { document.querySelector("#over [data-overclose]").click(); __jt.me = k.A; __jt.link("movevouch", k.D + "." + k.E); }, PK); await p.waitForTimeout(200);
      check(tag + " 鍵をなくした：招待した人でなければ認められない", !(await p.$('#over [data-lp="movevouch"]')));
      await p.evaluate(k => { __jt.me = k.B; __jt.link("movevouch", k.D + "." + k.E); }, PK); await p.waitForTimeout(200);
      check(tag + " 鍵をなくした：招待した人には、だれ→だれ・会うか電話で確かめてから・7日・長押し", (await p.$$("#over .askwho .wt")).length === 2 && /本人だと確かめてから/.test(await p.textContent("#over")) && /7日/.test(await p.textContent("#over")));
      await lp('#over [data-lp="movevouch"]'); await p.waitForTimeout(300);
      check(tag + " 鍵をなくした：認めると ✓ 認めました（すぐには移らない）", /✓ 認めました/.test(await p.textContent("#over")) && await p.evaluate(k => !__jt.S.users[k.D].merged && __jt.S.pending.some(x => x.from === k.D && x.due), PK));
      await p.evaluate(k => { document.querySelector("#over [data-overclose]").click(); __jt.me = k.D; __jt.home(); }, PK); await p.waitForTimeout(150);
      check(tag + " 鍵をなくした：移される側には「身に覚えがなければ」と取り消し", /身に覚えがなければ/.test(await p.textContent("#home")) && !!(await p.$("#home [data-stay]")));
      await p.click("#home [data-stay]"); await p.waitForTimeout(150);
      check(tag + " 鍵をなくした：取り消すと、移らない", await p.evaluate(k => !__jt.S.pending.some(x => x.from === k.D) && !__jt.S.users[k.D].merged, PK) && await total());
      await p.evaluate(() => { __jt.me = __jt.P.kenji.pk; __jt.closeSheet(); __jt.home(); });
    }
    check(tag + " エラーなし", errs.length === 0); if (errs.length) console.log(errs);
    await p.close();
  }
  await recDump(); console.log(ok, "OK", ng, "NG"); await b.close(); srv.close(); process.exit(ng ? 1 : 0);
})();
