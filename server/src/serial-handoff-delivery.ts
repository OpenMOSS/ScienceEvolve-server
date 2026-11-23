import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { HarnessRuntimeError } from "./harness-runtime/errors.js";
import type { ProjectStorage } from "./storage.js";
import type { AgentRunResult, HandoffRecord, ProjectState } from "./types.js";
import { redactTrace } from "./utils.js";

interface HandoffDelivery {
  storage: ProjectStorage;
  state: ProjectState;
  source: HandoffRecord;
  recipient: string;
  recipientInvocationId: string;
  signal: AbortSignal;
  render(body: string): string;
  remaining(inbox: string): number;
  rewrite(input: { invocationId: string; taskSessionId: string; resumeThreadId: string; message: string }): Promise<AgentRunResult>;
  record(message: string, data: Record<string, unknown>): Promise<void>;
}

async function originalTaskSession({ storage, state, source, signal }: HandoffDelivery) {
  let taskSessionId: string | undefined;
  let originalThread: string | undefined;
  await storage.replayEvents(state.id, 0, event => {
    if (event.agent !== source.agent || event.data?.invocationId !== source.invocationId) return;
    if (event.type === "agent.completed" && typeof event.data.threadId === "string") originalThread = event.data.threadId;
    if (event.type === "invocation.completed" && typeof event.data.executionId === "string") {
      taskSessionId = event.data.executionId;
      return false;
    }
  }, signal);
  signal.throwIfAborted();
  const session = taskSessionId ? state.taskSessionRefs?.[taskSessionId] : undefined;
  const resumeThreadId = taskSessionId ? state.taskSessionIds?.[taskSessionId] : undefined;
  if (!taskSessionId || !session?.durable || !resumeThreadId || (originalThread && originalThread !== resumeThreadId) ||
      session.harnessId !== state.agents[source.agent]?.harness) throw new Error("无法确认原作者的任务会话。");
  return { taskSessionId, resumeThreadId };
}

async function reserveRewrite(file: string, text: string): Promise<boolean> {
  try {
    await fs.writeFile(file, text, { flag: "wx", mode: 0o600 });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  }
}

/** An immutable business handoff owns one rewrite request across receivers
 * and restarts. Both versions retain independent readable paths. */
export async function shortenSerialHandoff(input: HandoffDelivery): Promise<string> {
  const { storage, state, source, recipient, signal } = input;
  const rewriteId = "inv_" + createHash("sha256").update(`handoff-rewrite:${source.invocationId}`).digest("hex").slice(0, 32);
  const identity = { sourceAgent: source.agent, sourceInvocationId: source.invocationId, rewriteInvocationId: rewriteId,
    recipient, recipientInvocationId: input.recipientInvocationId };
  try {
    const originalPath = await storage.savedHandoffPath(state.id, source.invocationId, source.agent);
    const requestPath = path.join(await storage.invocationRuntimePath(state.id, source.invocationId), "handoff-rewrite-request.md");
    const facts = { ...identity, originalPath, requestPath };
    const reference = `\n\n完整交接原文（${source.agent} / ${source.invocationId}）：${originalPath}`;
    const available = input.remaining(input.render(reference));
    if (available < 1) throw new Error("即使移除交接正文，接收方的其他必需输入和原文引用也已占满预算。");

    const existing = await fs.lstat(requestPath).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return undefined;
    });
    if (existing && !existing.isFile()) throw new Error(`简写请求记录不是常规文件：${requestPath}`);
    if (!existing) {
      const session = await originalTaskSession(input);
      const originalBytes = Buffer.byteLength(source.body ?? source.markdown);
      const suggestedBytes = Math.max(1, Math.min(4000, Math.floor(available / 2)));
      const message = `你的交接有 ${originalBytes} 字节，超过 ${recipient} 本轮可用的输入预算。请直接回复短版，只写结论、关键证据路径、风险和下一位要决定的事项，建议在 ${suggestedBytes} 个 UTF-8 字节内。详细推导、代码和负结果保留在原文：${originalPath}。无需重做已完成的操作。`;
      const reservation = [message, `原调用 ${source.invocationId}`, `原任务 ${session.taskSessionId}`,
        `简写调用 ${rewriteId}`, `接收调用 ${input.recipientInvocationId}`].join("\n");
      signal.throwIfAborted();
      if (await reserveRewrite(requestPath, reservation + "\n")) {
        await input.record(`交接超过 ${recipient} 的输入预算，正在请求 ${source.agent} 在原会话中简写。`,
          { ...facts, taskSessionId: session.taskSessionId, originalBytes, available, handoffRewrite: "requested" });
        const result = await input.rewrite({ ...session, invocationId: rewriteId, message });
        signal.throwIfAborted();
        if (result.threadId !== session.resumeThreadId || !result.handoff?.trim() || result.controlActions?.length)
          throw new Error("未收到原会话可确认的简写正文。");
        const shortPath = await storage.writeHandoff(state, source.agent, rewriteId, result.handoff + reference);
        await input.record("原作者已返回交接短版，正在核对接收预算。", { ...facts, shortPath,
          taskSessionId: session.taskSessionId, shortBytes: Buffer.byteLength(result.handoff), handoffRewrite: "returned" });
      }
    }

    // A saved answer can be reused after a receiver crash. A request without
    // an answer may have reached its author and cannot receive another wakeup.
    const short = await storage.readHandoff(state.id, rewriteId, source.agent).catch(cause => {
      throw new Error(`已记录简写请求，尚无可验证的答复。请检查 ${requestPath}。`, { cause });
    });
    if (!short.endsWith(reference) || !short.slice(0, -reference.length).trim()) throw new Error("交接短版缺少正文或原文关联。");
    const inbox = input.render(short);
    const headroom = input.remaining(inbox);
    if (headroom < 0) throw new Error(`原作者的短版仍超出输入预算（估算超出 ${-headroom}）。已保留两版并停止自动重写。`);
    return inbox;
  } catch (cause) {
    signal.throwIfAborted();
    const reason = redactTrace(cause instanceof Error ? cause.message : String(cause)).slice(0, 1200);
    throw new HarnessRuntimeError("CONTEXT_INJECTION_LIMIT_EXCEEDED",
      `${source.agent} → ${recipient} 交接未交付（原调用 ${source.invocationId}）：${reason}`, identity,
      { source: "inputs", retryable: false, cause });
  }
}
