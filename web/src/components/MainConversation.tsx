import { useEffect, useRef } from "react";
import type { Project } from "../types";
import type { MainConversationReceipt } from "../../../server/src/internal/shared/main-conversation.js";

function ControlReceipt({ receipt }: { receipt: MainConversationReceipt }) {
  if (receipt.tool === "state_stop_agent") {
    const state = { requested: "停止已提交，等待确认", stopped: "已执行，已确认停止", failed: "停止失败" }[receipt.status];
    return <div className="main-control-receipt"><strong>{state} · {receipt.agentId}</strong>
      <small>目标调用 {receipt.invocationId}</small>{receipt.reason && <span>{receipt.reason}</span>}
      {receipt.effectiveAt && <small>确认时间　{new Date(receipt.effectiveAt).toLocaleString()}</small>}</div>;
  }
  const state = { pending: "已提交，等待生效", applied: "已生效", failed: "执行失败", needs_resubmission: "需要重新提交",
    withdrawn: "已撤回", replaced: "已替换" }[receipt.status];
  const modelLabel = receipt.status === "pending" ? "生效后使用模型" : receipt.status === "applied" ? "使用模型" : "提议使用模型";
  return <div className="main-control-receipt"><strong>Workflow {state}{receipt.appliedRevision && ` · 版本 ${receipt.appliedRevision}`}</strong>
    {receipt.targets.length > 0 && <span>影响范围　{receipt.targets.join("、")}</span>}
    {receipt.models.map(change => <span key={change.agentId}>{change.agentId} {modelLabel} {change.model}</span>)}
    {receipt.explanation && <span>{receipt.explanation}</span>}
    {receipt.reason && <span>{receipt.reason}</span>}
    {receipt.effectiveAt ? <small>生效时间　{new Date(receipt.effectiveAt).toLocaleString()}</small>
      : <small>提交时间　{new Date(receipt.submittedAt).toLocaleString()}</small>}</div>;
}

export function MainConversation({ project, active }: { project: Project; active: boolean }) {
  const { mainConversation, userInputs, userIntervention } = project;
  const transcript = useRef<HTMLElement>(null);
  const following = useRef(true);
  useEffect(() => {
    const element = transcript.current;
    if (active && following.current && element) element.scrollTop = element.scrollHeight;
  }, [active, mainConversation, userInputs, userIntervention]);

  let queued = 0;
  const entries = (mainConversation ?? []).map(message => {
    const delivery = message.status === "queued" ? `已排队 · 第 ${++queued} 条，已保存，等待 Main 接收`
      : message.status === "replied" ? "Main 已回复" : message.status === "failed" ? "处理失败"
      : message.status === "unknown" ? "处理结果未确认" : message.receivedAt ? "Main 已收到" : "正在投递给 Main";
    return { id: message.id, time: message.createdAt, content: <>
      <p className="project-interaction-user-message">{message.message}</p>
      <small>{delivery}</small>
      {message.reply && <div><strong>Main</strong><p>{message.reply}</p></div>}
      {message.receipts?.map(receipt => <ControlReceipt key={receipt.requestId} receipt={receipt} />)}
      {message.error && <p role="status">{message.error}</p>}
    </> };
  });
  for (const input of userInputs ?? []) {
    entries.push({ id: input.id, time: input.createdAt, content: <>
      <p className="project-interaction-user-message">{input.message}</p>
      <small>{input.status === "delivered" ? "Main 已收到指令" : "指令已排队，等待 Main 接收"}</small>
    </> });
  }
  if (userIntervention) {
    entries.push({ id: userIntervention.id, time: userIntervention.requestedAt,
      content: <div><strong>Main</strong><p>{userIntervention.message}</p></div> });
    if (userIntervention.status === "answered" && userIntervention.response && userIntervention.answeredAt) {
      entries.push({ id: userIntervention.id + "-reply", time: userIntervention.answeredAt,
        content: <p className="project-interaction-user-message">{userIntervention.response}</p> });
    }
  }
  if (!entries.length) return null;
  entries.sort((a, b) => Date.parse(a.time) - Date.parse(b.time));
  return <section className="main-conversation" aria-label="与 Main 的对话记录" ref={transcript}
    onScroll={({ currentTarget }) => { following.current = currentTarget.scrollHeight - currentTarget.scrollTop - currentTarget.clientHeight < 30; }}>
    <ol>{entries.map(entry => <li key={entry.id}>{entry.content}</li>)}</ol>
  </section>;
}
