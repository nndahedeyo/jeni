// jenikai.app/relay：jeni 専用の中継へのつなぎ口（中身は relay/ の Worker）
export function onRequest({request, env}) {
  if (!env.RELAY) return new Response("off", {status: 503});
  return env.RELAY.get(env.RELAY.idFromName("main")).fetch(request);
}
