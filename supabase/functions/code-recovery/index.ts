// code-recovery — "Lost your code?" without passwords.
//
// POST { action: "request", email }                     — public (deploy with --no-verify-jwt)
//   Emails a one-time link (Supabase recovery token, 1 hour) through Loops.
//   Always answers { ok: true } so it never reveals who is registered.
//   At most one email per person every 2 minutes (users.last_reset_at).
//
// POST { action: "redeem" }                              — signed in (the link signs you in first)
//   Gives the signed-in person a fresh access code; the old one stops working.
//   → { code, email, role, onboarded }
//
// Secrets: LOOPS_API_KEY, LOOPS_RECOVERY_ID, optional SITE_URL (https://app.sodmun.com).
// Keep the code alphabet in sync with src/accessCode.ts and access-codes.

import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const SITE_URL = (Deno.env.get("SITE_URL") ?? "https://app.sodmun.com").replace(/\/$/, "");
const THROTTLE_MS = 2 * 60 * 1000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

function newCode(): string {
  const out: string[] = [];
  const limit = 256 - (256 % ALPHABET.length);
  while (out.length < 10) {
    for (const b of crypto.getRandomValues(new Uint8Array(32))) {
      if (b < limit && out.length < 10) out.push(ALPHABET[b % ALPHABET.length]);
    }
  }
  return out.join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid request." }, 400); }

  // ── Email a one-time link ─────────────────────────────────────────────
  if (body.action === "request") {
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ ok: true });

    const { data: person } = await admin.from("users").select("id, last_reset_at").eq("email", email).maybeSingle();
    if (!person) return json({ ok: true });
    if (person.last_reset_at && Date.now() - new Date(person.last_reset_at).getTime() < THROTTLE_MS) return json({ ok: true });
    await admin.from("users").update({ last_reset_at: new Date().toISOString() }).eq("id", person.id);

    const { data: gen, error } = await admin.auth.admin.generateLink({ type: "recovery", email });
    const token = gen?.properties?.hashed_token;
    if (error || !token) { console.error("generateLink failed", error?.message); return json({ ok: true }); }

    const key = Deno.env.get("LOOPS_API_KEY"), id = Deno.env.get("LOOPS_RECOVERY_ID");
    if (!key || !id) { console.error("Loops is not configured"); return json({ ok: true }); }
    const res = await fetch("https://app.loops.so/api/v1/transactional", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        transactionalId: id,
        email,
        dataVariables: { email, resetLink: `${SITE_URL}/reset#token_hash=${encodeURIComponent(token)}` },
      }),
    });
    if (!res.ok) console.error("Loops", res.status, (await res.text()).slice(0, 200));
    return json({ ok: true });
  }

  // ── Swap the signed-in person's code for a fresh one ──────────────────
  if (body.action === "redeem") {
    const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: { user } } = await asUser.auth.getUser();
    if (!user?.email) return json({ error: "This link has expired. Ask for a new one." }, 401);

    const code = newCode();
    const { error } = await admin.auth.admin.updateUserById(user.id, { password: code });
    if (error) return json({ error: "Couldn't make a new code. Try the link again." }, 500);
    const { data: me } = await admin.from("users").update({ last_reset_at: null }).eq("id", user.id)
      .select("role, onboarded").maybeSingle();
    return json({ code: `${code.slice(0, 5)}-${code.slice(5)}`, email: user.email, role: me?.role ?? null, onboarded: me?.onboarded ?? true });
  }

  return json({ error: "Unknown action." }, 400);
});
