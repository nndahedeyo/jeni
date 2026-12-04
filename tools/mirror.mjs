// 記録の守り：だれかが立てている中継にある jeni の記録を、jeni 専用の中継（jenikai.app/relay）へも写す。
// 写すだけ（署名はそのまま）。専用の中継が、署名とかたちを確かめてからしまう。GitHub Actions で毎日と、運用版を置いたあとに動く。
// 使い方: node tools/mirror.mjs   （試験では mirror({WS, src, dst}) を呼ぶ）
export const TAG = "jeni-trial-1";
export const KINDS = [7740, 7741, 7742, 7743, 7744, 7745];
export const SRC = ["wss://relay.damus.io", "wss://nos.lol", "wss://relay.primal.net", "wss://relay.nostr.band"];
export const DST = "wss://jenikai.app/relay";

// ひとつの中継から、jeni の記録を全部（新しい順にめくって）読む
export function readAll(WS, url, {timeout = 20000, pages = 200} = {}) {
  return new Promise(res => {
    const got = new Map(); let ws, page = 0, n = 0, oldest = Infinity, done = false;
    const end = () => { if (done) return; done = true; clearTimeout(tm); try { ws.close(); } catch (e) {} res(got); };
    const tm = setTimeout(end, timeout);
    const ask = () => ws.send(JSON.stringify(["REQ", "m" + page, {kinds: KINDS, "#t": [TAG], limit: 500, ...(oldest < Infinity ? {until: oldest - 1} : {})}]));
    try { ws = new WS(url); } catch (e) { return end(); }
    ws.onopen = ask; ws.onerror = end; ws.onclose = end;
    ws.onmessage = m => { let d; try { d = JSON.parse(typeof m.data === "string" ? m.data : String(m.data)); } catch (e) { return; }
      if (d[0] === "EVENT" && d[2] && typeof d[2].id === "string") { if (!got.has(d[2].id)) { got.set(d[2].id, d[2]); n++; } if (d[2].created_at < oldest) oldest = d[2].created_at; }
      else if (d[0] === "EOSE") { if (n >= 500 && page < pages) { page++; n = 0; ask(); } else end(); }
      else if (d[0] === "CLOSED") end(); };
  });
}
// 専用の中継へ、足りない記録を送る（1つの口から1分に120件までなので、100件ごとに口を開き直す）
export function sendAll(WS, url, evs, {timeout = 30000} = {}) {
  return new Promise(res => {
    let i = 0, ok = 0, ng = 0, ws, inFlight = 0, done = false; const left = evs.slice();
    const end = () => { if (done) return; done = true; clearTimeout(tm); try { ws.close(); } catch (e) {} res({ok, ng, left: left.length + inFlight}); };
    const tm = setTimeout(end, timeout);
    const open = () => { if (!left.length) return end(); i = 0; try { ws = new WS(url); } catch (e) { return end(); }
      ws.onopen = () => { const part = left.splice(0, 100); inFlight = part.length; for (const ev of part) ws.send(JSON.stringify(["EVENT", ev])); };
      ws.onerror = end;
      ws.onmessage = m => { let d; try { d = JSON.parse(typeof m.data === "string" ? m.data : String(m.data)); } catch (e) { return; }
        if (d[0] !== "OK") return; d[2] ? ok++ : ng++; if (--inFlight <= 0) { const w = ws; w.onclose = null; try { w.close(); } catch (e) {} open(); } }; };
    open();
  });
}
export async function mirror({WS = globalThis.WebSocket, src = SRC, dst = DST, log = console.log} = {}) {
  const all = new Map();
  for (const u of src) { const g = await readAll(WS, u); for (const [k, v] of g) all.set(k, v); log(`${u}: ${g.size}`); }
  const have = await readAll(WS, dst);
  const miss = [...all.values()].filter(e => !have.has(e.id)).sort((a, b) => a.created_at - b.created_at);
  log(`jeni の記録 ${all.size} 件、専用の中継に ${have.size} 件、写す ${miss.length} 件`);
  const r = miss.length ? await sendAll(WS, dst, miss) : {ok: 0, ng: 0, left: 0};
  log(`写した ${r.ok} 件、受け付けられなかった ${r.ng} 件、残り ${r.left} 件`);
  return {all: all.size, had: have.size, ...r};
}
if (typeof process !== "undefined" && process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) mirror().then(() => process.exit(0), e => { console.log(e && e.message); process.exit(0); });
