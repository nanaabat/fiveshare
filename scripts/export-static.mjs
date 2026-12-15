// Static export of the Fiveshare Netflix-style app into ./out (Cloudflare Pages).
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
fs.rmSync(path.join(root, "out"), { recursive: true, force: true });
if (!process.env.NEXT_PUBLIC_API_BASE) console.warn("warning: NEXT_PUBLIC_API_BASE is empty; sign-in, RSVP and chat will be disabled");
const child = spawn("npx", ["next", "build"], { stdio: "inherit", env: { ...process.env, STATIC_EXPORT: "1", NEXT_PUBLIC_STATIC: "1" } });
child.on("exit", (code) => {
  if (code === 0) {
    const out = path.join(root, "out");
    const nested = path.join(out, "404", "index.html");
    if (!fs.existsSync(path.join(out, "404.html")) && fs.existsSync(nested)) fs.copyFileSync(nested, path.join(out, "404.html"));
    fs.writeFileSync(path.join(out, "_headers"), [
      "/data/*", "  Cache-Control: public, max-age=300", "  Access-Control-Allow-Origin: *",
      "/media/*", "  Cache-Control: public, max-age=604800", "  Access-Control-Allow-Origin: *", // the share sheet draws photos onto a canvas, which needs CORS
      "/_next/static/*", "  Cache-Control: public, max-age=31536000, immutable",
      "/*", "  X-Content-Type-Options: nosniff", "  Referrer-Policy: strict-origin-when-cross-origin",
      "",
    ].join("\n"));
  }
  process.exit(code ?? 1);
});
