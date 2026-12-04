// Bundles the editor into ../editor/editor.js, which Jekyll serves as a static file.
// Run `npm run build` after changing anything in src/.
import * as esbuild from "esbuild";

const watch = process.argv.includes("--watch");

const options = {
  entryPoints: ["src/main.js"],
  bundle: true,
  format: "iife",
  target: ["es2020"],
  minify: !watch,
  legalComments: "eof",
  outfile: "../editor/editor.js",
  logLevel: "info",
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
} else {
  await esbuild.build(options);
}
