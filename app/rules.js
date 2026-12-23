// jeni の決まり（試験版）。署名つきの出来事（イベント）の並びから、だれが計算しても同じ状態になる。
// 運営もサーバーもいない。決まりに合わない出来事は、どの画面でも同じように無視される。
//
// jeni の5つのきまり
//  1 はじまり：認められて参加すると、決まった量の jeni が届く（jeni が新しく生まれるのはここだけ）
//  2 持つ　　：持つと、カードに書かれたものを受け取れる。作った人から持つと、値段の分の jeni が作った人へ。値段はずっと変わらない
//             （デジタルは元のデータを何度でも。現物はそのものを1回。受け取るとなくなるものは「使った」になる）
//  3 譲る　　：数に限りのあるカードは、持っている人から同じ値段で譲り受ける。jeni は手放した人へ
//  4 投げ銭　：半分は作った人へ、半分は持っている人へ（枚数に応じて）。受け取るとなくなるもの（数に限りのあるカード）と、お店・会社や団体は全額が作った人へ。
//             プロジェクトは、半分を自分のカードをつないで育てた人で等しく分ける（版2から）
//  5 上限　　：同じカードは3枚まで（無料のカードは1枚まで）。使うか贈ると、また持てる
//  （版6）まとめる：同じ人のアカウントが2つできてしまったら、1つにまとめられる。参加の jeni は1回分だけ残る
"use strict";
(function (root) {
  const R = {
    version: 6,         // きまりの版（2：プロジェクトへの投げ銭の半分は、自分のカードをつないだ人へ。3：1人が認められるのは10人まで）。出来事には {v: 版} を付ける。版のない出来事は 1 とみなす。知らない（新しすぎる）版は読まない
    start: 1000,        // 参加したときに届く jeni（配る量は使われ方を見て変わることがある。変わるときも全員に同じきまり）
    vouchMax: 10,       // 1人が認められる人数のいちばん多いとき（はじまりの人と、その人が認めた人）
    vouchBy: [10, 10, 10, 5, 3],   // はじまりの人から何段目か（0＝はじまりの人）で、認められる人数（版4から。近い2段は多く、3次は5人、4次から3人）。版3は全員10人、版2までは3人
    capPaid: 3,         // 同じカードを持てる数
    capFree: 1,         // 無料のカードを持てる数
    priceMax: 1000000,
    tipMax: 1000000,
    sendMax: 1000000,   // jeni を直接贈れる額の上限（1回）
    futureSkew: 600,    // 未来の時刻の出来事は、この秒数より先なら無視する
    saleMax: 600,       // その場で売るカードの QR が使える長さ（秒）の上限
    founders: [],       // 最初の人たち（だれにも認められずに参加できる）。試験のはじめに決める
    flagsToHide: 2,     // 危ないカード・会話を隠すのに要る知らせの数（実績のある別々の人から）
    epMax: 8000, epsMax: 2000,   // つづくの1回の長さ（封をした輪の回も入る長さ）・回の数の上限
    redeemMax: 600,     // 現物を引き換える QR が使える長さ（秒）の上限
    commentMax: 1000,   // 会話の1つの長さ（字）
    commentSealedMax: 6000,   // 輪の会話は封をすると長くなるので、封をしたものはここまで（1000字を封しても入る長さ）
    inviteMax: 7 * 86400,   // 招待のリンク・QR が使える長さ（秒）の上限
    // 版5：自分の記録の通し番号（n）。1人の出来事は 1,2,3… と続けて出す。順番は「番号の順」で決まり、日付をさかのぼっても自分の前の出来事より前には入れない。
    // 同じ番号が2つあれば（二重に出した）、ビットコインに先に刻まれた方だけを数える。同じ日に刻まれた・まだ刻まれていないときは、どちらも数えない。番号が飛んでいたら、その先は届くまで待つ
    chainFrom: 0,       // この時刻（秒）より後の出来事は、通し番号がないと数えない（それより前の、番号のない出来事は前のきまりのまま）
    // 版6：まとめる（引っ越し）。消える側（X）と残る側（Y）
    //  両方の鍵がある：Y が「まとめる QR」（一度きりの番号・7日まで）を出し、X がそれを読んで「Y にまとめる」を出すと、すぐまとまる（招待と同じ形）
    //  X の鍵をなくした：X を招待した人が「X は Y に移る」と認め、Y が受けると、moveWait 秒のあとにまとまる。そのあいだに X の鍵で何か出たら取り消し（本人がいる・なりすましを防ぐ）
    //  まとまると：カード・持っているもの・友達・仲間の輪・会話・招待は Y へ。X は使えなくなる。両方とも参加していたら、jeni は合わせて参加の1回分（start）を引く。
    //  X を招待した人の枠は戻る（Y が参加していなかったときは、Y が X の代わりにそのまま入る）
    moveWait: 7 * 86400,
  };
  R.vmax = u => R.vouchBy[Math.min((u && u.depth) || 0, R.vouchBy.length - 1)];   // いまの版で、その人が認められる人数
  const KINDS = ["rwa", "event", "service", "music", "video", "picture", "text", "app", "series", "shop", "org", "project", "other"];
  // つづく（更新されていく1枚）の印：日記・連載・旅の記録・育てる作る・活動報告
  const MARKS = ["diary", "serial", "travel", "grow", "report", "radio"];
  // つなぐカード：ほかのカードを束ねる。プロジェクトはだれでも自分のカードをつなげる。お店・会社や団体は、作った人だけが自分のカードをつなぐ
  const BUNDLE = ["project", "shop", "org"], OPEN_BUNDLE = ["project"];
  const COUNTED = ["rwa", "event", "service"];   // 数があるもの（持った人に1回）。イベントの定員・サービスの枠もいる
  const AT = ["rwa", "event", "service", "shop"];   // 日時・場所・地図の点（受け取る場所・会場・お店）を持てるもの
  // カードの裏の QR は、いつも「そのカードを開く」だけ（外のリンクや支払いにはしない：にせの画面へ誘う悪用を防ぎ、読んだだけで jeni が動かないように）
  const isHex = (s, n) => typeof s === "string" && new RegExp(`^[0-9a-f]{${n}}$`).test(s);
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const str = (v, n) => typeof v === "string" ? v.slice(0, n) : "";
  // ほかの SNS（表示だけ。お金の計算には使わない）：決まった SNS と、その SNS での名前だけ
  const SNS = ["x", "instagram", "youtube", "tiktok", "facebook", "threads", "note"];
  const cleanLinks = a => { if (!Array.isArray(a)) return []; const seen = new Set(), out = [];
    for (const l of a.slice(0, SNS.length)) if (l && SNS.includes(l.s) && typeof l.h === "string" && /^[A-Za-z0-9._-]{1,40}$/.test(l.h) && !seen.has(l.s)) { seen.add(l.s); out.push({s: l.s, h: l.h}); }
    return out; };

  // 小さな SHA-256（その場で売るときの「一度きりの番号」を確かめるため。計算は同期で、どの画面でも同じ）
  function sha256hex(text) {
    const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
    const bytes = Array.from(new TextEncoder().encode(text)), len = bytes.length * 8;
    bytes.push(0x80); while (bytes.length % 64 !== 56) bytes.push(0);
    for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (len >>> (i * 8)) & 255);
    let h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const r = (x, n) => (x >>> n) | (x << (32 - n));
    for (let o = 0; o < bytes.length; o += 64) {
      const w = new Array(64);
      for (let i = 0; i < 16; i++) w[i] = (bytes[o + i * 4] << 24) | (bytes[o + i * 4 + 1] << 16) | (bytes[o + i * 4 + 2] << 8) | bytes[o + i * 4 + 3];
      for (let i = 16; i < 64; i++) { const s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0; }
      let [a, b, c, d, e, f, g, hh] = h;
      for (let i = 0; i < 64; i++) {
        const t1 = (hh + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h = h.map((v, i) => (v + [a, b, c, d, e, f, g, hh][i]) | 0);
    }
    return h.map(v => (v >>> 0).toString(16).padStart(8, "0")).join("");
  }

  // 並べる：番号のない前の出来事は時刻の順。番号のある出来事は、その人の番号の順に、前の出来事より後ろの時刻（et）を持たせて並べる
  // anchors：出来事の番号（id）→ ビットコインに刻まれた日（小さいほど先）。二重に出したときだけ使う
  const AHEAD = new Set(["card", "profile"]);
  function order(events, now, opt) {
    const from = opt.chainFrom == null ? R.chainFrom : opt.chainFrom, anchors = opt.anchors || null, at = id => anchors && anchors[id] != null ? anchors[id] : Infinity;
    const out = [], legacyLast = Object.create(null), chains = Object.create(null), forks = [], waiting = [];
    for (const e of events) {
      if (!e || !(e.created_at <= now + R.futureSkew)) continue;
      let c; try { c = JSON.parse(e.content); } catch (x) { continue; }
      if (!c || typeof c !== "object") continue;
      if (c.n !== undefined) { if (!Number.isInteger(c.n) || c.n < 1 || c.n > 1e9) continue; const m = chains[e.pubkey] || (chains[e.pubkey] = new Map()); const l = m.get(c.n) || []; if (!l.some(x => x.e.id === e.id)) l.push({e, c}); m.set(c.n, l); continue; }
      if (e.created_at >= from) continue;   // 番号のない新しい出来事は数えない
      if (opt.legacy && !opt.legacy.has(e.id)) continue;   // 切り替えたときに控えた（刻んだ）前の出来事だけ。あとから古い時刻で足したものは数えない
      out.push({e, c, et: e.created_at}); legacyLast[e.pubkey] = Math.max(legacyLast[e.pubkey] || -Infinity, e.created_at);
    }
    for (const pk of Object.keys(chains)) {
      const m = chains[pk]; let prev = legacyLast[pk] == null ? -Infinity : legacyLast[pk], n = 1;
      for (; m.has(n); n++) {
        let l = m.get(n), pick = l[0];
        if (l.length > 1) {   // 同じ番号が2つ以上：先に刻まれた1つだけ。並んだら（同じ日・まだ）どれも数えない
          l = l.slice().sort((a, b) => at(a.e.id) - at(b.e.id) || (a.e.id < b.e.id ? -1 : 1));
          pick = at(l[0].e.id) < at(l[1].e.id) ? l[0] : null;
          forks.push({pk, n, ids: l.map(x => x.e.id), kept: pick ? pick.e.id : null});
        }
        if (!pick) continue;
        const et = Math.max(pick.e.created_at, prev + 0.001); prev = et; out.push({...pick, et});
      }
      // 番号が飛んでいる：前の番号が届くまで待つ。ただし jeni が動かない出来事（カードを作る・名前）は先に数えてよい（その場で売る QR だけでカードが分かるように）。
      // 前の番号が届けば、番号の順に数え直す。jeni が動く出来事は、前がそろうまで数えない（飛ばした番号を後から差しこんで、受け取った人の jeni を消せないように）
      for (const k of [...m.keys()].sort((x, y) => x - y)) if (k > n) {
        waiting.push({pk, n: k, missing: n}); const l = m.get(k);
        if (l.length === 1 && AHEAD.has(l[0].c.t)) { const et = Math.max(l[0].e.created_at, prev + 0.001); prev = et; out.push({...l[0], et}); }
      }
    }
    out.sort((a, b) => a.et - b.et || (a.e.id < b.e.id ? -1 : 1));
    return {list: out, forks, waiting, from};
  }

  function reduce(events, now, opt = {}) {
    const founders = new Set(opt.founders || R.founders);
    const ord = order(events, now, opt);
    // 名前の付いた表は、ふつうの物の性質を持たない形で作る（"__proto__" などの番号を送り込まれても、表そのものが書き換わらないように）
    const S = {users: Object.create(null), cards: Object.create(null), circles: Object.create(null), comments: Object.create(null), log: [], genesis: null, sends: [], sealed: [], forks: ord.forks, waiting: ord.waiting};
    const U = pk => S.users[pk] || (S.users[pk] = {pk, name: "", member: false, bal: 0, vouchedBy: null, vouched: [], joinedAt: null, deals: 0, friends: [], invites: []});
    // 実績：持った・持たれた・譲った・譲られたことが1回でもある人（知らせを出せるのはこの人たち）
    const trusted = pk => S.users[pk] && S.users[pk].member && S.users[pk].deals >= 1;
    // 隠れるのは、おたがいに無関係な人（同じ人に招待された同士・招待した／された同士でない）が flagsToHide 人そろったとき（版5。身内2人で隠せないように）
    const apart = (a, b) => { const ua = U(a), ub = U(b); return a !== b && ua.vouchedBy !== b && ub.vouchedBy !== a && !(ua.vouchedBy && ua.vouchedBy === ub.vouchedBy); };
    const enough = fl => { const pick = []; for (const pk of fl) if (pick.every(x => apart(x, pk))) pick.push(pk); return pick.length >= R.flagsToHide; };
    const flagsOf = (o, pk, t) => { o.flags = o.flags || []; if (o.flags.includes(pk)) return false; o.flags.push(pk); if (t >= ord.from ? enough(o.flags) : o.flags.length >= R.flagsToHide) o.hidden = true; return true; };   // 切り替えより前の知らせは、前のきまりのまま
    // カード1枚ずつ（copy）を持ち主ごとに数える。used：使った（受け取った）もの。from：作った人から持ったか、譲り受けたか
    const holdsOf = (c, pk) => c.copies.filter(x => x.owner === pk && !x.used);
    const cap = c => c.price ? R.capPaid : R.capFree;
    // 残り＝作った数から、作った人が渡した数を引いたもの（譲ったり贈ったりしても戻らない。返したときだけ戻る）
    const left = c => c.supply == null ? Infinity : c.supply - c.issued;
    const pay = (from, to, n) => { U(from).bal -= n; U(to).bal += n; };
    const vmaxOf = (u, v) => (v || 1) >= 4 ? R.vouchBy[Math.min(u.depth || 0, R.vouchBy.length - 1)] : (v || 1) === 3 ? 10 : 3;
    const join = (pk, at, by) => { const u = U(pk); u.member = true; u.bal += R.start; u.joinedAt = at; u.vouchedBy = by; u.depth = by ? (U(by).depth || 0) + 1 : 0; };
    const ok = (e, what) => S.log.push({at: e.created_at, id: e.id, by: e.pubkey, what});
    // 版6：まとめる
    S.moves = Object.create(null); S.merged = []; const OKS = Object.create(null), PEND = [];
    const swap = (a, X, Y) => { const o = []; for (const p of a) { const q = p === X ? Y : p; if (!o.includes(q)) o.push(q); } return o; };
    const alias = pk => { for (let i = 0; i < 20 && S.users[pk] && S.users[pk].merged; i++) pk = S.users[pk].merged; return pk; };
    function mergeNow(X, Y, at) {
      const x = U(X), y = U(Y); if (X === Y || x.merged || y.merged) return;
      if (x.member) {
        const both = y.member, inv = x.vouchedBy && S.users[x.vouchedBy];
        if (both) { y.bal += x.bal - R.start; y.deals += x.deals; }
        else Object.assign(y, {member: true, bal: x.bal, joinedAt: x.joinedAt, vouchedBy: x.vouchedBy, depth: x.depth, deals: x.deals});
        if (inv) inv.vouched = both ? inv.vouched.filter(p => p !== X) : swap(inv.vouched, X, Y);   // 間違いで使った招待の枠は戻る
        for (const p of x.vouched) if (S.users[p] && S.users[p].vouchedBy === X) S.users[p].vouchedBy = Y;
        y.vouched = swap([...y.vouched, ...x.vouched], X, Y); y.invites = [...y.invites, ...x.invites];
        y.friends = swap([...y.friends, ...x.friends], X, Y).filter(p => p !== Y);
        for (const u of Object.values(S.users)) if (u !== y && u.friends.includes(X)) u.friends = swap(u.friends, X, Y).filter(p => p !== u.pk);
      }
      for (const c of Object.values(S.cards)) {
        if (c.by === X) c.by = Y;
        for (const cp of c.copies) if (cp.owner === X) cp.owner = Y;
        c.queue = swap(c.queue, X, Y).filter(p => p !== c.by); c.flags = swap(c.flags || [], X, Y);
        for (const it of c.items) if (it.by === X) it.by = Y;
      }
      for (const cm of Object.values(S.comments)) { if (cm.by === X) cm.by = Y; cm.flags = swap(cm.flags || [], X, Y); }
      for (const ci of Object.values(S.circles)) { if (ci.by === X) ci.by = Y; ci.members = swap(ci.members, X, Y); }
      if (!y.name) y.name = x.name;
      Object.assign(x, {member: false, bal: 0, merged: Y, vouched: [], invites: [], friends: []});
      delete S.moves[X]; S.merged.push({from: X, into: Y, at}); S.log.push({at, id: "merge:" + X, by: X, what: "merge"});
    }
    function tryMerge(X, t) {
      const m = S.moves[X]; if (!m || OKS[m.into + X] == null) return;
      if (m.vby && m.due == null) { m.due = Math.max(m.vat, OKS[m.into + X]) + R.moveWait; PEND.push(X); }
    }
    const due = t => { PEND.sort((a, b) => ((S.moves[a] || {}).due - (S.moves[b] || {}).due) || (a < b ? -1 : 1));
      while (PEND.length) { const X = PEND[0], m = S.moves[X]; if (!m || m.due == null) { PEND.shift(); continue; } if (m.due > t) break; PEND.shift(); mergeNow(X, m.into, m.due); } };

    for (const {e, c, et} of ord.list) {
      if ((c.v !== undefined && !(Number.isInteger(c.v) && c.v >= 1 && c.v <= R.version))) continue;
      const me = U(e.pubkey), t = et;   // 時刻は並べた時刻（自分の前の出来事より前には戻らない）
      due(t);   // 待つ期間が過ぎた引っ越しを先に
      if (me.merged) continue;   // まとめたあとのアカウントの出来事は数えない
      { const m = S.moves[e.pubkey]; if (m && m.vby && t > m.vat) { delete S.moves[e.pubkey]; ok(e, "stay"); } }   // 待っているあいだに本人の鍵が使われた：引っ越しは取り消し
      const v6 = (c.v || 1) >= 6;
      if (v6 && c.t === "stay") continue;
      if (v6 && c.t === "mergeinv") {   // Y（自分）が、まとめる QR を出す（一度きりの番号の要約だけ）
        if (!isHex(c.lock, 64) || !(c.until > t)) continue;
        (me.minv = me.minv || []).push({id: e.id, lock: c.lock, until: Math.min(c.until, t + 7 * 86400), used: ""}); ok(e, "merge-qr"); continue;
      }
      if (v6 && c.t === "merge") {   // X（自分）を Y にまとめる：Y のまとめる QR の番号が合えば、すぐまとまる
        const y = S.users[c.into], x = y && (y.minv || []).find(m => m.id === c.inv);
        if (!isHex(c.into, 64) || c.into === e.pubkey || !y || y.merged || !x || x.used || x.until < t || typeof c.code !== "string" || sha256hex(c.code) !== x.lock) continue;
        x.used = e.pubkey; mergeNow(e.pubkey, c.into, t); continue;
      }
      if (v6 && c.t === "mergeok") {   // Y（自分）が X を受ける（鍵をなくした X を、招待した人に認めてもらうとき）
        if (!isHex(c.from, 64) || c.from === e.pubkey || U(c.from).merged) continue;
        OKS[e.pubkey + c.from] = t; ok(e, "merge-ok"); tryMerge(c.from, t); continue;
      }
      if (v6 && c.t === "movevouch") {   // X を招待した人が、X の鍵をなくして Y に移ることを認める
        const X = c.from, x = S.users[X];
        if (!me.member || !isHex(X, 64) || !isHex(c.into, 64) || !x || !x.member || x.merged || x.vouchedBy !== e.pubkey || c.into === X || c.into === e.pubkey || U(c.into).merged) continue;
        S.moves[X] = {into: c.into, vby: e.pubkey, vat: t}; ok(e, "move-vouch"); tryMerge(X, t); continue;
      }
      // 最初の人たちは、何か出来事を出した時点で参加
      if (!me.member && founders.has(e.pubkey)) join(e.pubkey, t, null);
      // はじまりの人（つなぐ版）：始める人だけが知っている番号（の要約が決まりに書いてある）を最初に出した1人が参加する。だれにも認められずに参加できるのはこの1人だけ
      if (c.t === "genesis") {
        if (!opt.genesis || S.genesis || me.member || typeof c.code !== "string" || sha256hex(c.code) !== opt.genesis) continue;
        S.genesis = e.pubkey; join(e.pubkey, t, null); ok(e, "genesis"); continue;
      }

      if (c.t === "profile") { me.name = str(c.name, 40); me.line = str(c.line, 60); me.links = cleanLinks(c.links); continue; }

      // 1 はじまり：参加している人が、まだの人を認める（はじまりの人から遠いほど少なく：10→10→5→3人）
      const vmax = u => vmaxOf(u, c.v);
      if (c.t === "vouch") {
        if (!me.member || !isHex(c.who, 64) || c.who === e.pubkey || me.vouched.length >= vmax(me)) continue;
        if (U(c.who).member || U(c.who).merged) continue;
        me.vouched.push(c.who); join(c.who, t, e.pubkey); ok(e, "vouch"); continue;
      }

      // 招待：参加している人が、一度きりの番号（の要約）と期限を出す。リンクや QR で番号を受け取った人が「参加」を出すと、認めたのと同じになる
      // （認められるのは1人10人まで。まだ使われていない招待も数に入れる）
      if (c.t === "invite") {
        const open = me.invites.filter(x => !x.used && x.until >= t).length;
        if (!me.member || !isHex(c.lock, 64) || !int(c.until, t, t + R.inviteMax) || me.vouched.length + open >= vmax(me)) continue;
        me.invites.push({id: e.id, lock: c.lock, until: c.until, used: null}); ok(e, "invite"); continue;
      }
      if (c.t === "join") {
        if (me.member || !isHex(c.by, 64) || typeof c.code !== "string") continue;
        const inv = U(alias(c.by)), x = inv.invites.find(y => y.id === c.invite);
        if (!inv.member || !x || x.used || t > x.until || sha256hex(c.code) !== x.lock || inv.vouched.length >= vmax(inv)) continue;
        x.used = e.pubkey; inv.vouched.push(e.pubkey); join(e.pubkey, t, inv.pk); ok(e, "join"); continue;
      }

      // 友達：相手のプロフィールカードを持つ（無料・1人1枚）。お互いに友達なら、2人だけで話せる
      if (c.t === "friend" || c.t === "unfriend") {
        if (!me.member || !isHex(c.who, 64) || c.who === e.pubkey || !U(c.who).member) continue;
        me.friends = me.friends.filter(x => x !== c.who); if (c.t === "friend") me.friends.push(c.who);
        ok(e, c.t); continue;
      }
      // 会話：カードの公開の会話（コメント）。参加している人だけ。輪のカードは輪の人だけ
      // つづく：作った人だけが回を足す・直す。直すと、直す前の題と本文を残す（持った人が確かめられる）
      if (c.t === "ep" || c.t === "epedit") {
        const card = S.cards[c.card]; if (!card || card.kind !== "series" || card.gone || e.pubkey !== card.by) continue;
        const title = str(c.title, 80).trim(), body = str(c.body, R.epMax).trim();   // 写真だけの回もある（写真は中身の記録に置く）
        if (c.t === "ep") { if (card.eps.length >= R.epsMax) continue; card.eps.push({id: e.id, at: t, title, body}); ok(e, "ep"); continue; }
        const ep = card.eps.find(x => x.id === c.ep); if (!ep || (ep.title === title && ep.body === body)) continue;
        (ep.history = ep.history || []).push({at: t, title: ep.title, body: ep.body}); if (ep.history.length > 30) ep.history.shift();
        ep.title = title; ep.body = body; ok(e, "epedit"); continue;
      }
      if (c.t === "comment") {
        const card = S.cards[c.card], text = str(c.text, card && card.circle ? R.commentSealedMax : R.commentMax).trim();
        if (!card || card.hidden || card.gone || !me.member || !text) continue;
        if (card.circle && !S.circles[card.circle].members.includes(e.pubkey)) continue;
        const cm = {id: e.id, card: card.id, by: e.pubkey, at: t, text, holder: holdsOf(card, e.pubkey).length > 0, flags: [], hidden: false};
        S.comments[e.id] = cm; (card.talk = card.talk || []).push(e.id); ok(e, "comment"); continue;
      }
      // 危ないものを知らせる：実績のある別々の人2人で、カードや会話が隠れる。自分のものには出せない
      if (c.t === "flag") {
        if (!trusted(e.pubkey)) continue;
        const target = c.card ? S.cards[c.card] : c.comment ? S.comments[c.comment] : null;
        if (!target || target.by === e.pubkey) continue;
        if (flagsOf(target, e.pubkey, t)) ok(e, "flag"); continue;
      }
      // 自分の書いた会話を消す（記録には「消した」ことが残る）
      if (c.t === "uncomment") { const cm = S.comments[c.comment]; if (!cm || cm.by !== e.pubkey || cm.removed) continue; cm.removed = true; cm.hidden = true; ok(e, "uncomment"); continue; }

      // 仲間の輪：作った人と、選ばれた人たち。輪の中のカードの中身は、輪の鍵で封をして置く（外からは読めない）
      if (c.t === "circle") {
        if (!Array.isArray(c.members) || c.members.length > 50 || !c.members.every(m => isHex(m, 64))) continue;
        S.circles[e.id] = {id: e.id, by: e.pubkey, name: str(c.name, 40), members: [...new Set([e.pubkey, ...c.members])], at: t};
        ok(e, "circle"); continue;
      }
      if (c.t === "circle-add") {
        const ci = S.circles[c.circle]; if (!ci || ci.by !== e.pubkey || !isHex(c.who, 64)) continue;
        if (!ci.members.includes(c.who)) ci.members.push(c.who); continue;
      }
      // 輪から抜ける（本人）・外す（輪を作った人）。作った人は抜けられない
      if (c.t === "circle-leave" || c.t === "circle-remove") {
        const ci = S.circles[c.circle]; if (!ci) continue;
        const who = c.t === "circle-leave" ? e.pubkey : c.who;
        if (c.t === "circle-remove" && ci.by !== e.pubkey) continue;
        if (who === ci.by || !ci.members.includes(who)) continue;
        ci.members = ci.members.filter(m => m !== who); ok(e, c.t); continue;
      }

      // カードを作る：参加している人だけ（だれでも鍵を作れるので、認められた人だけにしてばらまきを防ぐ）
      if (c.t === "card") {
        if (!me.member || !KINDS.includes(c.kind) || !int(c.price, 0, R.priceMax)) continue;
        const supply = c.supply == null ? null : (int(c.supply, 1, 100000) ? c.supply : undefined);
        if (supply === undefined) continue;
        const card = {id: e.id, by: e.pubkey, at: t, kind: c.kind, title: str(c.title, 80), body: str(c.body, 2000), media: str(c.media, 300),
          price: c.price, supply, copies: [], queue: [], tips: 0, tipped: 0, refunds: 0, circle: null, issued: 0, talk: [], items: [], flags: [], hidden: false};
        if (c.circle !== undefined) { const ci = S.circles[c.circle]; if (!ci || !ci.members.includes(e.pubkey)) continue; card.circle = ci.id; }
        // その場で売る：一度きりの番号（の要約）と期限。番号を知っている人（QR を読んだ人）だけが持てる。持つと同時に受け取り済み
        if (c.kind === "project") { card.want = str(c.want, 200); card.state = "doing"; }
        if (c.kind === "series") { card.mark = MARKS.includes(c.mark) ? c.mark : "diary"; card.eps = []; }
        if ((c.kind === "event" || c.kind === "service") && supply == null) continue;
        if (BUNDLE.includes(c.kind) && (c.price !== 0 || supply != null)) continue;   // つなぐカードは無料・数なし。持つ＝常連・会員・仲間になる（知らせが届く）   // イベントは定員、サービスは枠がいる。持つ＝参加券・受ける券
        if (AT.includes(c.kind)) {
          card.when = str(c.when, 60); card.place = str(c.place, 100);
          if (c.geo !== undefined) { const g = c.geo; if (!Array.isArray(g) || g.length !== 2 || !g.every(Number.isFinite) || Math.abs(g[0]) > 90 || Math.abs(g[1]) > 180) continue; card.geo = [Math.round(g[0] * 1e5) / 1e5, Math.round(g[1] * 1e5) / 1e5]; }
        }
        if (c.lock !== undefined) {
          if (!isHex(c.lock, 64) || !int(c.until, t, t + R.saleMax) || supply !== 1) continue;
          card.lock = c.lock; card.until = c.until; card.handover = true;
        }
        S.cards[e.id] = card; ok(e, "card"); continue;
      }

      // プロジェクトを育てる：自分のカードを、プロジェクトのカードにつなぐ。外すのは、つないだ人かプロジェクトを作った人
      if (c.t === "attach" || c.t === "detach") {
        const pj = S.cards[c.project], it = S.cards[c.card];
        if (!pj || !it || !BUNDLE.includes(pj.kind) || pj.hidden || it.hidden || pj.gone || it.gone || !me.member || pj.id === it.id) continue;
        if (c.t === "attach" && !OPEN_BUNDLE.includes(pj.kind) && pj.by !== e.pubkey) continue;
        if (pj.circle && !S.circles[pj.circle].members.includes(e.pubkey)) continue;
        if (c.t === "attach") { if (it.by !== e.pubkey || pj.items.some(x => x.card === it.id)) continue; pj.items.push({card: it.id, by: e.pubkey, at: t}); }
        else { const i = pj.items.findIndex(x => x.card === it.id); if (i < 0 || (pj.by !== e.pubkey && pj.items[i].by !== e.pubkey)) continue; pj.items.splice(i, 1); }
        ok(e, c.t); continue;
      }

      // プロジェクトの状態（準備中・進行中・できた）は、作った人だけが変えられる
      if (c.t === "pjstate") { const pj = S.cards[c.project]; if (pj && pj.kind === "project" && pj.by === e.pubkey && ["prep", "doing", "done"].includes(c.state)) pj.state = c.state; continue; }

      // jeni を贈る：参加している人へ、直接（カードはいらない）。だれからだれへ何 jeni かは記録に残る
      if (c.t === "send") {
        const to = c.to;
        if (!me.member || !isHex(to, 64) || to === e.pubkey || !U(to).member || !int(c.amount, 1, R.sendMax) || me.bal < c.amount) continue;
        pay(e.pubkey, to, c.amount); S.sends.push({id: e.id, from: e.pubkey, to, amount: c.amount, at: t}); ok(e, "send"); continue;
      }
      // 鍵をかけて持つ（つなぐ版）：どのカードかは、持った人と作った人だけが読める封の中。記録に出るのは「だれが、だれに、いくら払ったか」だけ。
      // 封の中は2人の画面だけで開いて「持っている」に足す（数に限りのないカードだけ・投げ銭の分け前は受け取らない、なので残高はどの画面でも同じ）
      if (c.t === "phold") {
        const to = c.to;
        if (!me.member || !isHex(to, 64) || to === e.pubkey || !U(to).member || !int(c.amount, 0, R.priceMax) || me.bal < c.amount || typeof c.sealed !== "string" || c.sealed.length > 2000) continue;
        pay(e.pubkey, to, c.amount); if (c.amount) { me.deals++; U(to).deals++; }
        S.sealed.push({id: e.id, from: e.pubkey, to, amount: c.amount, sealed: c.sealed, at: t}); ok(e, "phold"); continue;
      }
      const card = S.cards[c.card];
      if (!card || card.gone) continue;   // 取り下げたカードには、もう何もできない
      if (card.hidden && ["hold", "want", "tip"].includes(c.t)) continue;   // 隠されたカードは、新しく持てない・投げ銭できない
      if (card.closed && ["hold", "want"].includes(c.t)) continue;           // 受付を終えたカードは、新しく持てない・順番を待てない

      // 直す：作った人だけ。題・説明・日時・場所・地図の点・求めているもの。値段・数・種類は直せない（持った人との約束なので）
      if (c.t === "edit") {
        if (card.by !== e.pubkey) continue;
        (card.history = card.history || []).push({at: t, title: card.title, body: card.body});   // 直す前の題と説明を残す（持った人が確かめられるように）
        if (c.title !== undefined) card.title = str(c.title, 80);
        if (c.body !== undefined) card.body = str(c.body, 2000);
        if (AT.includes(card.kind)) {
          if (c.when !== undefined) card.when = str(c.when, 60);
          if (c.place !== undefined) card.place = str(c.place, 100);
          if (c.geo === null) delete card.geo;
          else if (c.geo !== undefined) { const g = c.geo; if (Array.isArray(g) && g.length === 2 && g.every(Number.isFinite) && Math.abs(g[0]) <= 90 && Math.abs(g[1]) <= 180) card.geo = [Math.round(g[0] * 1e5) / 1e5, Math.round(g[1] * 1e5) / 1e5]; }
        }
        if (card.kind === "project" && c.want !== undefined) card.want = str(c.want, 200);
        card.edits = (card.edits || 0) + 1; ok(e, "edit"); continue;
      }
      // 取り下げる：作った人だけ。まだだれも持っていなければ消える。持っている人がいれば「受付を終える」（持っている人のものはそのまま）
      if (c.t === "retire") {
        if (card.by !== e.pubkey) continue;
        if (!card.copies.length) card.gone = true; else card.closed = true;
        card.queue = []; ok(e, "retire"); continue;
      }

      // 2 持つ：作った人から（数に限りがあるときは残りがあるあいだ）
      if (c.t === "hold") {
        if (!me.member || e.pubkey === card.by || left(card) <= 0) continue;
        if (holdsOf(card, e.pubkey).length >= cap(card) || me.bal < card.price) continue;
        if (card.lock && (t > card.until || typeof c.code !== "string" || sha256hex(c.code) !== card.lock)) continue;
        if (card.circle && !S.circles[card.circle].members.includes(e.pubkey)) continue;
        // 持ち方：show＝みんなに見せる、hide＝画面に出さない（記録を調べれば分かる）、lock＝何を持ったかに鍵（数に限りのないカードだけ。投げ銭の分け前は受け取らない）
        const vis = ["show", "hide", "lock"].includes(c.vis) ? c.vis : "show";
        if (vis === "lock" && card.supply != null) continue;
        pay(e.pubkey, card.by, card.price); me.deals++; U(card.by).deals++;
        card.copies.push({owner: e.pubkey, fromCreator: true, paid: card.price, at: t, used: card.handover ? t : null, vis}); card.issued++;
        card.queue = card.queue.filter(p => p !== e.pubkey);
        ok(e, "hold"); continue;
      }

      // 3 譲る：残りのないカードがほしい人は順番を待ち、持ち主が待っている人に譲る（同じ値段、jeni は手放した人へ）
      if (c.t === "want") {
        if (!me.member || card.supply == null || e.pubkey === card.by || card.queue.includes(e.pubkey)) continue;
        if (holdsOf(card, e.pubkey).length >= cap(card)) continue;
        card.queue.push(e.pubkey); continue;
      }
      if (c.t === "unwant") { card.queue = card.queue.filter(p => p !== e.pubkey); continue; }
      if (c.t === "pass") {
        const to = c.to, mine = holdsOf(card, e.pubkey);
        if (!mine.length || !card.queue.includes(to) || !U(to).member) continue;
        if (holdsOf(card, to).length >= cap(card) || U(to).bal < card.price) continue;
        pay(to, e.pubkey, card.price); me.deals++; U(to).deals++;
        Object.assign(mine[0], {owner: to, fromCreator: false, paid: card.price, at: t, vis: "show", redeem: null});
        card.queue = card.queue.filter(p => p !== to); ok(e, "pass"); continue;
      }

      // 見せ方を変える：みんなに見せる ⇔ 画面に出さない（鍵をかけて持ったものは変えられない。鍵を外すと何を持ったかが分かってしまうため）
      if (c.t === "vis") {
        if (!["show", "hide"].includes(c.vis)) continue;
        const xs = holdsOf(card, e.pubkey).filter(x => x.vis !== "lock"); if (!xs.length) continue;
        for (const x of xs) x.vis = c.vis; continue;
      }

      // 贈る：持っているカードを、参加している人へ（jeni は動かない）
      if (c.t === "gift") {
        const to = c.to, mine = holdsOf(card, e.pubkey);
        if (!mine.length || !isHex(to, 64) || to === e.pubkey || to === card.by || !U(to).member) continue;
        if (holdsOf(card, to).length >= cap(card)) continue;
        Object.assign(mine[0], {owner: to, fromCreator: false, paid: 0, at: t, vis: "show", redeem: null}); S.sends.push({id: e.id, from: e.pubkey, to, card: card.id, at: t}); ok(e, "gift"); continue;
      }

      // 使う：現物を受け取ったことを、作った人が記録する（その1枚は「使った」になり、上限が空く）
      // 現物の引き換え：持っている人が、その場限りの QR（番号の要約と期限）を出す。作った人がそれを読んだときだけ「使った」になる
      // （作った人が勝手に「渡した」ことにして、持っている人の受け取りを消せないように）
      if (c.t === "redeem") {
        if (card.supply == null || card.handover) continue;
        const x = holdsOf(card, e.pubkey)[0]; if (!x || !isHex(c.lock, 64) || !int(c.until, t, t + R.redeemMax)) continue;
        x.redeem = {lock: c.lock, until: c.until}; continue;
      }
      if (c.t === "used") {
        if (e.pubkey !== card.by || typeof c.code !== "string") continue;
        const x = holdsOf(card, c.holder).find(y => y.redeem && t <= y.redeem.until && sha256hex(c.code) === y.redeem.lock); if (!x) continue;
        x.used = t; x.redeem = null; ok(e, "used"); continue;
      }

      // 返す：売った人だけが、作った人から持った人へ、その人がまだ持っているあいだだけ、払った額を返す
      if (c.t === "refund") {
        if (e.pubkey !== card.by) continue;
        const i = card.copies.findIndex(x => x.owner === c.holder && x.fromCreator && (!x.used || card.handover));
        if (i < 0 || me.bal < card.copies[i].paid) continue;
        pay(e.pubkey, c.holder, card.copies[i].paid);
        card.copies.splice(i, 1); card.issued--; card.refunds++; ok(e, "refund"); continue;
      }

      // つなぐカード（常連・会員・仲間）はいつでもやめられる
      if (c.t === "leave") {
        if (!BUNDLE.includes(card.kind)) continue;
        const i = card.copies.findIndex(x => x.owner === e.pubkey); if (i < 0) continue;
        card.copies.splice(i, 1); ok(e, "leave"); continue;
      }

      // 4 投げ銭：半分は作った人へ、半分は持っている人へ（枚数に応じて）。数に限りのあるカードと、つなぐカード（常連・会員）は全額が作った人へ
      if (c.t === "tip") {
        if (!me.member || e.pubkey === card.by || !int(c.amount, 1, R.tipMax) || me.bal < c.amount) continue;   // 自分のカードには投げ銭しない
        const holders = Object.create(null);
        if (card.supply == null && !BUNDLE.includes(card.kind)) for (const x of card.copies) if (!x.used && x.vis !== "lock") holders[x.owner] = (holders[x.owner] || 0) + 1;
        // 版2から：プロジェクトは、自分のカードをつないで育てた人（作った人のほか）で半分を等しく分ける。仲間になっただけの人には分けない
        if (card.kind === "project" && (c.v || 1) >= 2) for (const it of card.items) if (it.by !== card.by && U(it.by).member) holders[it.by] = 1;
        const n = Object.values(holders).reduce((a, b) => a + b, 0);
        me.bal -= c.amount;
        let toCreator = c.amount;
        if (n) {
          const share = Math.floor(c.amount / 2); let given = 0;
          // 端数は作った人へ。順番は持ち主の番号順（どの画面でも同じ）
          for (const pk of Object.keys(holders).sort()) { const g = Math.floor(share * holders[pk] / n); U(pk).bal += g; given += g; }
          toCreator = c.amount - given;
        }
        U(card.by).bal += toCreator; card.tips += c.amount; card.tipped++; ok(e, "tip"); continue;
      }
    }
    due(now);   // 待つ期間が過ぎた引っ越し
    S.pending = Object.entries(S.moves).filter(([, m]) => m.vby).map(([X, m]) => ({from: X, into: m.into, by: m.vby, at: m.vat, due: m.due == null ? null : m.due, accepted: OKS[m.into + X] != null}));
    S.alias = alias;
    S.oks = Object.keys(OKS).map(k => ({into: k.slice(0, 64), from: k.slice(64)})).filter(o => !(S.users[o.from] && S.users[o.from].merged));   // 受けた（まだまとまっていない）
    // まとめ：カードごとの残り・持っている人数
    for (const card of Object.values(S.cards)) {
      card.left = card.supply == null ? null : left(card);
      card.holders = new Set(card.copies.filter(x => !x.used && x.vis !== "lock").map(x => x.owner)).size;
    }
    return S;
  }

  // 記録の要約（マークルの根）：出来事の番号を並べ、2つずつ合わせて1つになるまで要約する。根だけをビットコインに刻めば、
  // その中のどの出来事も「この時より前にあった」と、短い証明（となりの要約の並び）で確かめられる
  const pairHash = (a, b) => sha256hex(a < b ? a + b : b + a);
  function merkleRoot(ids) {
    let lv = [...ids].sort(); if (!lv.length) return sha256hex("");
    while (lv.length > 1) { const nx = []; for (let i = 0; i < lv.length; i += 2) nx.push(i + 1 < lv.length ? pairHash(lv[i], lv[i + 1]) : lv[i]); lv = nx; }
    return lv[0];
  }
  function merkleProof(ids, id) {
    let lv = [...ids].sort(), i = lv.indexOf(id); if (i < 0) return null; const path = [];
    while (lv.length > 1) { const nx = []; for (let k = 0; k < lv.length; k += 2) nx.push(k + 1 < lv.length ? pairHash(lv[k], lv[k + 1]) : lv[k]);
      const sib = i % 2 ? i - 1 : i + 1; if (sib < lv.length) path.push(lv[sib]); i = Math.floor(i / 2); lv = nx; }
    return path;
  }
  const merkleCheck = (id, path, root) => path.reduce((h, s) => pairHash(h, s), id) === root;
  const api = {R, merkleRoot, merkleProof, merkleCheck, KINDS, MARKS, BUNDLE, COUNTED, AT, reduce, sha256hex};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.JeniRules = api;
})(typeof self !== "undefined" ? self : this);
