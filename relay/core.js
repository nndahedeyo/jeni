// jeni 専用の中継（の中身）：jeni の記録だけを、署名を確かめてからしまい、たずねられたら返す。
// しまい場所は「sql」（Cloudflare の Durable Object の SQLite。試験では node:sqlite）で、形は同じ。
// だれでも同じものを立てられるように、外の部品は使わない（署名は app/sig.js）。
import Sig from "../app/sig.js";

export const TAG = "jeni-trial-1";
export const KINDS = [7740, 7741, 7742, 7743, 7744, 7745];
const MAXRAW = 131072, MAXSUBS = 20, MAXLIMIT = 500, PERMIN = 120, HEX64 = /^[0-9a-f]{64}$/, HEX128 = /^[0-9a-f]{128}$/;

export function init(sql) {
  sql.exec("CREATE TABLE IF NOT EXISTS ev (id TEXT PRIMARY KEY, pubkey TEXT NOT NULL, kind INTEGER NOT NULL, created_at INTEGER NOT NULL, raw TEXT NOT NULL)");
  sql.exec("CREATE INDEX IF NOT EXISTS ev_t ON ev(created_at)");
  sql.exec("CREATE INDEX IF NOT EXISTS ev_a ON ev(pubkey, created_at)");
}
// 形と中身の確かめ（署名は別）
export function shapeOk(ev, raw, now = Math.floor(Date.now() / 1000)) {
  if (!ev || typeof ev !== "object" || raw.length > MAXRAW) return "too big or bad";
  if (!HEX64.test(ev.id) || !HEX64.test(ev.pubkey) || !HEX128.test(ev.sig || "")) return "bad fields";
  if (!KINDS.includes(ev.kind) || !Number.isInteger(ev.created_at) || typeof ev.content !== "string" || !Array.isArray(ev.tags)) return "not jeni";
  if (!ev.tags.every(t => Array.isArray(t) && t.every(x => typeof x === "string")) || !ev.tags.some(t => t[0] === "t" && t[1] === TAG)) return "not jeni";
  if (ev.created_at > now + 600) return "from the future";
  return "";
}
export function matches(f, ev) {
  if (f.ids && !f.ids.includes(ev.id)) return false;
  if (f.authors && !f.authors.includes(ev.pubkey)) return false;
  if (f.kinds && !f.kinds.includes(ev.kind)) return false;
  if (f.since && ev.created_at < f.since) return false;
  if (f.until && ev.created_at > f.until) return false;
  for (const k in f) if (k[0] === "#" && k.length === 2 && Array.isArray(f[k])) { const n = k[1]; if (!ev.tags.some(t => t[0] === n && f[k].includes(t[1]))) return false; }
  return true;
}
const strs = (a, re) => Array.isArray(a) && a.length <= 500 && a.every(x => typeof x === "string" && (!re || re.test(x)));
export function cleanFilter(f) {
  if (!f || typeof f !== "object") return null; const o = {};
  if (f.ids !== undefined) { if (!strs(f.ids, HEX64)) return null; o.ids = f.ids; }
  if (f.authors !== undefined) { if (!strs(f.authors, HEX64)) return null; o.authors = f.authors; }
  if (f.kinds !== undefined) { if (!Array.isArray(f.kinds) || !f.kinds.every(Number.isInteger)) return null; o.kinds = f.kinds; }
  for (const k of ["since", "until"]) if (f[k] !== undefined) { if (!Number.isInteger(f[k])) return null; o[k] = f[k]; }
  o.limit = Math.max(0, Math.min(MAXLIMIT, Number.isInteger(f.limit) ? f.limit : MAXLIMIT));
  for (const k in f) if (/^#[a-zA-Z]$/.test(k)) { if (!strs(f[k])) return null; o[k] = f[k]; }
  return o;
}
function query(sql, f) {
  const w = [], b = [];
  if (f.ids) { w.push(`id IN (${f.ids.map(() => "?").join(",")})`); b.push(...f.ids); }
  if (f.authors) { w.push(`pubkey IN (${f.authors.map(() => "?").join(",")})`); b.push(...f.authors); }
  if (f.kinds) { const ks = f.kinds.filter(k => KINDS.includes(k)); if (!ks.length) return []; w.push(`kind IN (${ks.join(",")})`); }
  if (f.since) { w.push("created_at >= ?"); b.push(f.since); }
  if (f.until) { w.push("created_at <= ?"); b.push(f.until); }
  const out = []; let off = 0;
  // タグでしぼるぶん多めに読み、条件に合うものだけを limit まで返す（新しい順）
  while (out.length < f.limit && off < 20000) {
    const rows = sql.exec(`SELECT raw FROM ev${w.length ? " WHERE " + w.join(" AND ") : ""} ORDER BY created_at DESC, id LIMIT ${MAXLIMIT} OFFSET ${off}`, ...b).toArray();
    if (!rows.length) break; off += rows.length;
    for (const r of rows) { const ev = JSON.parse(r.raw); if (matches(f, ev)) { out.push(ev); if (out.length >= f.limit) break; } }
    if (rows.length < MAXLIMIT) break;
  }
  return out;
}
// ひとつの知らせ（つなぎ口から届いた文）を扱う。send：その口へ返す、each：開いている口ぜんぶ、att：口ごとの覚え
export async function handle(sql, msg, me, all, now = Math.floor(Date.now() / 1000)) {
  let m; try { m = JSON.parse(msg); } catch (e) { return me.send(JSON.stringify(["NOTICE", "bad json"])); }
  if (!Array.isArray(m)) return;
  const att = me.att();
  if (m[0] === "EVENT") {
    const ev = m[1], id = ev && typeof ev.id === "string" ? ev.id : "";
    const min = Math.floor(now / 60); if (att.m !== min) { att.m = min; att.n = 0; }
    if (++att.n > PERMIN) { me.save(att); return me.send(JSON.stringify(["OK", id, false, "rate-limited: slow down"])); }
    me.save(att);
    const raw = JSON.stringify(ev || null), why = shapeOk(ev, raw, now);
    if (why) return me.send(JSON.stringify(["OK", id, false, "blocked: " + why]));
    if (sql.exec("SELECT 1 FROM ev WHERE id = ?", id).toArray().length) return me.send(JSON.stringify(["OK", id, true, "duplicate:"]));
    if (!(await Sig.verifyEvent(ev))) return me.send(JSON.stringify(["OK", id, false, "invalid: bad signature"]));
    const clean = {id: ev.id, pubkey: ev.pubkey, created_at: ev.created_at, kind: ev.kind, tags: ev.tags, content: ev.content, sig: ev.sig};
    sql.exec("INSERT OR IGNORE INTO ev (id, pubkey, kind, created_at, raw) VALUES (?, ?, ?, ?, ?)", clean.id, clean.pubkey, clean.kind, clean.created_at, JSON.stringify(clean));
    me.send(JSON.stringify(["OK", id, true, ""]));
    for (const o of all()) { const a = o.att(); for (const s in a.subs || {}) if (a.subs[s].some(f => matches(f, clean))) { try { o.send(JSON.stringify(["EVENT", s, clean])); } catch (e) {} break; } }
    return;
  }
  if (m[0] === "REQ") {
    const sid = typeof m[1] === "string" ? m[1].slice(0, 64) : ""; if (!sid) return;
    const fs = m.slice(2, 12).map(cleanFilter);
    if (!fs.length || fs.some(f => !f)) return me.send(JSON.stringify(["CLOSED", sid, "invalid: bad filter"]));
    att.subs = att.subs || {}; if (!att.subs[sid] && Object.keys(att.subs).length >= MAXSUBS) return me.send(JSON.stringify(["CLOSED", sid, "rate-limited: too many subscriptions"]));
    att.subs[sid] = fs.map(({limit, ...f}) => f); me.save(att);
    const seen = new Set();
    for (const f of fs) for (const ev of query(sql, f)) if (!seen.has(ev.id)) { seen.add(ev.id); me.send(JSON.stringify(["EVENT", sid, ev])); }
    return me.send(JSON.stringify(["EOSE", sid]));
  }
  if (m[0] === "CLOSE") { const sid = String(m[1] || ""); if (att.subs) { delete att.subs[sid]; me.save(att); } return; }
}
