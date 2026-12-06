// access-codes — accounts, roles and access codes.
//
// An access code is the account's Supabase password: 10 characters from an
// alphabet without look-alikes, stored normalized (uppercase, no dash) and shown
// as XXXXX-XXXXX. Keep the alphabet in sync with src/accessCode.ts.
//
// Roles: Delegate, Chair, Admin, Sec Member. Admin and Sec Member have the same
// powers (public.is_admin() says the same in the database).
// Committees: public.committees. Input may be a code ("UNSC"), a name, or a
// common variant ("CSW", "SC (Jr)", "Harry Potter"); it is stored as the code.
//
// POST { action: "reset", user_id, send?: boolean }
//   Chairs: delegates in their own committee. Admins: anyone.
//   → { code, email, emailed }
//
// POST { action: "people" }                                                 — admins
//   → { people: [{ id, email, role, committee, delegation, full_name, position, onboarded, soddy_uses, last_sign_in_at }] }
//
// POST { action: "update_person", user_id, role?, committee?, delegation?, full_name?, position? }   — admins
//   → { person }
//
// POST { action: "delete_person", user_id }                                 — admins
//   Removes the account entirely. → { ok: true }
//
// POST { action: "issue", people: [{ email, committee, role?, delegation?, name?, position? }], send?: boolean }
//   Admins only, up to 100 per call. Creates missing accounts, updates existing
//   ones, gives everyone a fresh code, and when send is true emails it.
//   → { results: [{ email, status: "created" | "updated" | "error", code?, emailed, error? }] }
//
// Emails (Loops): delegates get LOOPS_TRANSACTIONAL_ID ("SODMUN V access code (with guide link)"); chairs and the
// secretariat get LOOPS_STAFF_ID (falls back to the delegate email if unset).
// Secrets: LOOPS_API_KEY, LOOPS_TRANSACTIONAL_ID, LOOPS_STAFF_ID, SITE_URL (optional).

import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const LENGTH = 10;
const SITE_URL = (Deno.env.get("SITE_URL") ?? "https://app.sodmun.com").replace(/\/$/, "");
const MAX_BATCH = 100;
const ROLES = ["Delegate", "Chair", "Admin", "Sec Member"];
const ADMIN_ROLES = ["Admin", "Sec Member"];
const PERSON_COLS = "id, email, role, committee, delegation, full_name, position, onboarded, soddy_uses";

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
  while (out.length < LENGTH) {
    for (const b of crypto.getRandomValues(new Uint8Array(32))) {
      if (b < limit && out.length < LENGTH) out.push(ALPHABET[b % ALPHABET.length]);
    }
  }
  return out.join("");
}
const pretty = (c: string) => `${c.slice(0, 5)}-${c.slice(5)}`;
const link = (email: string, c: string) => `${SITE_URL}/login#email=${encodeURIComponent(email)}&code=${c}`;
const clean = (v: unknown, max = 80) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");

// ── committees ──
type Committee = { code: string; name: string };
const squash = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
const ALIASES: Record<string, string> = {
  csw: "UNCSW", uncsw: "UNCSW",
  odcjr: "UNODC Jr", unodcjr: "UNODC Jr", odc: "UNODC Jr", unodc: "UNODC Jr",
  scjr: "UNSC Jr", unscjr: "UNSC Jr", securitycounciljr: "UNSC Jr", securitycouncil: "UNSC",
  harrypotter: "HP", hp: "HP", formula1: "F1", whitehouse: "TWH", thewhitehouse: "TWH",
  ga1: "GA1", ga2: "GA2", disec: "GA1", ecofin: "GA2", sec: "Secretariat", secretariat: "Secretariat",
};
function resolver(list: Committee[]) {
  const map = new Map<string, string>();
  for (const c of list) { map.set(squash(c.code), c.code); map.set(squash(c.name), c.code); }
  for (const [k, v] of Object.entries(ALIASES)) if (list.some(c => c.code === v)) map.set(k, v);
  return (input: unknown): string | null => {
    const s = squash(String(input ?? ""));
    if (!s) return null;
    return map.get(s) ?? map.get(s.replace(/^the/, "")) ?? null;
  };
}

