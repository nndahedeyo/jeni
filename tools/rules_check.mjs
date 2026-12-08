// きまりを変えるときの確かめ：いまある jeni の記録を全部の中継から読み、いまの運用版のきまりと、新しいきまりで数えた結果が同じかを比べる。
// GitHub Actions で動かす（この作業場からは中継に届かないため）
// 使い方: node tools/rules_check.mjs <いまの運用版の rules.js>
import {readAll, SRC, DST} from "./mirror.mjs";
import {createRequire} from "module";
import fs from "fs";
const require = createRequire(import.meta.url);
const Sig = require("../app/sig.js"), NEW = require("../app/rules.js");
const m = {exports: {}}; new Function("module", "exports", fs.readFileSync(process.argv[2], "utf8"))(m, m.exports); const OLD = m.exports;
const cfg = JSON.parse(fs.readFileSync(new URL("./live.json", import.meta.url)));
const lg = cfg.chainFrom ? JSON.parse(fs.readFileSync(new URL("./legacy.json", import.meta.url))) : null;
const opt = () => ({genesis: cfg.genesis, ...(lg ? {chainFrom: lg.chainFrom, legacy: new Set(lg.legacy)} : {})});
const all = new Map();
for (const u of [...SRC, DST]) { const g = await readAll(globalThis.WebSocket, u); for (const [k, v] of g) all.set(k, v); console.log(`${u}: ${g.size}`); }
const rule = []; for (const e of all.values()) if (e.kind === 7740 && await Sig.verifyEvent(e)) rule.push(e);
const now = Math.floor(Date.now() / 1000), a = OLD.reduce(rule, now + 5, opt()), b = NEW.reduce(rule, now + 5, opt());
const pick = S => ({
  users: Object.keys(S.users).sort().map(k => { const u = S.users[k]; return [k, u.bal, u.member, u.vouchedBy || "", u.name || "", u.line || "", u.deals || 0, (u.vouched || []).length, (u.invites || []).length]; }),
  cards: Object.keys(S.cards).sort().map(k => { const c = S.cards[k]; return [k, c.by, c.title, c.price, c.supply, !!c.hidden, (c.copies || []).length, (c.talk || []).length]; }),
  comments: Object.keys(S.comments).sort().map(k => [k, !!S.comments[k].hidden, S.comments[k].text]),
  circles: Object.keys(S.circles).sort().map(k => [k, JSON.stringify(S.circles[k].members || [])]),
  log: S.log.length, forks: (S.forks || []).length,
});
const pa = pick(a), pb = pick(b), diff = Object.keys(pa).filter(k => JSON.stringify(pa[k]) !== JSON.stringify(pb[k]));
console.log(`決まりの出来事 ${rule.length} 件`);
console.log(diff.length ? `ちがう：${diff.join(", ")}` : `同じ結果（人 ${pa.users.length}・カード ${pa.cards.length}・会話 ${pa.comments.length}・記録 ${pa.log}）`);
for (const k of diff) console.log(k, "\n いま:", JSON.stringify(pa[k]).slice(0, 1500), "\n 新:", JSON.stringify(pb[k]).slice(0, 1500));
process.exit(diff.length || !rule.length ? 1 : 0);
