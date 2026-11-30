// Supabase Edge Function: send a PDF (invoice / statement / report) to a customer or supplier on WhatsApp
// using the WhatsApp Business Cloud API. Secrets stay on the server - never in the web page.
//
// Required secrets (Supabase dashboard -> Edge Functions -> Secrets):
//   WHATSAPP_TOKEN            permanent access token of your Meta system user
//   WHATSAPP_PHONE_NUMBER_ID  default "Phone number ID"; an Admin Profile in the app can supply its own.
//                             The function checks with Meta that the ID belongs to the number chosen in the app.
// Optional:
//   WHATSAPP_TEMPLATE         approved template name (header = Document, body has 2 variables). Needed to message
//                             customers who have not written to you in the last 24 hours. Leave empty to send a plain
//                             document message (works only inside the 24-hour window, handy for testing).
//   WHATSAPP_TEMPLATE_LANG    template language code, default "en"
//   WHATSAPP_TEST_MODE        "on" = testing with Meta's free test number (+1 555 ...). The app's number is then not
//                             compared with the sender, and WHATSAPP_PHONE_NUMBER_ID must be the test number's ID.
//                             It refuses every other number. Delete this secret before real use.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const GRAPH = "https://graph.facebook.com/v21.0";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    // only signed-in staff may send
    const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: { user } } = await supa.auth.getUser();
    if (!user) return json({ ok: false, error: "Not signed in" }, 401);

    const { from, phoneNumberId, to, name, text, filename, pdf } = await req.json();
    const testMode = Deno.env.get("WHATSAPP_TEST_MODE") === "on";
    const token = Deno.env.get("WHATSAPP_TOKEN"), pid = String((!testMode && phoneNumberId) || Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") || "");
    if (!token || !/^\d+$/.test(pid)) return json({ ok: false, error: "WhatsApp is not configured yet (missing token or Phone number ID)" });

    // never send from a different number than the one chosen in the app
    const info = await fetch(`${GRAPH}/${pid}?fields=display_phone_number`, { headers: { Authorization: `Bearer ${token}` } });
    const infoj = await info.json();
    if (!info.ok) return json({ ok: false, error: "Could not check the sending number: " + (infoj?.error?.message ?? info.status) });
    const full = String(infoj.display_phone_number ?? "").replace(/\D/g, ""), actual = full.slice(-10);
    if (testMode) {
      if (!/^1555\d{7}$/.test(full)) return json({ ok: false, error: "Test mode works only with Meta's test number. Delete the WHATSAPP_TEST_MODE secret to use a real number." });
    } else if (actual !== String(from ?? "").replace(/\D/g, "").slice(-10)) return json({ ok: false, error: `Sender mismatch: this Phone number ID belongs to ${actual || "another number"}` });
    if (!/^91\d{10}$/.test(String(to))) return json({ ok: false, error: "Invalid WhatsApp number" });
    if (!pdf || String(pdf).length > 7_000_000) return json({ ok: false, error: "PDF missing or too large" });
    const file = String(filename || "document.pdf").replace(/[^\w.\- ]/g, "_");

    // 1) upload the PDF to WhatsApp
    const bin = Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0));
    const fd = new FormData();
    fd.append("messaging_product", "whatsapp");
    fd.append("type", "application/pdf");
    fd.append("file", new Blob([bin], { type: "application/pdf" }), file);
    const up = await fetch(`${GRAPH}/${pid}/media`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd });
    const upj = await up.json();
    if (!up.ok || !upj.id) return json({ ok: false, error: "Upload failed: " + (upj?.error?.message ?? up.status) });

    // 2) send it
    const clean = (t: string, max: number) => String(t ?? "").replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim().slice(0, max);
    const tpl = Deno.env.get("WHATSAPP_TEMPLATE");
    const message = tpl
      ? {
        messaging_product: "whatsapp", to, type: "template",
        template: {
          name: tpl, language: { code: Deno.env.get("WHATSAPP_TEMPLATE_LANG") || "en" },
          components: [
            { type: "header", parameters: [{ type: "document", document: { id: upj.id, filename: file } }] },
            { type: "body", parameters: [{ type: "text", text: clean(name, 60) || "Customer" }, { type: "text", text: clean(text, 900) || "Please find your document attached." }] },
          ],
        },
      }
      : { messaging_product: "whatsapp", to, type: "document", document: { id: upj.id, filename: file, caption: String(text ?? "").slice(0, 1000) } };
    const r = await fetch(`${GRAPH}/${pid}/messages`, {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(message),
    });
    const rj = await r.json();
    if (!r.ok) return json({ ok: false, error: rj?.error?.message ?? "WhatsApp rejected the message" });
    return json({ ok: true, id: rj?.messages?.[0]?.id, test: testMode ? full : undefined });
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message ?? e) });
  }
});
