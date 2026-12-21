import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Response } from "express";

/** Verify a private copy before sending headers so a concurrent rewrite cannot change the response. */
export async function sendVerifiedArtifact(
  source: string, expected: { size: number; sha256: string }, response: Response, setHeaders: () => void
): Promise<void> {
  const directory = await mkdtemp(path.join(tmpdir(), "scienceevolve-artifact-"));
  const file = path.join(directory, "content");
  const abort = new AbortController();
  const cancel = () => abort.abort();
  response.once("close", cancel);
  try {
    if (response.destroyed) return;
    const hash = createHash("sha256");
    let size = 0;
    const verify = new Transform({
      transform(chunk: Buffer, _encoding, done) {
        size += chunk.length;
        if (size > expected.size) { done(new Error("Artifact exceeds published size")); return; }
        hash.update(chunk);
        done(null, chunk);
      }
    });
    try {
      await pipeline(createReadStream(source), verify, createWriteStream(file, { flags: "wx", mode: 0o600 }), { signal: abort.signal });
    } catch (error) {
      if (abort.signal.aborted) return;
      if (size <= expected.size) throw error;
    }
    if (size !== expected.size || hash.digest("hex") !== expected.sha256) {
      response.status(409).json({ error: "Artifact bytes no longer match the published version" });
      return;
    }
    setHeaders();
    response.setHeader("Content-Length", String(size));
    if (response.req.method === "HEAD") { response.end(); return; }
    await pipeline(createReadStream(file), response, { signal: abort.signal });
  } finally {
    response.off("close", cancel);
    await rm(directory, { recursive: true, force: true });
  }
}
