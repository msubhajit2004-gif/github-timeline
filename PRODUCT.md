# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary:** Developers and creators sharing their own public GitHub history as a clean, chronological record.

## Product Purpose

Turn any public GitHub profile into a clean, chronological timeline of repositories grouped by year, so developers can share their body of work via a direct link (`?u=<username>`) or print/PDF.

## Positioning

A zero-auth, zero-backend-database editorial timeline of public GitHub repositories—focused on chronological storytelling, year-by-year summary, and shareable/printable output rather than live activity feeds or contribution graphs.

## Operating Context

- Accessed in a web browser via a shareable `?u=<username>` URL or by entering a username / GitHub profile URL.
- Also used via browser print / PDF export for portfolio or resume sharing.
- Backed by a zero-dependency local static server (`node server.js` on `127.0.0.1:3000`) or any static host.

## Capabilities and Constraints

- Looks up public GitHub profiles by username or pasted GitHub URL; validates usernames before requesting.
- Fetches up to 5 pages (500 most recently created public repositories) from the unauthenticated GitHub REST API (`60` requests/hour/IP).
- Caches responses in `localStorage` for 15 minutes; reports rate-limit reset times when exhausted.
- Interactive year bar chart to filter by creation year, plus sorting by newest, oldest, or most starred.
- Plain static HTML, CSS, and JavaScript (`index.html`, `styles.css`, `app.js`) with a prebuilt Preact/React Bits island (`assets/reactbits.js`, `assets/reactbits.css`) for the landing headline accent.

## Evidence on Hand

- Incumbent frontend in `index.html`, `styles.css`, `app.js`, `favicon.svg`, and `assets/`.
- No invented testimonials, metrics, or external claims.

## Product Principles

1. **Chronological clarity:** Repositories are organized by creation year so a developer's arc is immediately legible.
2. **Shareable by default:** Every lookup updates the `?u=` URL and supports clean printing/PDF output.
3. **Graceful degradation:** Loading skeletons, clear rate-limit/error states, reduced-motion support, and progressive enhancement for the hero island.
4. **Zero-friction access:** Works with any public GitHub username without sign-in or tokens.

## Accessibility & Inclusion

- Semantic landmarks, skip link, `aria-live` status updates, pressed states for filters/sorts, keyboard focus states, and `prefers-reduced-motion` support.
