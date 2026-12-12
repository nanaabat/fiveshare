import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);

export type ImageKind = "photo" | "flyer" | "excluded";

/**
 * A photo is people or a scene. A flyer is a graphic or a page of type.
 * The decision is Tesseract's confident word count plus OpenCV's DNN face
 * detector and HOG person detector (scripts/judge.py). A file that cannot
 * be read is excluded, never treated as a photo.
 */
export async function classifyImage(buffer: Buffer): Promise<{ kind: ImageKind; words: number; faces: number; score: number }> {
  const dir = await mkdtemp(path.join(tmpdir(), "fs-img-"));
  const file = path.join(dir, "image.jpg");
  try {
    await writeFile(file, buffer);
    const { stdout } = await exec("python3", [path.join(process.cwd(), "scripts/judge.py"), file], {
      encoding: "utf8",
      timeout: 30000,
    });
    const [kind, words, faces] = stdout.trim().split(/\s+/);
    if (kind !== "photo" && kind !== "flyer" && kind !== "excluded") return { kind: "excluded", words: 0, faces: 0, score: 1 };
    return { kind, words: Number(words) || 0, faces: Number(faces) || 0, score: Number(faces) || 0 };
  } catch {
    return { kind: "excluded", words: 0, faces: 0, score: 1 };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
