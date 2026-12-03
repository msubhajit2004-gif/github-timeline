# GitHub Timeline

Turn any public GitHub profile into a clean, chronological record of its repositories — names, creation dates, descriptions, languages and stars, grouped by year.

It is designed to be shared: the URL keeps the looked-up username (`?u=torvalds`), and the results print cleanly if you need a PDF.

## Run it

```bash
npm start
```

Then open <http://localhost:3000>. The server listens on `127.0.0.1` by default; set `PORT` or `HOST` if you need a different address (`HOST=0.0.0.0` lets you try it on a phone over your local network).

There is no build step and no framework. `index.html` can also be opened directly, though the tiny included server is recommended because it adds security headers and keeps the browser in a normal `http://` environment for history, clipboard and storage APIs.

Requirements: Node.js 18 or newer (only for the optional local server). The page itself is plain HTML, CSS and JavaScript; no `npm install` is required.

## What it does

- **Looks up a profile** by username or pasted GitHub URL. Invalid usernames are rejected before a request is made; unknown profiles get a clear warning.
- **Lists public repositories only**, newest first by default. Archived repositories and forks are labelled. Each entry shows its creation date, description, language, stars and forks.
- **Summarises repositories by creation year** with an interactive bar chart. Click a year to filter the timeline; click it again — or use “Show all” — to clear the filter.
- **Sorts** by newest, oldest, or most starred. “Most starred” switches to a single ranked list.
- **Shares** the current profile through a `?u=` link and a copy-link button. Browser back/forward works.
- **Caches responses** in `localStorage` for 15 minutes to reduce GitHub API usage.
- **Degrades carefully**: loading skeletons, empty states, rate-limit messages, keyboard focus states, reduced-motion support, and a print stylesheet.

## Data and the GitHub API

The app uses the public [GitHub REST API](https://docs.github.com/en/rest) without authentication:

1. `GET /users/{username}` for the profile and repository count.
2. `GET /users/{username}/repos?per_page=100&page=n&sort=created&direction=desc` for the repositories.

Up to five pages (500 repositories) are read. If a profile has more, the interface says that the 500 most recently created repositories are shown.

Unauthenticated requests are limited to **60 requests per hour per IP**. A profile lookup generally costs one request for the profile plus one for every 100 repositories. Responses are cached for 15 minutes, which keeps repeated lookups cheap; the cache lives only in the visitor's browser. When GitHub's limit is reached, the app reports when it should reset.

Only data that is already public on GitHub is requested and displayed. No GitHub account or token is involved.

## Design notes

- Warm paper background, ink type and a terracotta accent; repository languages use their familiar GitHub colours.
- Fraunces for display type, Instrument Sans for reading, JetBrains Mono for dates and metadata (loaded from Google Fonts).
- Profile masthead and year rail on wide screens; a single readable column on phones. The timeline becomes a left-rule list on small screens.
- All API-provided text is escaped, repository and website links are restricted to safe `http(s)` URLs, and the local server sends a restrictive Content Security Policy.
- Built with semantic landmarks, a skip link, `aria-live` status updates, pressed states for filters and sorts, and reduced-motion-aware scrolling.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Page structure, inline icon sprite, loading and results scaffolding |
| `styles.css` | All presentation, responsive layouts, motion and print styles |
| `app.js` | Lookup, validation, API access, cache, rendering, filtering, URL sync |
| `server.js` | Zero-dependency local static server with security headers |
| `favicon.svg` | Timeline mark |

## Deploying

The site is fully static: publish `index.html`, `styles.css`, `app.js` and `favicon.svg` to any static host. `?u=` links work anywhere. `server.js` is only for local use; if you deploy to a host that supports custom response headers, mirror its CSP and security headers there.

## Limitations

- Only public repositories are available; private work cannot appear without authentication.
- The timeline uses each repository's creation date, not its latest release or push date.
- Profiles with more than 500 public repositories are summarised from the most recent 500.
- GitHub's anonymous rate limit is shared by everyone on the same IP address, so a busy network can exhaust it temporarily.
