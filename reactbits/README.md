# React Bits island

The landing headline's accent word uses **EchoText** from
[React Bits](https://reactbits.dev), fetched from the public registry in the
`JS-CSS` variant. `EchoText.jsx` and `EchoText.css` are the upstream component
files; `hero-echo.css` only adapts the component to the site's editorial
typography.

`entry.jsx` mounts the component into `.hero-accent`. It is bundled to
`assets/reactbits.js` and `assets/reactbits.css`, which are committed so the
site still runs with `npm start` and no install step.

The bundle uses [Preact](https://preactjs.com)'s React-compatible runtime
instead of the full React DOM package. That keeps the enhancement small
(about 27 KB minified) while running the real React Bits component.

Rebuild after changing the island:

```bash
npm install
npm run build:island
```

Run the build from the project root. The output is written to `assets/`.

The plain word remains in `index.html`, so the headline still works with
JavaScript disabled, and the component itself respects reduced-motion
settings. See `THIRD_PARTY_NOTICES.md` for licenses.
