import { after } from "next/server";
import { SignJWT, importPKCS8 } from "jose";
import { sql } from "../lib/db.js";
import { requireUser } from "../lib/auth.js";
import { body, ok } from "../lib/http.js";
import { pushDeviceSchema } from "../lib/validation.js";
import { ownerAlertDefaults } from "../lib/settings-config.js";

// Notifications go through Firebase Cloud Messaging. FIREBASE_SERVICE_ACCOUNT
// holds the service account's JSON key, as it is or in base64. Without it
// nothing is sent and phones are not asked for permission.
function account() {
  const text = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!text) return null;
  try {
    const value = JSON.parse(text.startsWith("{") ? text : Buffer.from(text, "base64").toString("utf8"));
    return value.project_id && value.client_email && value.private_key ? value : null;
  } catch {
    return null;
  }
}
export const pushReady = () => Boolean(account());

// A busy or slow moment at Google is no reason to lose a notification. Trying
// again cannot show it twice: the phone replaces one with the same tag.
const PAUSES = [1000, 4000];
async function patient(url, options) {
  for (let attempt = 0; ; attempt++) {
    let response, problem;
    try {
      response = await fetch(url, { ...options, signal: AbortSignal.timeout(10000) });
      if (response.status !== 429 && response.status < 500) return response;
    } catch (error) {
      problem = error;
    }
    if (attempt === PAUSES.length) {
      if (response) return response;
      throw problem;
    }
    await new Promise((resolve) => setTimeout(resolve, PAUSES[attempt]));
  }
}

let access = null;
async function accessToken(key) {
  if (access?.email === key.client_email && access.until > Date.now()) return access.token;
  const uri = key.token_uri || "https://oauth2.googleapis.com/token";
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/firebase.messaging" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(key.client_email).setAudience(uri).setIssuedAt().setExpirationTime("1h")
    .sign(await importPKCS8(key.private_key, "RS256"));
  const response = await patient(uri, { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  if (!response.ok) throw new Error(`Google sign-in for notifications failed (${response.status})`);
  const { access_token: token, expires_in: seconds } = await response.json();
  access = { email: key.client_email, token, until: Date.now() + (seconds - 120) * 1000 };
  return token;
}

// The phone sends its address each time the app opens, because it can change.
export async function pushDevices(request) {
  const user = await requireUser(), { token } = pushDeviceSchema.parse(await body(request));
  await sql`
    insert into pos.push_devices (token, user_id, token_version) values (${token}, ${user._id}, ${user.tokenVersion})
    on conflict (token) do update set user_id = excluded.user_id, token_version = excluded.token_version`;
  return ok(null, "This phone gets notifications");
}

// To every phone where a staff member is still signed in. Runs after the
// customer has their answer, and a failure here never touches the order.
// A phone without a connection still gets it within `hours` of coming back.
export const notifyStaff = (message, hours = 4) => send(message, "table-orders", sql``, hours);

// To the admins' phones, if Settings asks for this kind of news ("refunds" or
// "cash"). Not to the person who just did it. The tag starts with "owner-", so
// opening the Orders page does not clear it.
export function notifyOwners(kind, { tag, by, ...message }) {
  if (!pushReady()) return;
  after(async () => {
    try {
      const [row] = await sql`select data->'ownerAlerts' as alerts from pos.settings where _id = 'shop'`;
      if ({ ...ownerAlertDefaults, ...row?.alerts }[kind])
        await send({ ...message, tag: `owner-${tag}` }, "owner-alerts", sql`and u.role = 'ADMIN' and u._id <> ${String(by)}`);
    } catch (error) {
      console.error("Owner notification failed:", error.message);
    }
  });
}

async function send({ title, text, path, tag }, channel, only, hours = 24) {
  const key = account();
  if (!key) return;
  try {
    const devices = await sql`
      select d.token from pos.push_devices d join pos.users u on u._id = d.user_id
      where u.active and u.token_version = d.token_version and d.updated_at > now() - interval '60 days' ${only} limit 200`;
    if (!devices.length) return;
    const bearer = await accessToken(key), at = String(Date.now()), gone = [], failed = [];
    await Promise.all(devices.map(async ({ token }) => {
      try {
        const response = await patient(`${process.env.FCM_ENDPOINT || "https://fcm.googleapis.com"}/v1/projects/${key.project_id}/messages:send`, {
          method: "POST",
          headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
          body: JSON.stringify({ message: {
            token, notification: { title, body: text }, data: { path, id: tag, at },
            android: { priority: "HIGH", ttl: `${hours * 3600}s`, notification: { channel_id: channel, tag, sound: "default" } },
          } }),
        });
        if (response.ok) return;
        const { error } = await response.json().catch(() => ({}));
        const codes = [error?.status, ...(error?.details || []).map((detail) => detail.errorCode)];
        // The app was removed from that phone, or reinstalled.
        if (codes.includes("UNREGISTERED") || codes.includes("SENDER_ID_MISMATCH")) gone.push(token);
        else failed.push(codes.find(Boolean) || response.status);
      } catch (error) {
        failed.push(error.name);
      }
    }));
    if (gone.length) await sql`delete from pos.push_devices where token = any(${gone}::text[])`;
    if (failed.length) console.error(`Notification (${channel}) not sent to ${failed.length} of ${devices.length} phones: ${[...new Set(failed)].join(", ")}`);
  } catch (error) {
    console.error(`Notification (${channel}) failed:`, error.message);
  }
}
