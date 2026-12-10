const express = require("express");
const cors = require("cors");
const canvasService = require("./services/canvasService"); // relative to this file: on Azure the folder is wwwroot
const billing = require("./services/billing");

const app = express();

app.disable("x-powered-by"); // don't advertise the framework
app.set("trust proxy", 1);   // Azure's front end adds the visitor's IP; use it for rate limiting

app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin"
  });
  next();
});

// ---------------------------------------------------------------------------
// STRIPE WEBHOOK: Stripe calls this after a payment. It must read the raw body
// (before express.json below) so the signature can be checked; unsigned calls are rejected.
// ---------------------------------------------------------------------------
app.post("/stripe-webhook", express.raw({ type: "application/json", limit: "1mb" }), async (req, res) => {
  if (!billing.verifyStripeSignature(req.body, req.get("stripe-signature"), process.env.STRIPE_WEBHOOK_SECRET)) {
    return res.status(400).json({ error: "Bad signature" });
  }
  let event;
  try { event = JSON.parse(req.body.toString("utf8")); } catch (e) { return res.status(400).json({ error: "Bad JSON" }); }
  const session = event.data && event.data.object;
  const paid =
    (event.type === "checkout.session.completed" && session.payment_status === "paid") ||
    event.type === "checkout.session.async_payment_succeeded"; // bank payments that clear later
  try {
    if (paid) await billing.grantFromSession(session);
    res.json({ received: true });
  } catch (err) {
    console.error("Webhook failed:", err.message);
    // A 5xx makes Stripe retry later; a bad session (4xx) never will succeed, so don't ask for retries
    res.status(err.status >= 400 && err.status < 500 ? 200 : 500).json({ error: err.message });
  }
});

app.use(express.json({ limit: "20kb" })); // tokens and feed links are tiny

// Only our own site may call the API from a browser (Azure's CORS setting does the same; this is the backup)
const ALLOWED_ORIGINS = new Set([
  "https://deadlinr.app",
  "https://www.deadlinr.app",
  "https://all-in-1-b8acdzcyhyhxdpen.centralus-01.azurewebsites.net"
]);
app.use(cors({ origin: (origin, cb) => cb(null, !origin || ALLOWED_ORIGINS.has(origin)) }));

// Each visitor gets a limited number of Canvas calls, so nobody can use this server to flood Canvas
// shortcut: counts live in memory and reset when the app restarts; move to Redis if this runs on several instances
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 60;
const hits = new Map();
setInterval(() => hits.clear(), RATE_WINDOW_MS).unref();
function rateLimit(req, res, next) {
  const n = (hits.get(req.ip) || 0) + 1;
  hits.set(req.ip, n);
  if (n > RATE_MAX) return res.status(429).json({ error: "Too many requests. Try again in a few minutes." });
  next();
}
app.use(["/courses", "/assignments", "/unfinishedHomework", "/ics", "/checkout", "/claim-edu"], rateLimit);

// ---------------------------------------------------------------------------
// ACCOUNTS: the page sends the student's login token as "X-User-Token" (Authorization already carries the Canvas token).
// Canvas sync is free, but only for signed-in students, so the server isn't an open relay to Canvas.
// ---------------------------------------------------------------------------
async function requireUser(req, res, next) {
  if (req.method === "OPTIONS") return next();
  try {
    const ent = await billing.entitlementFor(req.get("X-User-Token"));
    if (!ent) return res.status(403).json({ error: "Please sign in again." });
    next();
  } catch (err) {
    console.error("Login check failed:", err.message);
    res.status(502).json({ error: "Couldn't check your login. Try again." });
  }
}
app.use(["/courses", "/assignments", "/unfinishedHomework", "/ics"], requireUser);

// One free semester of Pro for a confirmed .edu email, once per address
app.post("/claim-edu", async (req, res) => {
  try {
    const ent = await billing.entitlementFor(req.get("X-User-Token"));
    if (!ent) return res.status(403).json({ error: "Please sign in again." });
    res.json({ paidUntil: await billing.claimEduSemester(ent) });
  } catch (err) {
    if (err.status !== 400 && err.status !== 409) console.error("Edu claim failed:", err.message);
    res.status(err.status === 400 || err.status === 409 ? err.status : 502)
      .json({ error: err.status === 400 || err.status === 409 ? err.message : "Couldn't start your free semester. Try again." });
  }
});

// Starts a Stripe payment page for the signed-in student
app.post("/checkout", async (req, res) => {
  try {
    const ent = await billing.entitlementFor(req.get("X-User-Token"));
    if (!ent) return res.status(403).json({ error: "Please sign in again." });
    const origin = req.get("Origin");
    const site = ALLOWED_ORIGINS.has(origin) ? origin : "https://deadlinr.app";
    res.json({ url: await billing.createCheckout(ent, String((req.body && req.body.plan) || ""), site) });
  } catch (err) {
    console.error("Checkout failed:", err.message);
    res.status(err.status === 400 ? 400 : 502).json({ error: err.status === 400 ? err.message : "Couldn't start checkout. Try again." });
  }
});

require("dotenv").config();

// ---------------------------------------------------------------------------
// WEBSITE: serves the HTML/CSS/JS pages from this folder.
// The deploy uploads the whole folder, so only the site's own files are public;
// server code, services/, node_modules, .git, package files and tests never are.
// ---------------------------------------------------------------------------
const PUBLIC_FILES = new Set([
  "index.html", "homework.css", "homework.js", "theme.css", "theme.js",
  "gcal-sync.js", "sync.js", "file-text.js", "404.html", "plans.js"
]);

