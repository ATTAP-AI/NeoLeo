// neoleo-autonomous: the server side of NeoLeo's Autonomous Mode.
//
// The browser never sees the Anthropic key. It POSTs one of these phases:
//   status    is the shared key available, and how many runs are left today
//   plan      a goal in, a first recipe out (starts a run on the shared key)
//   critique  a rendered image and its recipe in, a score, critique, title,
//             statement and revised recipe out
//   admin     read or change the kill switch and limits (admin password needed)
//
// Secrets (Edge Function secrets, never in the repository):
//   ANTHROPIC_API_KEY    the shared key; without it visitors must bring their own
//   NEOLEO_ADMIN_TOKEN   optional; the admin password, enables the in-app admin panel
//   ALLOWED_ORIGINS      optional; comma-separated (default neoleo.ai and www)
//   ALLOW_LOCALHOST      optional; "true" also allows http://localhost and 127.0.0.1
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import Anthropic from 'npm:@anthropic-ai/sdk@1.20.0';
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import {
  BadRequest, MODEL, SYSTEM_PROMPT, critiqueText, parseJsonObject, planText,
  readCritique, readPlan, shapeCritique, shapePlan,
} from './core.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
const SHARED_KEY = env('ANTHROPIC_API_KEY');
const ADMIN_TOKEN = env('NEOLEO_ADMIN_TOKEN');
const ORIGINS = (env('ALLOWED_ORIGINS') || 'https://neoleo.ai,https://www.neoleo.ai')
  .split(',').map((s) => s.trim()).filter(Boolean);
const LOCALHOST = env('ALLOW_LOCALHOST') === 'true';
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

function originOk(o: string | null): boolean {
  if (!o) return false;
  if (ORIGINS.includes(o)) return true;
  return LOCALHOST && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
}
function cors(o: string | null): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': originOk(o) ? o! : ORIGINS[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info, x-neoleo-user-key, x-neoleo-admin',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}
function reply(o: string | null, status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(o), 'Content-Type': 'application/json' } });
}
const fail = (o: string | null, status: number, error: string, message: string) =>
  reply(o, status, { ok: false, error, message });

