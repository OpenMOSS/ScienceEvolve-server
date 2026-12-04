import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

let runtimeDirectory: string | undefined;

export function configureGlobalSystemPrompt(directory: string) {
  runtimeDirectory = directory;
}

export function readGlobalSystemPrompt(directory: string): string {
  try {
    return readFileSync(path.join(directory, "global-system-prompt.txt"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}

export async function saveGlobalSystemPrompt(directory: string, text: string) {
  const target = path.join(directory, "global-system-prompt.txt");
  const temporary = target + "." + randomUUID();
  try {
    await writeFile(temporary, text, { mode: 0o600 });
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
}

export function withGlobalSystemPrompt(prompt: string): string {
  const global = runtimeDirectory && readGlobalSystemPrompt(runtimeDirectory);
  return global ? `ScienceEvolve 全局系统规则：\n${global}\n\n${prompt}` : prompt;
}
