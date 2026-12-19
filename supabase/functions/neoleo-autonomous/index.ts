// CLOSED 2026-12-19. NeoLeo's AI now runs on ATTAP: the page itself (js/ai/autonomous-core.js) calling ATTAP's agent-ai, with the
// reader's ATTAP sign-in, paid for in their ATTAP credits. This function used to
// run Autonomous Mode on NeoLeo's shared Anthropic key, for anyone, within daily limits. It now refuses everything. The previous
// source is in this repository's history (and ~/.attap-preview/rollback on the
// owner's Mac); redeploy it to reopen.
const ORIGINS = ["https://neoleo.ai", "https://www.neoleo.ai"];
const MESSAGE = "NeoLeo now runs on your ATTAP account. Reload the page.";

Deno.serve((req) => {
  const origin = req.headers.get("Origin") || "";
  const cors = {
    "Access-Control-Allow-Origin": ORIGINS.includes(origin) ? origin : ORIGINS[0],
    "Access-Control-Allow-Headers": req.headers.get("access-control-request-headers") || "authorization, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin",
  };
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  // One body every old page can read: { error: { message } } (SDK and EdMe), { ok, message } (NeoLeo).
  return new Response(JSON.stringify({ ok: false, type: "error", error: { type: "gone", message: MESSAGE }, message: MESSAGE }), {
    status: 410, headers: { ...cors, "Content-Type": "application/json" },
  });
});
