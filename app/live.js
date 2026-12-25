// つなぐ版の土台：かぎ（この端末の中だけ）・中継（Nostr のリレー）への読み書き・封（2人だけ／輪だけが読める暗号）。
// 運営のサーバーはない。出来事は署名して、だれでも立てられる複数の中継に置き、この端末にも写しを持つ。
"use strict";
(function (root) {
  const Sig = root.Sig, Seal = root.Seal;
  const Rules = () => root.JeniRules;   // きまりはあとで読み込まれる
  const TAG = "jeni-trial-1";
  // 出来事の種類：決まり（だれでも読める）・カードの中身（画像など）・2人だけの会話・通話のつなぎ・輪のかぎ
  const K = {rule: 7740, media: 7741, dm: 7742, call: 7743, ckey: 7744, kbak: 7745};   // kbak：パスキーで封をした鍵の控え（本人のパスキーでしか開けない）
  const RELAYS = ["wss://jenikai.app/relay", "wss://relay.damus.io", "wss://nos.lol", "wss://relay.primal.net", "wss://relay.nostr.band"];   // いちばん前は jeni 専用の中継（relay/）。ほかは、だれかが立てている中継
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  };
  const now = () => Math.floor(Date.now() / 1000);
  let me = null;                                 // {sk, pk}：開いているあいだだけ、この画面の中に持つ（端末には封をして置く）
  let events = store.get("jeni.ev", []);         // 受け取った・出した出来事（署名を確かめたもの）
  let outbox = store.get("jeni.outbox", []);     // まだ中継に届けていない出来事
  let fin = store.get("jeni.outfin", {});        // 出来事ごとに、返事（受け取った 1／受け取れない 0）をくれた中継。全部の中継に届けるまで outbox に残す
  const known = new Set(events.map(e => e.id));
  const FORGOT = new Set(store.get("jeni.forgot", []));   // 中継に「消して」と頼んだもの。もう一度届いても、しまわない・出し直さない
  let onChange = () => {}, lastAt = 0;
  const sockets = [];

  function save() {
    // 画像の多い出来事が端末の置き場をあふれさせないよう、古い順に削っていく（決まりの出来事は残す）
    for (let i = 0; i < 20 && !store.set("jeni.ev", events); i++) {
      let j = -1; for (let k = 0; k < events.length; k++) if (events[k].kind === K.media && (j < 0 || events[k].created_at < events[j].created_at)) j = k;   // いちばん古いものから
      if (j < 0) break; events.splice(j, 1);
    }
  }
  function add(ev) { if (known.has(ev.id) || FORGOT.has(ev.id)) return false; known.add(ev.id); events.push(ev); save(); return true; }
  let t0; const changed = () => { clearTimeout(t0); t0 = setTimeout(() => onChange(), 120); };

  // 受け取る出来事の形を先に確かめる（番号・署名の形、大きさ、付け札の数）。形の合わないもの・大きすぎるものは読まない
  const H64 = /^[0-9a-f]{64}$/, H128 = /^[0-9a-f]{128}$/, MAXC = 500000, MAXRULE = 20000;
  const shapeOk = ev => H64.test(ev.id) && H64.test(ev.pubkey) && H128.test(ev.sig || "") && Number.isInteger(ev.created_at) && ev.created_at > 0 &&
    typeof ev.content === "string" && ev.content.length <= (ev.kind === K.rule ? MAXRULE : MAXC) && ev.tags.length <= 10 && ev.tags.every(t => Array.isArray(t) && t.length <= 4 && t.every(x => typeof x === "string" && x.length <= 200));
  const ours = ev => ev && typeof ev === "object" && Object.values(K).includes(ev.kind) && Array.isArray(ev.tags) && shapeOk(ev) && ev.tags.some(t => t[0] === "t" && t[1] === TAG);
  // 大量に送りつけられても端末があふれないように：参加していない人の出来事は、1人40件・全部で3000件まで。
  // 数えるのは、中継から昔の出来事を読み終えてから（読み終える前は、だれが参加しているかがまだ分からないため）
  let members = null; const stranger = Object.create(null); let strangers = 0;
  function setMembers(list) { members = new Set(list); for (const k in stranger) delete stranger[k]; strangers = 0;
    for (const e of events) if (!members.has(e.pubkey) && !(me && e.pubkey === me.pk)) { stranger[e.pubkey] = (stranger[e.pubkey] || 0) + 1; strangers++; } }
  async function accept(ev) {
    if (!ours(ev) || known.has(ev.id)) return;
    const outsider = members && synced() && !members.has(ev.pubkey) && !(me && ev.pubkey === me.pk);
    if (outsider && ((stranger[ev.pubkey] || 0) >= 40 || strangers >= 3000)) return;
    if (!(await Sig.verifyEvent(ev))) return;
    if (add(ev)) { if (outsider) { stranger[ev.pubkey] = (stranger[ev.pubkey] || 0) + 1; strangers++; } changed(); }
  }

  // QRで手渡された、ほかの人の署名つきの出来事を受け取る（署名を確かめてから）。
  // 中継より先に届いても記録でき、中継にも流す（相手の電波がなくても、こちらがつながったときに届く）
  async function ingest(ev) {
    if (!ours(ev)) return false;
    if (known.has(ev.id)) return true;
    if (!(await Sig.verifyEvent(ev))) return false;
    if (add(ev)) { changed(); outbox.push(ev); store.set("jeni.outbox", outbox); flush(); }
    return true;
  }
  // 自分の出来事の署名ができあがるのを待つ（QRに入れるため）
  async function signed(ev) { for (let i = 0; i < 150 && ev && !ev.sig; i++) await new Promise(r => setTimeout(r, 20)); return !!(ev && ev.sig); }

  // ---- かぎ ----
  // 端末の中の鍵にも封をする：この端末の中だけで使え、外へ取り出せない「端末専用のかぎ」（IndexedDB に置く）で封じてから保存する。
  // ファイルの写しや端末のバックアップから鍵を抜かれない。開くたびの操作は増えない。
  // 封ができない端末（IndexedDB が使えないなど）では、今までどおりに置く（鍵をなくさないことを優先する）
  const pkOf = sk => Sig.hex(Sig.pubkey(Sig.unhex(sk)));
  const DB = "jeni-keys", ST = "k";
  function idb(mode, fn) {
    return new Promise((res, rej) => { let r; try { r = indexedDB.open(DB, 1); } catch (e) { return rej(e); }
      r.onupgradeneeded = () => r.result.createObjectStore(ST);
      r.onerror = () => rej(r.error);
      r.onsuccess = () => { const db = r.result; try { const tx = db.transaction(ST, mode), q = fn(tx.objectStore(ST)); tx.oncomplete = () => { db.close(); res(q && q.result); }; tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); }; } catch (e) { db.close(); rej(e); } }; });
  }
  const devGet = () => idb("readonly", s => s.get("dev"));
  async function devKey() {   // 端末専用のかぎ（取り出せない形で作る）
    const k = await devGet(); if (k) return k;
    const n = await crypto.subtle.generateKey({name: "AES-GCM", length: 256}, false, ["encrypt", "decrypt"]);
    await idb("readwrite", s => s.put(n, "dev")); return n;
  }
  const b64 = u => btoa(String.fromCharCode(...u)), ub64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
  async function unwrap(w) {
    const k = await devGet(); if (!k) throw new Error("nokey");
    const sk = Sig.hex(new Uint8Array(await crypto.subtle.decrypt({name: "AES-GCM", iv: ub64(w.iv), additionalData: new TextEncoder().encode("jeni-me:" + w.pk)}, k, ub64(w.ct))));
    if (pkOf(sk) !== w.pk) throw new Error("mismatch"); return sk;
  }
  let sealing = Promise.resolve();
  function keep(m) {   // まず今までどおり置き（消えないように）、すぐ封をして置き直す。封は、開けて同じ鍵に戻ることを確かめてから
    store.set("jeni.me", m);
    sealing = sealing.then(async () => {
      try { if (!root.indexedDB || !crypto.subtle) return;
        const k = await devKey(), iv = crypto.getRandomValues(new Uint8Array(12));
        const ct = new Uint8Array(await crypto.subtle.encrypt({name: "AES-GCM", iv, additionalData: new TextEncoder().encode("jeni-me:" + m.pk)}, k, Sig.unhex(m.sk)));
        const w = {v: 1, pk: m.pk, iv: b64(iv), ct: b64(ct)};
        if (await unwrap(w) !== m.sk) return;            // 開けて戻らなければ、封はしない
        if (!me || me.pk !== m.pk) return;               // そのあいだに別の鍵に変わっていたら、何もしない
        store.set("jeni.me", w);
      } catch (e) {}
    });
    return sealing;
  }
  let LOCKED = null;   // 封はあるのに、端末専用のかぎが見つからない（パスキーの控えから戻す）
  // 開いたとき：封をした鍵を開ける。古い形（封なし）なら、封をして置き直す
  const ready = (async () => {
    const w = store.get("jeni.me", null); if (!w) return;
    if (w.sk && /^[0-9a-f]{64}$/.test(w.sk)) { try { me = {sk: w.sk, pk: pkOf(w.sk)}; } catch (e) { return; } await keep(me); return; }
    if (w.ct && w.pk) { try { me = {sk: await unwrap(w), pk: w.pk}; } catch (e) { me = null; LOCKED = w.pk; } }
  })();
  function newMe() { const sk = Sig.newKey(); me = {sk, pk: pkOf(sk)}; LOCKED = null; keep(me); return me; }
  function importKey(sk) {
    sk = String(sk || "").trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(sk)) return null;
    try { me = {sk, pk: pkOf(sk)}; } catch (e) { return null; }
    LOCKED = null; keep(me); return me;
  }

  // ---- 出す：番号（イベントID）はその場で決まる。署名してから中継へ ----
  function publish(kind, content, tags = []) {
    if (!me) return null;
    if (kind === K.rule && content && typeof content === "object") content = {...content, n: nextN()};   // 自分の記録の通し番号（版5）
    const at = Math.max(now(), lastAt + 1); lastAt = at;
    const ev = {kind, created_at: at, tags: [["t", TAG], ...tags], content: typeof content === "string" ? content : JSON.stringify(content), pubkey: me.pk};
    ev.id = Rules().sha256hex(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]));
    add(ev);
    (async () => {
      ev.sig = Sig.hex(await Sig.sign(Sig.unhex(ev.id), Sig.unhex(me.sk), crypto.getRandomValues(new Uint8Array(32))));
      save(); outbox.push(ev); store.set("jeni.outbox", outbox); flush();
    })();
    return ev;
  }
  // 消す：自分の出したもののうち、消しても何も壊れないものだけ（通話のつなぎ・会話・前のプロフィールの画像）。中継に「消して」（NIP-09）と頼み、この端末からも外す。
  // 決まりの出来事（番号つき）は、1つでも抜けるとその人のあとの出来事が数えられなくなるので、けっして消さない。カードの中身も、見せたものを後から消せないよう消さない
  function forget(ids) {
    if (!me || !Array.isArray(ids)) return 0;
    const del = new Map();
    for (const id of ids) { if (typeof id !== "string" || FORGOT.has(id) || del.has(id)) continue; const e = events.find(x => x.id === id); if (!e || e.pubkey !== me.pk) continue;
      let ok = e.kind === K.call || e.kind === K.dm;
      if (e.kind === K.media) { try { ok = JSON.parse(e.content).profile === true; } catch (x) { ok = false; } }
      if (ok) del.set(id, e.kind); }
    if (!del.size) return 0;
    const all = [...del.keys()];
    for (let i = 0; i < all.length; i += 50) { const part = all.slice(i, i + 50), kinds = [...new Set(part.map(id => del.get(id)))];
      const at = Math.max(now(), lastAt + 1); lastAt = at;
      const ev = {kind: 5, created_at: at, tags: [...part.map(id => ["e", id]), ...kinds.map(k => ["k", String(k)])], content: "", pubkey: me.pk};
      ev.id = Rules().sha256hex(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]));
      (async () => { ev.sig = Sig.hex(await Sig.sign(Sig.unhex(ev.id), Sig.unhex(me.sk), crypto.getRandomValues(new Uint8Array(32)))); outbox.push(ev); store.set("jeni.outbox", outbox); flush(); })(); }
    for (const id of all) FORGOT.add(id); store.set("jeni.forgot", [...FORGOT].slice(-3000));
    events = events.filter(e => !del.has(e.id)); outbox = outbox.filter(e => !del.has(e.id)); store.set("jeni.outbox", outbox); save(); changed();
    return del.size;
  }
  // 次の通し番号：自分の出来事（決まり）で使った番号のいちばん大きいもの＋1。別の端末で出した分も、届いていれば数える
  let lastN = 0, lastNpk = "";
  function nextN() {
    if (lastNpk !== me.pk) { lastN = 0; lastNpk = me.pk; }
    for (const e of events) if (e.kind === K.rule && e.pubkey === me.pk) { try { const n = JSON.parse(e.content).n; if (Number.isInteger(n) && n > lastN) lastN = n; } catch (x) {} }
    return ++lastN;
  }
  // 置き場（Blossom）に見せる許可など、中継には出さない署名
  async function sign(kind, content, tags = []) {
    if (!me) throw new Error("鍵がありません");
    const ev = {kind, created_at: now(), tags, content: String(content), pubkey: me.pk};
    ev.id = Rules().sha256hex(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]));
    ev.sig = Sig.hex(await Sig.sign(Sig.unhex(ev.id), Sig.unhex(me.sk), crypto.getRandomValues(new Uint8Array(32))));
    return ev;
  }
  // 中継ごとに届ける：そのときつながっていなかった中継にも、つながったときに送る（前は、そのときつながっていた中継にしか届かなかった）
  function flush() {
    if (root.navigator && root.navigator.onLine === false) return;   // つながっていないあいだは控えておく
    for (const s of sockets) { if (s.readyState !== 1) continue; s._sent = s._sent || new Set();
      for (const ev of outbox) if (ev.sig && !s._sent.has(ev.id) && !(fin[ev.id] && s._url in fin[ev.id])) { try { s.send(JSON.stringify(["EVENT", ev])); s._sent.add(ev.id); } catch (e) {} } }
    prune();
  }
  // 届け終わったものを outbox から外す：全部の中継が返事をした／どこかが受け取って2日たった（止まっている中継を待ち続けない）／30日たった
  function prune() {
    const t = now(), n0 = outbox.length;
    outbox = outbox.filter(ev => { if (!ev.sig) return true; const f = fin[ev.id] = fin[ev.id] || {_q: t}, got = RELAYS.some(u => f[u] === 1), age = t - (f._q || t);   // _q：届けはじめた時刻
      return !(RELAYS.every(u => u in f) || (got && age > 2 * 86400) || age > 30 * 86400); });
    const live = new Set(outbox.map(e => e.id)); for (const id in fin) if (!live.has(id)) delete fin[id];
    if (outbox.length !== n0) store.set("jeni.outbox", outbox); store.set("jeni.outfin", fin);
  }
  // 「送っています（n）」の n は、まだどの中継にも受け取られていないものだけ（ほかの中継へ届けている途中のものは出さない）
  function answered(ws, d) {   // 中継の返事 ["OK", 番号, 受け取ったか, 理由]
    const id = d[1]; if (typeof id !== "string" || !outbox.some(e => e.id === id)) return;
    if (d[2] !== true && /^(rate-limited|error|auth-required)/.test(String(d[3] || ""))) { ws._sent && ws._sent.delete(id); clearTimeout(ws._retry); ws._retry = setTimeout(flush, 30000); return; }   // 混んでいる・一時的な失敗は、あとで送り直す
    (fin[id] = fin[id] || {_q: now()})[ws._url] = d[2] === true ? 1 : 0; prune();
  }

  // ---- 中継につなぐ（古い出来事もさかのぼって全部読む） ----
  function connectOne(url, wait) {
    let ws; try { ws = new WebSocket(url); } catch (e) { return; } ws._url = url;
    const flt = {kinds: Object.values(K), "#t": [TAG]}, pg = {oldest: Infinity, got: 0, page: 0}; ws._done = false;
    ws.onopen = () => { ws.send(JSON.stringify(["REQ", "j", {...flt, limit: 500}])); flush(); changed(); };
    ws.onmessage = m => { try { const d = JSON.parse(m.data);
      if (d[0] === "OK") return answered(ws, d);
      if (d[0] === "EVENT") { pg.got++; if (d[2] && d[2].created_at < pg.oldest) pg.oldest = d[2].created_at; accept(d[2]); }
      if (d[0] === "EOSE" && pg.got >= 500 && pg.page < 60) { pg.page++; pg.got = 0; ws.send(JSON.stringify(["REQ", "j" + pg.page, {...flt, until: pg.oldest - 1, limit: 500}])); }
      else if (d[0] === "EOSE") ws._done = true;
    } catch (e) {} };
    ws.onclose = () => { const i = sockets.indexOf(ws); if (i >= 0) sockets.splice(i, 1); changed(); setTimeout(() => connectOne(url, Math.min((wait || 2000) * 2, 60000)), wait || 2000); };
    ws.onerror = () => {};
    sockets.push(ws);
  }
  try { root.addEventListener && root.addEventListener("online", () => { for (const s of sockets.slice()) try { s.close(); } catch (e) {} }); } catch (e) {}
  function start(cb) {
    onChange = cb || onChange;
    for (const e of events) if (e.pubkey === (me && me.pk)) lastAt = Math.max(lastAt, e.created_at);
    reoffer();
    if ("WebSocket" in root) for (const u of RELAYS) connectOne(u, 2000);
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
  }
  // 1日に1回、自分の新しい出来事（3日以内・100件まで）と、いまのプロフィールの画像を、もう一度どの中継にも届ける。
  // 前の版では、出したときにつながっていなかった中継には届かなかったので、その取りこぼしをうめる（中継は同じものを二重にはしまわない）
  function reoffer() {
    if (!me || now() - store.get("jeni.reoffer", 0) < 86400) return; store.set("jeni.reoffer", now());
    const mine = events.filter(e => e.pubkey === me.pk && e.sig).sort((a, b) => b.created_at - a.created_at), pick = new Map();
    for (const e of mine.filter(e => e.created_at > now() - 3 * 86400).slice(0, 100)) pick.set(e.id, e);
    const prof = {}; for (const e of mine) if (e.kind === K.media) { try { const m = JSON.parse(e.content); if (m.profile) for (const k of ["pic", "bg"]) if (m[k] !== undefined && !prof[k]) { prof[k] = 1; pick.set(e.id, e); } } catch (x) {} }
    const have = new Set(outbox.map(e => e.id)); for (const e of pick.values()) if (!have.has(e.id)) outbox.push(e);
    store.set("jeni.outbox", outbox);
  }
  const online = () => sockets.some(s => s.readyState === 1);
  function synced() { const os = sockets.filter(s => s.readyState === 1); return os.length > 0 && os.every(s => s._done); }

  // ---- 封：2人のかぎ（ECDH）・輪のかぎ ----
  const pairBytes = pk => Seal.pairKey(me.sk, pk);
  const sealTo = async (pk, obj, ad) => Seal.seal(await pairBytes(pk), obj, ad);
  const openFrom = async (pk, str, ad) => { try { return await Seal.open(await pairBytes(pk), str, ad); } catch (e) { return null; } };
  // 宛先の印：2人だけが計算できる（送る人ごとに違う）。中継や外からは、だれ宛てか・だれとだれが話しているかが分からない
  const pairTag = async (pk, from) => Sig.hex(await Sig.sha(new Uint8Array([...new TextEncoder().encode("jeni/to:" + from + ":"), ...(await pairBytes(pk))])));
  const sealWith = (keyHex, obj, ad) => Seal.seal(Sig.unhex(keyHex), obj, ad);
  const openWith = (keyHex, str, ad) => Seal.open(Sig.unhex(keyHex), str, ad);

  // ---- パスキー（Face ID・指紋など）で鍵を守る ----
  // パスキーは iCloud キーチェーン・Google パスワード マネージャーなどに入り、機種を変えても同じ人のまま使える。
  // パスキーの「PRF」でこの人だけの秘密を取り出し、それで鍵に封をして中継に置く。パスキーがないと、だれにも開けない
  const SALT = new TextEncoder().encode("jeni/kbak/1");
  const b64u = u8 => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const ub64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  async function prfKey(prf) {
    const base = await crypto.subtle.importKey("raw", prf, "HKDF", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({name: "HKDF", hash: "SHA-256", salt: SALT, info: new TextEncoder().encode("key")}, base, {name: "AES-GCM", length: 256}, false, ["encrypt", "decrypt"]);
  }
  const passkeyOK = () => !!(root.PublicKeyCredential && navigator.credentials && root.isSecureContext);
  async function prfGet(allow) {
    const cred = await navigator.credentials.get({publicKey: {challenge: crypto.getRandomValues(new Uint8Array(32)), rpId: location.hostname, userVerification: "required",
      allowCredentials: allow ? [{type: "public-key", id: allow}] : [], extensions: {prf: {eval: {first: SALT}}}}});
    const r = cred.getClientExtensionResults().prf; const out = r && r.results && r.results.first;
    return {cred, prf: out ? new Uint8Array(out) : null};
  }
  async function passkeySave(name) {
    if (!me) throw new Error("鍵がありません");
    if (!passkeyOK()) throw new Error("この端末・ブラウザはパスキーに対応していません");
    const cred = await navigator.credentials.create({publicKey: {rp: {name: "jeni", id: location.hostname}, challenge: crypto.getRandomValues(new Uint8Array(32)),
      user: {id: Sig.unhex(me.pk), name: "jeni・" + (name || me.pk.slice(0, 8)), displayName: "jeni・" + (name || me.pk.slice(0, 8))},
      pubKeyCredParams: [{type: "public-key", alg: -7}, {type: "public-key", alg: -257}],
      authenticatorSelection: {residentKey: "required", requireResidentKey: true, userVerification: "required"}, extensions: {prf: {eval: {first: SALT}}}}});
    const ex = cred.getClientExtensionResults().prf || {};
    let prf = ex.results && ex.results.first ? new Uint8Array(ex.results.first) : null;
    if (!prf) { if (ex.enabled === false) throw new Error("このパスキーでは鍵を守れません（この端末は未対応）"); prf = (await prfGet(new Uint8Array(cred.rawId))).prf; }
    if (!prf) throw new Error("このパスキーでは鍵を守れません（この端末は未対応）");
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({name: "AES-GCM", iv}, await prfKey(prf), Sig.unhex(me.sk)));
    const blob = {v: 1, iv: b64u(iv), ct: b64u(ct)};
    store.set("jeni.kbak", blob); publish(K.kbak, blob); return true;
  }
  // 中継から自分の控え（封）を探す。見つからなければ、この端末の写しを置き直す（無料の中継は古いものを消すことがあるので）
  const myBackup = pk => events.filter(e => e.kind === K.kbak && e.pubkey === pk).sort((a, b) => b.created_at - a.created_at)[0];
  function backupKeep() { const b = store.get("jeni.kbak", null); if (me && b && !myBackup(me.pk) && online()) publish(K.kbak, b); }
  async function passkeyRestore(wait = 8000) {
    if (!passkeyOK()) throw new Error("この端末・ブラウザはパスキーに対応していません");
    const {cred, prf} = await prfGet(null);
    if (!prf) throw new Error("このパスキーでは戻せません（この端末は未対応）");
    const pk = Sig.hex(new Uint8Array(cred.response.userHandle));
    if (!/^[0-9a-f]{64}$/.test(pk)) throw new Error("jeni のパスキーではありません");
    const t0 = Date.now(); let ev; while (!(ev = myBackup(pk)) && Date.now() - t0 < wait) await new Promise(r => setTimeout(r, 300));
    if (!ev) throw new Error("控えが中継に見つかりません（つながる場所で、もう一度）");
    const b = JSON.parse(ev.content);
    const sk = Sig.hex(new Uint8Array(await crypto.subtle.decrypt({name: "AES-GCM", iv: ub64u(b.iv)}, await prfKey(prf), ub64u(b.ct))));
    if (pkOf(sk) !== pk) throw new Error("鍵が合いません");
    me = {sk, pk}; LOCKED = null; keep(me); store.set("jeni.kbak", b); return me;
  }

  root.JeniLive = {
    K, TAG, RELAYS, store, now, ready, get locked() { return LOCKED; }, get sealed() { const w = store.get("jeni.me", null); return !!(w && w.ct && !w.sk); },
    get me() { return me; }, newMe, importKey,
    get events() { return events; }, get pending() { return outbox.filter(e => !(fin[e.id] && RELAYS.some(u => fin[e.id][u] === 1))).length; }, publish, sign, start, online, synced, flush, setMembers, ingest, signed, forget,
    passkeyOK, passkeySave, passkeyRestore, backupKeep,
    sealTo, openFrom, pairTag, sealWith, openWith, randHex: n => Sig.hex(crypto.getRandomValues(new Uint8Array(n))),
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
