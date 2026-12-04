// Supabase Edge Function: lets an ADMIN create and manage login IDs and passwords for employees,
// from the "User Logins" screen of the app.
//
// Why a function: creating logins needs Supabase's private service key. That key exists only inside this
// function (Supabase provides it automatically as SUPABASE_SERVICE_ROLE_KEY) and is never put in the web page.
//
// Who may use it: only a signed-in person whose Admin Profile has Level = Admin and the same login email.
// Everyone else is refused here, whatever the web page shows.
//
// Deploy: Supabase dashboard -> Edge Functions -> Deploy a new function -> name it "manage-users",
// paste this file, keep "Verify JWT" ON. No secrets to add.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    // 1) who is calling?
    const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: { user } } = await asUser.auth.getUser();
    if (!user?.email) return json({ ok: false, error: "Not signed in" }, 401);

    // 2) is the caller an Admin? (read as the signed-in user, so no extra database permission is needed; profiles are rows in "employees" with role "admin|Level|sender|pnid|email|title|signature")
    const svc = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: rows, error: qe } = await asUser.from("employees").select("role").like("role", "admin|Admin|%");
    if (qe) return json({ ok: false, error: "Could not check your profile: " + qe.message });
    const me = user.email.toLowerCase();
    if (!(rows ?? []).some((r: { role: string }) => String(r.role).split("|")[4]?.toLowerCase() === me)) {
      return json({ ok: false, error: "Only an Admin can manage logins. Your profile Level must be Admin and its login email must be " + user.email });
    }

    const body = await req.json();
    const okPass = (p: unknown) => typeof p === "string" && p.length >= 8 && p.length <= 72;

    if (body.action === "list") {
      const { data, error } = await svc.auth.admin.listUsers({ page: 1, perPage: 200 });
      if (error) return json({ ok: false, error: error.message });
      return json({ ok: true, users: data.users.map((u) => ({ id: u.id, email: u.email, created: u.created_at, last: u.last_sign_in_at })) });
    }
    if (body.action === "create") {
      const email = String(body.email ?? "").trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email)) return json({ ok: false, error: "Enter a valid email" });
      if (!okPass(body.password)) return json({ ok: false, error: "Password must be 8 to 72 characters" });
      const { data, error } = await svc.auth.admin.createUser({ email, password: body.password, email_confirm: true });
      if (error) return json({ ok: false, error: error.message });
      return json({ ok: true, id: data.user?.id });
    }
    if (body.action === "setPassword") {
      if (!okPass(body.password)) return json({ ok: false, error: "Password must be 8 to 72 characters" });
      const { error } = await svc.auth.admin.updateUserById(String(body.id), { password: body.password });
      return error ? json({ ok: false, error: error.message }) : json({ ok: true });
    }
    if (body.action === "remove") {
      if (String(body.id) === user.id) return json({ ok: false, error: "You cannot remove your own login" });
      const { error } = await svc.auth.admin.deleteUser(String(body.id));
      return error ? json({ ok: false, error: error.message }) : json({ ok: true });
    }
    return json({ ok: false, error: "Unknown action" });
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message ?? e) });
  }
});
