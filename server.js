const express = require("express");
const cors = require("cors");
const canvasService = require("./services/canvasService"); // relative to this file: on Azure the folder is wwwroot

const app = express();

app.use(express.json());
app.use(cors());

require("dotenv").config();

app.get("/cors-test", (req, res) => {
    res.json({
        cors: "working"
    });
});

app.get("/version", (req, res) => {
  res.send("backend version 2");
});

// ---------------------------------------------------------------------------
// WEBSITE: serves the HTML/CSS/JS pages from this folder.
// The deploy uploads the whole folder, so only the site's own files are public;
// server code, services/, node_modules, .git, package files and tests never are.
// ---------------------------------------------------------------------------
const PUBLIC_FILES = new Set([
  "index.html", "style.css", "theme.css", "theme.js", "script.js",
  "GCalSync.js", "sync.js", "fileText.js"
]);
const PUBLIC_DIRS = new Set(["classes", "Calender", "Settings", "legal", "Theme", "login"]);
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

// ---------------------------------------------------------------------------
// BACKUP SYNC: uses the student's Canvas browser session instead of an API token.
// Browsers can't attach Canvas cookies to a cross-origin request themselves, so the
// pasted Cookie text is POSTed here and THIS server calls Canvas with it.
// Never log req.body or the cookie, and never store it.
// ---------------------------------------------------------------------------
const CANVAS_BASE =
  process.env.CANVAS_BASE_URL || "https://lawrencetech.instructure.com"; // fixed host, never from user input

async function canvasGetAll(path, cookie) {
  let url = CANVAS_BASE + path;
  const out = [];

  while (url) {
    const response = await fetch(url, {
      headers: {
        Cookie: cookie,
        Accept: "application/json+canvas-string-ids, application/json"
      },
      redirect: "manual"
    });

    // Expired/invalid sessions come back as 401, 403, or a redirect to the login page
    if ([301, 302, 303, 307, 308, 401, 403].includes(response.status)) {
      const err = new Error("SESSION_EXPIRED");
      err.code = "SESSION_EXPIRED";
      throw err;
    }
    if (!response.ok) {
      throw new Error("Canvas returned " + response.status);
    }

    out.push(...(await response.json()));

    // Follow Canvas pagination via the Link header
    const link = response.headers.get("link") || "";
    const next = link.split(",").find(p => p.includes('rel="next"'));
    const match = next && next.match(/<([^>]+)>/);
    url = match && match[1].startsWith(CANVAS_BASE) ? match[1] : null;
  }

  return out;
}

app.post("/unfinishedHomeworkSession", async (req, res) => {
  const cookie = String((req.body && req.body.cookie) || "").trim();

  if (!cookie || /[\r\n]/.test(cookie) || cookie.length > 8000) {
    return res.status(400).json({ error: "Missing or invalid cookie text." });
  }

  try {
    const courses = await canvasGetAll(
      "/api/v1/courses?enrollment_state=active&per_page=100",
      cookie
    );

    const unfinished = [];

    for (const course of courses) {
      if (!course.name) continue; // restricted courses come back without a name

      const assignments = await canvasGetAll(
        `/api/v1/courses/${course.id}/assignments?include[]=submission&order_by=due_at&per_page=100`,
        cookie
      );

      for (const a of assignments) {
        const submitted =
          !!a.submission &&
          ["submitted", "graded"].includes(a.submission.workflow_state);

        if (!a.due_at || submitted) continue;

        // Same fields as /unfinishedHomework so the front end can reuse its code
        unfinished.push({
          id: a.id,
          courseName: course.name,
          title: a.name,
          dueDate: a.due_at,
          submitted: false
        });
      }
    }

    res.json(unfinished);
  } catch (err) {
    if (err.code === "SESSION_EXPIRED") {
      return res.status(401).json({
        error: "Your Canvas session expired. Log in to Canvas again and recopy the cookie."
      });
    }
    console.error("Session sync failed:", err.message); // message only, never the cookie
    res.status(502).json({ error: "Could not reach Canvas." });
  }
});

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

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Canvas Bot running on ${PORT}`);
});
