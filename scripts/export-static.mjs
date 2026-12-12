import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const hold = path.join(root, ".static-hold");
const moves = [
  [path.join(root, "src/app/api"), path.join(hold, "api")],
  [path.join(root, "src/middleware.ts"), path.join(hold, "middleware.ts")],
];

const pageFiles = [
  "src/app/page.tsx",
  "src/app/boston/page.tsx",
  "src/app/account/page.tsx",
  "src/app/signup/page.tsx",
  "src/app/login/page.tsx",
  "src/app/saved/page.tsx",
  "src/app/events/page.tsx",
  "src/app/search/page.tsx",
  "src/app/events/[id]/page.tsx",
].map((file) => path.join(root, file));

const originals = new Map();

function patchPages() {
  for (const file of pageFiles) {
    const source = fs.readFileSync(file, "utf8");
    originals.set(file, source);
    const next = source
      .replace(
        'export const dynamic = process.env.STATIC_EXPORT === "1" ? "force-static" : "force-dynamic";',
        'export const dynamic = "force-static";',
      )
      .replace(
        'export const dynamicParams = process.env.STATIC_EXPORT === "1" ? false : true;',
        "export const dynamicParams = false;",
      );
    if (next === source) throw new Error(`No static config to patch in ${file}`);
    fs.writeFileSync(file, next);
  }
}

function restorePages() {
  for (const [file, source] of originals) fs.writeFileSync(file, source);
}

function relocate(from, to) {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.renameSync(from, to);
}

for (const [from, to] of moves) relocate(from, to);
patchPages();

const child = spawn("npx", ["next", "build"], {
  stdio: "inherit",
  env: { ...process.env, STATIC_EXPORT: "1", NEXT_PUBLIC_STATIC: "1" },
});

child.on("exit", (code) => {
  for (const [from, to] of moves) relocate(to, from);
  fs.rmSync(hold, { recursive: true, force: true });
  restorePages();
  if (code === 0) ensureNotFound();
  process.exit(code ?? 1);
});

function ensureNotFound() {
  const out = path.join(root, "out");
  const file = path.join(out, "404.html");
  if (fs.existsSync(file)) return;
  const nested = path.join(out, "404", "index.html");
  const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
  const home = base ? `${base}/` : "/";
  if (fs.existsSync(nested)) {
    fs.copyFileSync(nested, file);
    return;
  }
  fs.writeFileSync(
    file,
    `<!doctype html><html><head><meta charset="utf-8"><title>Not found</title><meta http-equiv="refresh" content="0; url=${home}"></head><body><p>That page is not here. <a href="${home}">Back home</a></p></body></html>`,
  );
}