/** A salted hash of the caller's IP address: enough to count runs, not to identify anyone. */
async function visitorId(req: Request): Promise<string> {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() ||
    req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || 'unknown';
  const salt = env('NEOLEO_VISITOR_SALT') || env('SUPABASE_SERVICE_ROLE_KEY');
  const bytes = new TextEncoder().encode(salt + '|' + ip);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compares two secrets in constant time (as SHA-256 digests, so their lengths don't leak). */
async function sameSecret(a: string, b: string): Promise<boolean> {
  if (!a || !b) return false;
  const digest = async (s: string) =>
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([digest(a), digest(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

async function rpc(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data as Record<string, unknown>;
}

const LIMIT_TEXT: Record<string, string> = {
  disabled: 'The shared key is switched off. Add your own Anthropic API key to keep going.',
  visitor_limit: 'You have used today’s free Autonomous Mode runs. Add your own Anthropic API key to keep going, or come back tomorrow.',
  global_limit: 'Today’s free Autonomous Mode runs have all been used. Add your own Anthropic API key to keep going, or come back tomorrow.',
  run_invalid: 'This run has ended. Start a new one.',
};

class ModelFailure extends Error {
  constructor(public code: string, message: string) { super(message); }
}

/** One request to Claude, retried once if the reply isn't a JSON object. */
async function ask(client: Anthropic, content: Anthropic.Beta.Messages.BetaContentBlockParam[]) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const extra: Anthropic.Beta.Messages.BetaContentBlockParam[] = attempt
      ? [{ type: 'text', text: 'Reply with the JSON object only.' }] : [];
    const msg = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium' },
      system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: [...content, ...extra] }],
    });
    if (msg.stop_reason === 'refusal') {
      throw new ModelFailure('refusal', 'Claude declined this goal. Try describing it differently.');
    }
    const text = msg.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    const json = parseJsonObject(text);
    if (json) return json;
  }
  throw new ModelFailure('model_error', 'Claude’s reply could not be read. Try again.');
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors(origin) });
  if (req.method !== 'POST') return fail(origin, 405, 'bad_request', 'Use POST.');
  if (!originOk(origin)) return fail(origin, 403, 'forbidden', 'This service only answers NeoLeo.');

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 2_000_000) return fail(origin, 413, 'bad_request', 'Request too large.');
    body = JSON.parse(raw);
  } catch {
    return fail(origin, 400, 'bad_request', 'The request was not valid JSON.');
  }
  const phase = String(body.phase || '');
  const userKey = (req.headers.get('x-neoleo-user-key') || '').trim();
  if (userKey && (!userKey.startsWith('sk-ant-') || userKey.length > 300)) {
    return fail(origin, 400, 'bad_key', 'That doesn’t look like an Anthropic API key (they start with sk-ant-).');
  }

  try {
    const visitor = await visitorId(req);

    if (phase === 'status') {
      const s = await rpc('auto_status', { p_visitor: visitor });
      return reply(origin, 200, {
        ok: true,
        shared: { enabled: s.enabled === true && !!SHARED_KEY, configured: !!SHARED_KEY,
          visitorLeft: s.visitorLeft, globalLeft: s.globalLeft, perVisitorDaily: s.perVisitorDaily },
        maxRounds: s.maxRounds, admin: !!ADMIN_TOKEN,
      });
    }

    if (phase === 'admin') {
      // The admin password is the NEOLEO_ADMIN_TOKEN secret. Repeated wrong
      // attempts lock admin access (5 per visitor in 15 minutes, 30 in all per hour).
      if (!ADMIN_TOKEN) return fail(origin, 403, 'forbidden', 'Admin access is not set up (NEOLEO_ADMIN_TOKEN).');
      const lock = await rpc('auto_admin_locked', { p_visitor: visitor });
      if (lock.locked === true) {
        return fail(origin, 429, 'locked', 'Too many wrong passwords. Admin access is locked for 15 minutes.');
      }
      if (!(await sameSecret((req.headers.get('x-neoleo-admin') || '').trim(), ADMIN_TOKEN.trim()))) {
        await rpc('auto_admin_failed', { p_visitor: visitor });
        return fail(origin, 403, 'wrong_password', 'Wrong admin password.');
      }
      const num = (v: unknown) => (v == null || v === '' ? null : Math.round(Number(v)));
      const s = await rpc('auto_admin', {
        p_enabled: typeof body.sharedKeyEnabled === 'boolean' ? body.sharedKeyEnabled : null,
        p_per_visitor: num(body.perVisitorDaily), p_global: num(body.globalDaily),
      });
      return reply(origin, 200, { ok: true, ...s, keyConfigured: !!SHARED_KEY });
    }

    if (phase !== 'plan' && phase !== 'critique') return fail(origin, 400, 'bad_request', 'Unknown phase.');

    // Whose key pays: the visitor's own, or the shared one within today's limits.
    let apiKey = userKey, run: string | null = null, visitorLeft: unknown = null;
    if (!apiKey) {
      if (!SHARED_KEY) return fail(origin, 402, 'disabled', LIMIT_TEXT.disabled);
      if (phase === 'plan') {
        const r = await rpc('auto_start_run', { p_visitor: visitor });
        if (r.ok !== true) return fail(origin, 402, String(r.reason), LIMIT_TEXT[String(r.reason)] || 'Not available.');
        run = String(r.run); visitorLeft = r.visitorLeft;
      } else {
        const id = String(body.run || '');
        if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(origin, 402, 'run_invalid', LIMIT_TEXT.run_invalid);
        const r = await rpc('auto_use_run', { p_run: id, p_visitor: visitor });
        if (r.ok !== true) return fail(origin, 402, String(r.reason), LIMIT_TEXT[String(r.reason)] || 'Not available.');
        run = id;
      }
      apiKey = SHARED_KEY;
    }
    const client = new Anthropic({ apiKey, timeout: 140_000, maxRetries: 1 });

    if (phase === 'plan') {
      const p = readPlan(body);
      const out = shapePlan(await ask(client, [{ type: 'text', text: planText(p) }]));
      if (!out) throw new ModelFailure('model_error', 'Claude’s first recipe was incomplete. Try again.');
      return reply(origin, 200, { ok: true, run, visitorLeft, ownKey: !!userKey, ...out });
    }

    const c = readCritique(body);
    const final = c.round >= c.rounds;
    const out = shapeCritique(await ask(client, [
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: c.image } },
      { type: 'text', text: critiqueText(c) },
    ]), final);
    if (!out) throw new ModelFailure('model_error', 'Claude’s critique was incomplete. Try again.');
    return reply(origin, 200, { ok: true, run, ...out });
  } catch (e) {
    if (e instanceof BadRequest) return fail(origin, 400, 'bad_request', e.message);
    if (e instanceof ModelFailure) return fail(origin, 502, e.code, e.message);
    if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
      return userKey
        ? fail(origin, 401, 'bad_key', 'Anthropic did not accept that API key.')
        : fail(origin, 503, 'server_key', 'The shared key was not accepted. Add your own Anthropic API key to keep going.');
    }
    if (e instanceof Anthropic.RateLimitError) return fail(origin, 429, 'busy', 'Claude is busy right now. Try again in a minute.');
    if (e instanceof Anthropic.APIError) return fail(origin, 502, 'model_error', `Claude returned an error (${e.status ?? 'network'}). Try again.`);
    console.error('neoleo-autonomous', phase, (e as Error).message);
    return fail(origin, 500, 'server_error', 'Something went wrong on the server. Try again.');
  }
});
