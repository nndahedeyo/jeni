// 通し番号（版5）への切り替えの確かめ：いまある jeni の記録を全部の中継から読み、
// 前のきまり（版4）と新しいきまり（版5・切り替えの時刻＝いま）で数えた結果が同じかを比べる。
// 同じなら、切り替えに使う「前の出来事の控え」（tools/legacy.json）を書き出す。GitHub Actions で動かす（この作業場からは中継に届かないため）
// 使い方: node tools/switch_check.mjs <版4の rules.js> <genesis の要約>
import {readAll, SRC, DST} from "./mirror.mjs";
import {createRequire} from "module";
import fs from "fs";
const require = createRequire(import.meta.url);
const Sig = require("../app/sig.js"), V5 = require("../app/rules.js");
const src = fs.readFileSync(process.argv[2], "utf8"), m = {exports: {}};
new Function("module", "exports", src)(m, m.exports); const V4 = m.exports;
const genesis = process.argv[3];

const all = new Map();
for (const u of [...SRC, DST]) { const g = await readAll(globalThis.WebSocket, u); for (const [k, v] of g) all.set(k, v); console.log(`${u}: ${g.size}`); }
const rule = [];
for (const e of all.values()) if (e.kind === 7740 && await Sig.verifyEvent(e)) rule.push(e);
const now = Math.floor(Date.now() / 1000);
const legacy = rule.filter(e => e.created_at < now).map(e => e.id).sort();
console.log(`jeni の記録 ${all.size} 件、決まりの出来事（署名が正しいもの）${rule.length} 件`);

const a = V4.reduce(rule, now + 5, {genesis}), b = V5.reduce(rule, now + 5, {genesis, chainFrom: now, legacy: new Set(legacy)});
const pick = S => ({
  users: Object.keys(S.users).sort().map(k => { const u = S.users[k]; return [k, u.bal, u.member, u.vouchedBy || "", u.name || "", u.deals || 0, (u.invites || []).length]; }),
  cards: Object.keys(S.cards).sort().map(k => { const c = S.cards[k]; return [k, c.by, c.title, c.price, c.supply, !!c.hidden, !!c.gone, (c.copies || []).length, (c.talk || []).length]; }),
  comments: Object.keys(S.comments).sort().map(k => [k, !!S.comments[k].hidden, S.comments[k].text]),
  circles: Object.keys(S.circles).sort().map(k => [k, JSON.stringify(S.circles[k].members || [])]),
  log: S.log.length, sends: S.sends.length,
});
const pa = pick(a), pb = pick(b), diff = [];
for (const k of Object.keys(pa)) { const x = JSON.stringify(pa[k]), y = JSON.stringify(pb[k]); if (x !== y) diff.push(k); }
// 会話は、前のきまりでは輪の長い会話が 500 字で切れていた。新しいきまりでは切れない（読めるようになる）。それ以外は同じであること
const onlyLonger = diff.length === 1 && diff[0] === "comments" && pa.comments.every((c, i) => pb.comments[i] && c[0] === pb.comments[i][0] && c[1] === pb.comments[i][1] && pb.comments[i][2].startsWith(c[2]));
const same = diff.length === 0 || onlyLonger;
console.log(same ? `同じ結果（人 ${pa.users.length}・カード ${pa.cards.length}・会話 ${pa.comments.length}・記録 ${pa.log}）` : `ちがう：${diff.join(", ")}`);
if (!same) for (const k of diff) console.log(k, "\n 版4:", JSON.stringify(pa[k]).slice(0, 2000), "\n 版5:", JSON.stringify(pb[k]).slice(0, 2000));
fs.writeFileSync("legacy.json", JSON.stringify({chainFrom: now, same, count: legacy.length, legacy}));
console.log("LEGACY " + JSON.stringify({chainFrom: now, legacy}));   // 控えは記録（ログ）にも出す
process.exit(same && rule.length > 0 ? 0 : 1);
