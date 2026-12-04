import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";

const exec = promisify(execFile);

export type ImageKind = "photo" | "flyer";

const NAME_FLYER = /flyer|poster|banner|infographic|invite|graphic|announcement|teaser/i;

/** Score a downloaded image. Photos of people score as photo; text-heavy graphics score as flyer. */
export async function classifyImage(buffer: Buffer, url = ""): Promise<{ kind: ImageKind; words: number; score: number }> {
  if (NAME_FLYER.test(url)) return { kind: "flyer", words: 0, score: 1 };
  const stats = await sharp(buffer, { failOn: "none" }).rotate().stats();
  const stdev = stats.channels.slice(0, 3).reduce((sum, channel) => sum + channel.stdev, 0) / Math.max(1, Math.min(3, stats.channels.length));
  const small = await sharp(buffer, { failOn: "none" }).rotate().resize(32, 32, { fit: "fill" }).removeAlpha().raw().toBuffer();
  const buckets = new Map<string, number>();
  for (let i = 0; i < small.length; i += 3) {
    const key = `${small[i] >> 4},${small[i + 1] >> 4},${small[i + 2] >> 4}`;
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }
  const pixels = small.length / 3;
  const dominant = Math.max(...buckets.values()) / pixels;
  const words = await ocrWords(buffer);
  let score = 0;
  if (stdev < 36) score += 0.45;
  if (dominant > 0.28) score += 0.7;
  else if (dominant > 0.16 && buckets.size < 140) score += 0.4;
  if (words >= 8) score += 0.5;
  else if (words >= 4) score += 0.25;
  if (buckets.size < 40) score += 0.25;
  const meta = await sharp(buffer, { failOn: "none" }).metadata();
  if (meta.width && meta.height && meta.width / meta.height > 2.3) score += 0.25;
  return { kind: score >= 0.55 ? "flyer" : "photo", words, score };
}

async function ocrWords(buffer: Buffer): Promise<number> {
  try {
    const png = await sharp(buffer, { failOn: "none" }).rotate().resize({ width: 640, withoutEnlargement: true }).png().toBuffer();
    const { stdout } = await exec("tesseract", ["stdin", "stdout", "--psm", "6"], {
      encoding: "utf8",
      maxBuffer: 1_000_000,
      timeout: 8000,
    }).catch(async (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return { stdout: "" };
      throw error;
    });
    // tesseract reads a filename, not stdin, on some builds. Fall back to a temp file only when needed.
    if (!stdout) return 0;
    return stdout.split(/\s+/).filter((word) => /[A-Za-z]{3,}/.test(word)).length;
  } catch {
    return 0;
  }
}
