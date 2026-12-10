// Rebuilds the candidate bundle: `npm install && node build.cjs` -> out/cand_fix.js
// NOTE: source was reconstructed from the shipped minified bundle (semantically equivalent, not byte-identical).
const esbuild = require("esbuild");
const path = require("path");
esbuild.build({
  entryPoints: [path.join(__dirname, "src/entry.final.jsx")], bundle: true, format: "iife",
  loader: { ".jsx": "jsx" }, nodePaths: (process.env.NODE_PATH || "").split(":").filter(Boolean), define: { "process.env.NODE_ENV": '"production"' },
  minify: true, target: "es2018", logLevel: "error", outfile: path.join(__dirname, "out/cand_fix.js"),
}).then(() => console.log("built")).catch(e => { console.error(e.message); process.exit(1); });
