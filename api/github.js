const USERNAME_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
const API_ROOT = "https://api.github.com";

// Simple in-memory cache for warm local/serverless instances (15 min TTL).
const memoryCache = new Map();
const MEMORY_TTL_MS = 15 * 60 * 1000;

function validateGitHubPath(rawPath) {
  if (typeof rawPath !== "string") {
    return null;
  }
  let parsed;
  try {
    parsed = new URL(rawPath, API_ROOT);
  } catch {
    return null;
  }
  if (parsed.origin !== API_ROOT) return null;

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length === 2 && segments[0] === "users") {
    const login = decodeURIComponent(segments[1]);
    if (!USERNAME_RE.test(login)) return null;
    return `/users/${encodeURIComponent(login)}`;
  }

  if (
    segments.length === 3 &&
    segments[0] === "users" &&
    segments[2] === "repos"
  ) {
    const login = decodeURIComponent(segments[1]);
    if (!USERNAME_RE.test(login)) return null;
    const page = Number(parsed.searchParams.get("page") || "1");
    if (!Number.isInteger(page) || page < 1 || page > 5) return null;
    return (
      `/users/${encodeURIComponent(login)}/repos` +
      `?per_page=100&page=${page}&sort=created&direction=desc`
    );
  }

  if (segments.length === 2 && segments[0] === "search" && segments[1] === "users") {
    const q = String(parsed.searchParams.get("q") || "").trim();
    if (!q || q.length > 40) return null;
    const perPage = Number(parsed.searchParams.get("per_page") || "6");
    if (!Number.isInteger(perPage) || perPage < 1 || perPage > 8) return null;
    return `/search/users?q=${encodeURIComponent(q)}&per_page=${perPage}`;
  }

  return null;
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, {
      "Content-Type": "application/json; charset=utf-8",
      Allow: "GET, HEAD",
      "Cache-Control": "no-store"
    });
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  let requestedPath = "";
  try {
    const reqUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    requestedPath = reqUrl.searchParams.get("path") || "";
  } catch {
    requestedPath = "";
  }

  const safePath = validateGitHubPath(requestedPath);
  if (!safePath) {
    res.writeHead(400, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    });
    res.end(JSON.stringify({ error: "Invalid GitHub API path" }));
    return;
  }

  const cached = memoryCache.get(safePath);
  if (cached && Date.now() - cached.savedAt < MEMORY_TTL_MS) {
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600",
      "X-Timeline-Proxy": "1",
      "X-Timeline-Cache": "HIT"
    });
    res.end(req.method === "HEAD" ? undefined : cached.body);
    return;
  }

  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "github-timeline-app"
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  let upstream;
  try {
    upstream = await fetch(`${API_ROOT}${safePath}`, { headers });
  } catch {
    res.writeHead(502, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    });
    res.end(JSON.stringify({ error: "Failed to reach GitHub API" }));
    return;
  }

  const body = await upstream.text();
  const outHeaders = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": upstream.ok
      ? "public, s-maxage=900, stale-while-revalidate=3600"
      : "no-store",
    "X-Timeline-Proxy": "1",
    "X-Timeline-Cache": "MISS"
  };

  const reset = upstream.headers.get("x-ratelimit-reset");
  if (reset) outHeaders["x-ratelimit-reset"] = reset;
  const remaining = upstream.headers.get("x-ratelimit-remaining");
  if (remaining) outHeaders["x-ratelimit-remaining"] = remaining;

  if (upstream.ok) {
    memoryCache.set(safePath, { body, savedAt: Date.now() });
    if (memoryCache.size > 200) {
      const oldestKey = memoryCache.keys().next().value;
      memoryCache.delete(oldestKey);
    }
  }

  res.writeHead(upstream.status, outHeaders);
  res.end(req.method === "HEAD" ? undefined : body);
};