// Old addresses (before the folder tidy-up), and folder pages typed without the trailing slash
app.get(/^\/Calender(\/.*)?$/i, (req, res) => res.redirect(301, "/calendar/"));
app.get(/^\/Settings\/SettingsIndex\.html$/i, (req, res) => res.redirect(301, "/settings/"));
app.get(/^\/classes\/ClassIndex\.html$/i, (req, res) => res.redirect(301, "/classes/"));
app.get(/^\/(calendar|login|pricing|settings|classes)$/, (req, res) => res.redirect(301, req.path + "/"));
const PUBLIC_DIRS = new Set(["classes", "calendar", "settings", "legal", "login", "pricing"]);
const serveSite = express.static(__dirname, { index: "index.html", dotfiles: "deny", redirect: false });

function isPublicPath(urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath); } catch (e) { return false; }
  // No "..", ".", backslashes or empty segments, so a path can't step outside an allowed folder
  if (p.includes("\\") || /(^|\/)\.{1,2}(\/|$)/.test(p) || p.includes("//")) return false;
  p = p.replace(/^\//, "");
  if (p === "" || PUBLIC_FILES.has(p)) return true;
  const parts = p.split("/");
  return parts.length > 1 && PUBLIC_DIRS.has(parts[0]) && !/\.test\.js$/i.test(p);
}

app.use((req, res, next) => {
  if ((req.method === "GET" || req.method === "HEAD") && isPublicPath(req.path)) return serveSite(req, res, next);
  next();
});

app.get("/health", (req, res) => {
  res.send("Homework Tracker API Online");
});

// calling courses from canvasServices
app.post("/courses", async (req, res) => {  try {
  const { token } = req.body;
  const courses = await canvasService.getCourses(token);    res.json(courses);
  } catch (err) {
    console.error(err.message);
    res.status(err.status === 401 ? 401 : 500).json({
      error: err.message
    });
  }
});

// calling assignments from canvasServices
// The page sends the student's token as "Authorization: Bearer <token>"
function bearerToken(req) {
  const m = String(req.headers.authorization || "").match(/^Bearer\s+(\S+)$/i);
  return m ? m[1] : "";
}

app.get("/assignments", async (req, res) => {
  try {
    const assignments =
      await canvasService.getAssignments(bearerToken(req));

    res.json(assignments);
  } catch (err) {
    console.error(err.message);

    res.status(err.status === 401 ? 401 : 500).json({
      error: err.message
    });
  }
});

app.get("/unfinishedHomework", async (req, res) => {
  try {
    const assignments =
      await canvasService.getAssignments(bearerToken(req));

    const unfinished = assignments.filter(
      assignment =>
        assignment.dueDate &&
        !assignment.submitted
    );

    res.json(unfinished);
  } catch (err) {
    console.error(err.message);

    res.status(err.status === 401 ? 401 : 500).json({
      error: err.message
    });
  }
});

// Your school's Canvas address (fixed, never taken from user input)
const CANVAS_BASE =
  process.env.CANVAS_BASE_URL || 'https://lawrencetech.instructure.com';

// ---------------------------------------------------------------------------
// CANVAS CALENDAR FEED: Canvas doesn't allow browsers to fetch its .ics feed from
// another site, so the page sends the feed link here and gets the text back.
// Only Canvas calendar-feed links are fetched, so this can't be used to reach other sites.
// Never log the link: it works like a password for the student's calendar.
// ---------------------------------------------------------------------------
const ICS_MAX_BYTES = 5 * 1024 * 1024;

function isCanvasFeedUrl(raw) {
  let u;
  try { u = new URL(String(raw || "")); } catch (e) { return false; }
  const host = u.hostname.toLowerCase();
  return u.protocol === "https:" && !u.port && !u.username && !u.password &&
    (host.endsWith(".instructure.com") || host === new URL(CANVAS_BASE).hostname) &&
    /^\/feeds\/calendars\/[\w.-]+\.ics$/.test(u.pathname);
}

app.post("/ics", async (req, res) => {
  const url = String((req.body && req.body.url) || "").trim();
  if (!isCanvasFeedUrl(url)) {
    return res.status(400).json({ error: "That isn't a Canvas calendar feed link." });
  }
  try {
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20000) });
    // Canvas answers a wrong or reset feed link with a 4xx
    if (!response.ok) return res.status(response.status < 500 ? 404 : 502).json({ error: "Canvas returned " + response.status });
    const text = await response.text();
    if (text.length > ICS_MAX_BYTES || !text.includes("BEGIN:VCALENDAR")) {
      return res.status(502).json({ error: "Canvas didn't send a calendar." });
    }
    res.type("text/calendar").send(text);
  } catch (err) {
    console.error("Calendar feed failed:", err.message); // message only, never the link
    res.status(502).json({ error: "Could not reach Canvas." });
  }
});

// Anything else: our own "page not found" page instead of a bare error
app.use((req, res) => {
  if (req.method === "GET" && req.accepts("html")) return res.status(404).sendFile(__dirname + "/404.html");
  res.status(404).json({ error: "Not found" });
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Canvas Bot running on ${PORT}`);
});