// ── email ──
type Who = { email: string; role: string; committee: string; delegation?: string | null; full_name?: string | null; position?: string | null };
async function emailCode(p: Who, code: string, committees: Committee[]): Promise<string | null> {
  const key = Deno.env.get("LOOPS_API_KEY");
  const delegateId = Deno.env.get("LOOPS_TRANSACTIONAL_ID");
  const staffId = Deno.env.get("LOOPS_STAFF_ID");
  if (!key || !delegateId) return "Loops is not configured (LOOPS_API_KEY / LOOPS_TRANSACTIONAL_ID)";
  const committeeName = committees.find(c => c.code === p.committee)?.name ?? p.committee;
  const staff = p.role !== "Delegate";
  const isAdmin = ADMIN_ROLES.includes(p.role);
  const title = isAdmin ? (p.position || "a member of the Secretariat")
    : `${p.position || "Chair"}, ${committeeName}${p.committee !== committeeName ? ` (${p.committee})` : ""}`;
  const firstName = (p.full_name || "").split(" ")[0];

  const dataVariables = staff && staffId
    ? {
        greeting: firstName ? `Hi ${firstName},` : "Hello,",
        title,
        committee: isAdmin ? "Secretariat" : p.committee,
        roleNote: isAdmin
          ? "As part of the Secretariat you also have the Admin page: every account, committee and role, access codes, invites, the chat filter and announcements."
          : "From the portal you approve E-POI chits, read every resolution uploaded in your committee, speak to your committee in chat and give delegates a new code if they lose theirs.",
        accessCode: pretty(code),
        signInLink: link(p.email, code),
      }
    : {
        accessCode: pretty(code),
        signInLink: link(p.email, code),
        delegation: p.delegation ? (/^team\b/i.test(p.delegation) ? `a member of ${p.delegation}` : `the delegate of ${p.delegation}`) : staff ? title : "a delegate",
        committee: p.committee ?? "",
        committeeName: committeeName === p.committee ? committeeName : `${committeeName} (${p.committee})`,
      };
  const res = await fetch("https://app.loops.so/api/v1/transactional", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ transactionalId: staff && staffId ? staffId : delegateId, email: p.email, dataVariables }),
  });
  return res.ok ? null : `Loops ${res.status}: ${(await res.text()).slice(0, 200)}`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: { user } } = await asUser.auth.getUser();
  if (!user) return json({ error: "Please sign in again." }, 401);

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: me } = await admin.from("users").select("id, role, committee").eq("id", user.id).single();
  if (!me || me.role === "Delegate") return json({ error: "Only chairs and admins can manage access codes." }, 403);
  const isAdmin = ADMIN_ROLES.includes(me.role);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid request." }, 400); }

  const { data: committeeRows } = await admin.from("committees").select("code, name").order("sort");
  const committees = (committeeRows ?? []) as Committee[];
  const resolve = resolver(committees);

  // ── Reset one person's code ────────────────────────────────────────────
  if (body.action === "reset") {
    const { data: target } = await admin.from("users").select(PERSON_COLS).eq("id", body.user_id).single();
    if (!target) return json({ error: "That person wasn't found." }, 404);
    const allowed = isAdmin || (target.role === "Delegate" && target.committee === me.committee);
    if (!allowed) return json({ error: "You can only reset codes for delegates in your committee." }, 403);

    const code = newCode();
    const { error } = await admin.auth.admin.updateUserById(target.id, { password: code });
    if (error) return json({ error: "Couldn't reset that code. Try again." }, 500);
    let emailed = false, sendError: string | null = null;
    if (body.send) { sendError = await emailCode(target, code, committees); emailed = !sendError; }
    return json({ code: pretty(code), email: target.email, emailed, ...(sendError ? { error: sendError } : {}) });
  }

  if (!isAdmin) return json({ error: "Admins only." }, 403);

  // ── Everyone, with last sign-in ────────────────────────────────────────
  if (body.action === "people") {
    const { data: rows, error } = await admin.from("users").select(PERSON_COLS).order("committee").order("delegation");
    if (error) return json({ error: "Couldn't load people." }, 500);
    const lastSeen = new Map<string, string | null>();
    for (let page = 1; page <= 20; page++) {
      const { data } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      const users = data?.users ?? [];
      users.forEach((u) => lastSeen.set(u.id, u.last_sign_in_at ?? null));
      if (users.length < 1000) break;
    }
    return json({ people: (rows ?? []).map((r) => ({ ...r, last_sign_in_at: lastSeen.get(r.id) ?? null })), committees });
  }

  // ── Change role / committee / delegation / name / position ─────────────
  if (body.action === "update_person") {
    const patch: Record<string, string | null> = {};
    if (typeof body.role === "string") {
      if (!ROLES.includes(body.role)) return json({ error: `Role must be one of: ${ROLES.join(", ")}.` }, 400);
      if (body.user_id === me.id && !ADMIN_ROLES.includes(body.role)) return json({ error: "You can't remove your own admin role." }, 400);
      patch.role = body.role;
    }
    if (typeof body.committee === "string") {
      const c = resolve(body.committee);
      if (!c) return json({ error: `“${body.committee}” isn't a SODMUN committee.` }, 400);
      patch.committee = c;
    }
    for (const k of ["delegation", "full_name", "position"] as const) {
      if (typeof body[k] === "string") patch[k] = clean(body[k]) || null;
    }
    if (!Object.keys(patch).length) return json({ error: "Nothing to change." }, 400);
    const { data: person, error } = await admin.from("users").update(patch).eq("id", body.user_id).select(PERSON_COLS).single();
    if (error || !person) return json({ error: "Couldn't update that person." }, 500);
    return json({ person });
  }

  // ── Remove an account ──────────────────────────────────────────────────
  if (body.action === "delete_person") {
    if (body.user_id === me.id) return json({ error: "You can't remove your own account." }, 400);
    const { error } = await admin.auth.admin.deleteUser(body.user_id);   // users row goes with it (on delete cascade)
    if (error) return json({ error: "Couldn't remove that account." }, 500);
    return json({ ok: true });
  }

  // ── Create or update accounts in bulk ──────────────────────────────────
  if (body.action === "issue") {
    const people: any[] = Array.isArray(body.people) ? body.people.slice(0, MAX_BATCH) : [];
    if (!people.length) return json({ error: "No people to issue codes for." }, 400);

    const results = [];
    for (const raw of people) {
      const email = String(raw?.email ?? "").trim().toLowerCase();
      const role = clean(raw?.role) || "Delegate";
      const committee = resolve(raw?.committee);
      const p: Who = {
        email, role, committee: committee ?? "",
        delegation: clean(raw?.delegation) || null,
        full_name: clean(raw?.name ?? raw?.full_name) || null,
        position: clean(raw?.position) || null,
      };
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { results.push({ email, status: "error", emailed: false, error: "Invalid email" }); continue; }
      if (!ROLES.includes(role)) { results.push({ email, status: "error", emailed: false, error: `Unknown role “${role}”` }); continue; }
      if (raw?.committee && !committee) { results.push({ email, status: "error", emailed: false, error: `Unknown committee “${raw.committee}”` }); continue; }
      const code = newCode();
      try {
        const { data: existing } = await admin.from("users").select(PERSON_COLS).eq("email", email).maybeSingle();
        let status: "created" | "updated";
        let person: Who;
        if (existing) {
          const { error } = await admin.auth.admin.updateUserById(existing.id, { password: code });
          if (error) throw error;
          const patch: Record<string, string | null> = {};
          if (raw?.role) patch.role = role;
          if (committee) patch.committee = committee;
          for (const k of ["delegation", "full_name", "position"] as const) if (p[k]) patch[k] = p[k]!;
          if (existing.id === me.id && patch.role && !ADMIN_ROLES.includes(patch.role)) delete patch.role;
          if (Object.keys(patch).length) await admin.from("users").update(patch).eq("id", existing.id);
          person = { ...existing, ...patch } as Who;
          status = "updated";
        } else {
          if (!committee) throw new Error("Committee is required for new accounts");
          const { data: created, error } = await admin.auth.admin.createUser({ email, password: code, email_confirm: true });
          if (error || !created.user) throw error ?? new Error("Account not created");
          const { error: rowErr } = await admin.from("users").insert({
            id: created.user.id, email, role, committee, delegation: p.delegation, full_name: p.full_name, position: p.position,
            onboarded: role !== "Delegate",
          });
          if (rowErr) { await admin.auth.admin.deleteUser(created.user.id); throw rowErr; }
          person = p;
          status = "created";
        }
        const sendError = body.send ? await emailCode(person, code, committees) : null;
        results.push({ email, status, code: pretty(code), emailed: !!body.send && !sendError, ...(sendError ? { error: sendError } : {}) });
      } catch (e) {
        results.push({ email, status: "error", emailed: false, error: (e as Error)?.message ?? "Failed" });
      }
    }
    return json({ results });
  }

  return json({ error: "Unknown action." }, 400);
});
