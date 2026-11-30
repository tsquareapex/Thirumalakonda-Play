# Automatic WhatsApp sending (invoice / statement PDF)

The app calls the Supabase Edge Function `send-whatsapp` (code: `supabase/functions/send-whatsapp/index.ts`),
which sends the PDF through the WhatsApp Business Cloud API from the number saved in the app's **Admin Profile**.

## One-time setup
1. **Meta business account** - https://business.facebook.com -> create a business (PLYSOFTWARE).
2. **Developer app** - https://developers.facebook.com -> Create App -> type "Business" -> add the **WhatsApp** product.
3. **Add the sending number** - WhatsApp -> API Setup -> Add phone number -> the business's own number, verify by OTP.
   The number cannot stay on the normal WhatsApp app (the Business app "coexistence" option is the exception).
   Note the **Phone number ID** shown on the API Setup page.
4. **Permanent token** - Business Settings -> Users -> System users -> add one (Admin) -> Generate token with the
   permissions `whatsapp_business_messaging` and `whatsapp_business_management`, never expires. Copy it.
5. **Message template** (required to message people who have not written to you in the last 24 hours):
   WhatsApp Manager -> Message templates -> Create. Category **Utility**, name `plysoftware_document`, language English,
   Header type **Document**, Body: `Hello {{1}}, {{2}}  - PLYSOFTWARE`. Submit; approval usually takes minutes.
6. **Deploy the function** - Supabase dashboard -> Edge Functions -> Deploy a new function -> "Via Editor" ->
   name `send-whatsapp` -> paste `index.ts` -> turn **Verify JWT** OFF (the function checks the signed-in user itself) -> Deploy.
7. **Secrets** - Edge Functions -> Secrets (or Project Settings -> Edge Functions):
   - `WHATSAPP_TOKEN` = the permanent token
   - `WHATSAPP_PHONE_NUMBER_ID` = the Phone number ID
   - `WHATSAPP_TEMPLATE` = `plysoftware_document`
   - `WHATSAPP_TEMPLATE_LANG` = `en` (use `en_US` if you created the template that way)

## Choosing the sending number
In the app open **Admin Profile**, add the name, mobile number and level, and mark the profile as the WhatsApp sender.
To send automatically from that number it must be registered in your Meta account (step 3). Enter its Phone number ID in
the profile, or leave it empty to use the `WHATSAPP_PHONE_NUMBER_ID` secret. The token must have access to the number.
If the ID and the mobile number do not match, nothing is sent. The Meta test number will not match a profile's mobile number.

## Testing with Meta's test number (no real sending number needed)
1. In Meta, add the receiving phone to the test number's allowed list (up to 5) and send the sample message.
2. Set the secrets `WHATSAPP_TOKEN` = the temporary token, `WHATSAPP_PHONE_NUMBER_ID` = the **test** Phone number ID,
   `WHATSAPP_TEST_MODE` = `on`. Do not set `WHATSAPP_TEMPLATE`.
3. From the receiving phone, send "Hi" to the test number. This allows a plain PDF message for 24 hours.
4. In the app, add an Admin Profile (leave Phone number ID empty) and give a test customer the receiving phone's number.

The temporary token expires after a short time; generate a new one and update the secret when sending stops working.
**Before real use:** delete `WHATSAPP_TEST_MODE`, then set the real token, Phone number ID and template.

## Testing
Open a customer -> Statement -> **Send on WhatsApp (PDF)**. Every sent message is recorded in the `message_log` table.

## If something fails
The app shows the reason and falls back to opening WhatsApp manually with the PDF downloaded.
Common reasons: template not approved, wrong Phone number ID, number still registered on the normal WhatsApp app.
