/* Since 2026-12-19 Autonomous Mode does not use this: it runs in the browser (js/ai/autonomous-core.js) and sends each
 * call to ATTAP's agent-ai with the reader's ATTAP sign-in. Kept so an old setting does not break anything.
 *
 * Autonomous Mode connection settings (before 2026-12-19).
 *
 * url  the neoleo-autonomous Supabase Edge Function:
 *      https://<project-ref>.supabase.co/functions/v1/neoleo-autonomous
 * key  the project's publishable (anon) key. It is meant to be public; the
 *      Anthropic key stays on the server and is never sent to the browser.
 *
 * Leave url empty and Autonomous Mode explains that it isn't connected yet.
 */
window.NEOLEO_AUTONOMOUS = {
  url: 'https://utpyilgqverroadazcrk.supabase.co/functions/v1/neoleo-autonomous',
  key: 'sb_publishable_s_XnYpkABlH6ghRdCGWIVA_4TPMuwrj'
};
