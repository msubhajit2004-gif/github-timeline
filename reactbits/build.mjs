import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["reactbits/entry.jsx"],
  outfile: "assets/reactbits.js",
  bundle: true,
  minify: true,
  format: "iife",
  jsx: "automatic",
  target: ["es2019"],
  legalComments: "eof",
  define: { "process.env.NODE_ENV": '"production"' },
  alias: {
    react: "preact/compat",
    "react-dom": "preact/compat",
    "react/jsx-runtime": "preact/jsx-runtime"
  },
  banner: {
    js: "/*! React Bits EchoText (MIT + Commons Clause, https://reactbits.dev) · rendered with Preact's React-compatible runtime. */"
  }
});
