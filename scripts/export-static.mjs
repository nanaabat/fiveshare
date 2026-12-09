import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const hold = path.join(root, ".static-hold");
const moves = [
  [path.join(root, "src/app/api"), path.join(hold, "api")],
  [path.join(root, "src/middleware.ts"), path.join(hold, "middleware.ts")],
];

function relocate(from, to) {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.renameSync(from, to);
}

for (const [from, to] of moves) relocate(from, to);

const child = spawn("npx", ["next", "build"], {
  stdio: "inherit",
  env: { ...process.env, STATIC_EXPORT: "1", NEXT_PUBLIC_STATIC: "1" },
});

child.on("exit", (code) => {
  for (const [from, to] of moves) relocate(to, from);
  fs.rmSync(hold, { recursive: true, force: true });
  process.exit(code ?? 1);
});
