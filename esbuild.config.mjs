import esbuild from "esbuild";
import process from "process";
import builtins from "builtin-modules";
import { copyFileSync, existsSync, mkdirSync } from "fs";
import { join } from "path";

const banner = `/*
Syncsidian - Obsidian plugin for Syncthing conflict resolution
*/`;

const prod = process.argv[2] === "production";

// Ensure dist directory exists
if (!existsSync("dist")) {
  mkdirSync("dist", { recursive: true });
}

// Copy WASM file to dist if it exists
const wasmSrc = "src/wasm/pkg/syncsidian_core_bg.wasm";
const wasmDest = "dist/syncsidian_core_bg.wasm";
if (existsSync(wasmSrc)) {
  copyFileSync(wasmSrc, wasmDest);
  console.log("Copied WASM file to dist/");
}

// Copy styles
const stylesSrc = "styles/styles.css";
const stylesDest = "dist/styles.css";
if (existsSync(stylesSrc)) {
  copyFileSync(stylesSrc, stylesDest);
  console.log("Copied styles to dist/");
}

const context = await esbuild.context({
  banner: {
    js: banner,
  },
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: [
    "obsidian",
    "electron",
    "@codemirror/autocomplete",
    "@codemirror/collab",
    "@codemirror/commands",
    "@codemirror/language",
    "@codemirror/lint",
    "@codemirror/search",
    "@codemirror/state",
    "@codemirror/view",
    "@lezer/common",
    "@lezer/highlight",
    "@lezer/lr",
    ...builtins,
  ],
  format: "cjs",
  target: "es2020",
  logLevel: "info",
  sourcemap: prod ? false : "inline",
  treeShaking: true,
  outfile: "dist/main.js",
  minify: prod,
  define: {
    "process.env.NODE_ENV": prod ? '"production"' : '"development"',
  },
  loader: {
    ".wasm": "file",
  },
});

if (prod) {
  await context.rebuild();
  process.exit(0);
} else {
  await context.watch();
}
