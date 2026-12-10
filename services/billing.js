/* Payments: Stripe Checkout + the Supabase "entitlements" table.
   Secrets come only from the server's environment (Azure → Environment variables), never the code:
     STRIPE_SECRET_KEY      sk_test_… / sk_live_…
     STRIPE_WEBHOOK_SECRET  whsec_…
     SUPABASE_SECRET_KEY    sb_secret_… (or the legacy service_role key); lets the server write entitlements */
const crypto = require("crypto");
const { PLANS, newPaidUntil } = require("../plans.js");

const SUPABASE_URL = "https://qfztdxmletqicttilhtb.supabase.co";
const SUPABASE_PUBLISHABLE = "sb_publishable_yBHrOuaTdOd3iqMG87vXgA_XWe_cpP8"; // public by design
const PRODUCT_NAME = "HW Tracker Pro";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

/* ---------- Supabase ---------- */

// The signed-in user's own entitlement, read with THEIR login token. Supabase checks the token,
// so a bad or expired one fails here. Returns null for a bad token, else { user, plan, paidUntil, active }.
async function entitlementFor(accessToken) {
  if (!accessToken) return null;
  const headers = { apikey: SUPABASE_PUBLISHABLE, Authorization: "Bearer " + accessToken };
  const userRes = await fetch(SUPABASE_URL + "/auth/v1/user", { headers });
  if (userRes.status === 401 || userRes.status === 403) return null;
  if (!userRes.ok) throw httpError(502, "Supabase returned " + userRes.status);
  const user = await userRes.json();
  const rowRes = await fetch(SUPABASE_URL + "/rest/v1/entitlements?select=plan,paid_until", { headers });
  if (!rowRes.ok) throw httpError(502, "Supabase returned " + rowRes.status);
  const row = (await rowRes.json())[0] || {};
  return {
    user: { id: user.id, email: user.email, emailConfirmed: !!(user.email_confirmed_at || user.confirmed_at) },
    plan: row.plan || "free",
    paidUntil: row.paid_until || null,
    active: !!row.paid_until && new Date(row.paid_until) > new Date()
  };
}

function adminHeaders() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw httpError(500, "SUPABASE_SECRET_KEY is not set");
  const h = { apikey: key, "Content-Type": "application/json" };
  if (key.startsWith("eyJ")) h.Authorization = "Bearer " + key; // legacy service_role keys are JWTs
  return h;
}

async function readEntitlement(userId) {
  const res = await fetch(SUPABASE_URL + "/rest/v1/entitlements?select=plan,paid_until,last_session_id&user_id=eq." + userId, { headers: adminHeaders() });
  if (!res.ok) throw httpError(502, "Supabase returned " + res.status);
  return (await res.json())[0] || null;
}

async function writeEntitlement(row) {
  const res = await fetch(SUPABASE_URL + "/rest/v1/entitlements?on_conflict=user_id", {
    method: "POST",
    headers: Object.assign(adminHeaders(), { Prefer: "resolution=merge-duplicates,return=minimal" }),
    body: JSON.stringify(row)
  });
  if (!res.ok) throw httpError(502, "Supabase returned " + res.status + ": " + (await res.text()));
}

/* ---------- Stripe ---------- */

async function stripe(path, params) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw httpError(500, "STRIPE_SECRET_KEY is not set");
  const res = await fetch("https://api.stripe.com/v1" + path, {
    method: "POST",
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params)
  });
  const data = await res.json();
  if (!res.ok) throw httpError(502, "Stripe: " + ((data.error && data.error.message) || res.status));
  return data;
}

// Returns the Stripe-hosted payment page URL for this user and plan
async function createCheckout(ent, plan, siteUrl) {
  const p = PLANS[plan];
  if (!p) throw httpError(400, "Unknown plan");
  // Shown on the Stripe page; the real date is worked out again when the payment arrives
  const until = new Date(newPaidUntil(plan, new Date(), ent.paidUntil));
  const untilText = until.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/Detroit" });
  const session = await stripe("/checkout/sessions", {
    mode: "payment",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(p.cents),
    "line_items[0][price_data][product_data][name]": PRODUCT_NAME + " – " + p.name,
    "line_items[0][price_data][product_data][description]": "One-time payment. Pro access until " + untilText + ". Doesn't renew automatically.",
    client_reference_id: ent.user.id,
    "metadata[user_id]": ent.user.id,
    "metadata[plan]": plan,
    customer_email: ent.user.email || "",
    success_url: siteUrl + "/pricing/?paid=1",
    cancel_url: siteUrl + "/pricing/"
  });
  return session.url;
}

// Checks the Stripe-Signature header: "t=<time>,v1=<hmac>[,v1=…]", HMAC-SHA256 of "<time>.<raw body>"
function verifyStripeSignature(rawBody, header, secret, nowSeconds) {
  if (!secret || !header || !Buffer.isBuffer(rawBody)) return false;
  let t = null;
  const sigs = [];
  for (const part of String(header).split(",")) {
    const [k, v] = part.split("=");
    if (k === "t") t = Number(v);
    else if (k === "v1" && v) sigs.push(v);
  }
  const now = nowSeconds === undefined ? Math.floor(Date.now() / 1000) : nowSeconds;
  if (!t || Math.abs(now - t) > 300) return false; // reject old (replayed) messages
  const expected = crypto.createHmac("sha256", secret).update(t + "." + rawBody.toString("utf8")).digest("hex");
  return sigs.some(s => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}

// Records a finished payment. Safe to call twice for the same session (Stripe retries messages).
async function grantFromSession(session) {
  const userId = session.client_reference_id || (session.metadata && session.metadata.user_id);
  const plan = session.metadata && session.metadata.plan;
  if (!UUID.test(userId || "") || !PLANS[plan]) throw httpError(400, "Session is missing a user or plan");
  if (session.amount_total !== PLANS[plan].cents || session.currency !== "usd") throw httpError(400, "Paid amount doesn't match the plan");
  const current = await readEntitlement(userId);
  if (current && current.last_session_id === session.id) return; // already recorded
  await writeEntitlement({
    user_id: userId,
    plan: plan,
    paid_until: newPaidUntil(plan, new Date(), current && current.paid_until),
    last_session_id: session.id
  });
}

/* ---------- Free semester for school (.edu) emails ---------- */

const EDU_EMAIL = /^[^@\s]+@([a-z0-9-]+\.)+edu$/i;

// "Jo.Smith+hw@Mail.School.edu" and "jo.smith@mail.school.edu" are the same inbox, so they share one free semester.
// Only a hash is kept, so the list of used addresses isn't a list of emails.
function eduEmailKey(email) {
  const [local, domain] = String(email).toLowerCase().split("@");
  return crypto.createHash("sha256").update(local.split("+")[0] + "@" + domain).digest("hex");
}

// Gives one semester of Pro (same length as the $10 pass) to a signed-in student whose .edu email is confirmed.
// Supabase only confirms an email after the student opens the link sent to it, which proves they use that school inbox.
// shortcut: someone with several real .edu inboxes can claim once per inbox.
async function claimEduSemester(ent) {
  const email = ent.user.email || "";
  if (!EDU_EMAIL.test(email)) throw httpError(400, "The free semester is for school emails ending in .edu.");
  if (!ent.user.emailConfirmed) throw httpError(400, "Confirm your email first, then try again.");
  // Recording the address first means two clicks at once can't both get a semester (the hash is the primary key)
  const res = await fetch(SUPABASE_URL + "/rest/v1/edu_trials", {
    method: "POST",
    headers: Object.assign(adminHeaders(), { Prefer: "return=minimal" }),
    body: JSON.stringify({ email_hash: eduEmailKey(email), user_id: ent.user.id })
  });
  if (res.status === 409) throw httpError(409, "This school email has already used its free semester.");
  if (!res.ok) throw httpError(502, "Supabase returned " + res.status + ": " + (await res.text()));
  try {
    const current = await readEntitlement(ent.user.id);
    const paidUntil = newPaidUntil("semester", new Date(), current && current.paid_until);
    await writeEntitlement({ user_id: ent.user.id, plan: "edu", paid_until: paidUntil });
    return paidUntil;
  } catch (err) {
    // Pro wasn't saved: free the address again so the student can retry
    await fetch(SUPABASE_URL + "/rest/v1/edu_trials?email_hash=eq." + eduEmailKey(email), { method: "DELETE", headers: adminHeaders() }).catch(() => {});
    throw err;
  }
}

module.exports = { entitlementFor, createCheckout, verifyStripeSignature, grantFromSession, claimEduSemester, eduEmailKey, EDU_EMAIL };
