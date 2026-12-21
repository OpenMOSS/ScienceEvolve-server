import { useState } from "react";
import { type SearchNode, type SearchTreeActor } from "../../../server/src/internal/shared/search-tree";
import { Button } from "./Common";
import type { SearchTreeSummaryNode } from "./SearchTreeCanvas";

const executionLabels = { not_started: "待探索", running: "探索中", succeeded: "已完成", failed: "失败", unknown: "待核实" };
const labels = { note: "补充说明", evaluation: "评价", suggest_prune: "建议剪枝", prune: "剪枝", restore: "恢复分支",
  release: "解除认领", reassign: "改派", move: "移动子树", protect: "设为必做", unprotect: "取消必做" };
const who = (actor: SearchTreeActor) => actor.kind === "user" ? "用户" : actor.agentId;
export function SearchTreeDetails({ node, prunedBy, select, viewRevision }: { viewRevision: (revision: string) => void; node: SearchNode; prunedBy?: string; select: (id: string) => void }) {
  const status = node.execution?.status ?? "not_started";
  const owner = node.claim?.actor;
  const creator = node.created ? who(node.created.actor) : undefined;
  const origin = node.origin === "suggested" ? "建议节点" : node.origin === "user" ? "用户指定" : creator;
  return <div className="search-tree-evidence">
    <div className="search-tree-edit-actions">
      <span className={"search-tree-status " + status}>{executionLabels[status]}</span>
      <span className={"search-tree-status " + (prunedBy ? "failed" : "succeeded")}>{prunedBy ? "已剪枝" : "开放"}</span>
      {node.required && <span className="search-tree-status running">必须探索</span>}
    </div>
    <dl>
      <div><dt>任务认领</dt><dd>{owner ? owner.agentId + " · " + (owner.taskId ?? owner.executionId ?? owner.invocationId)
        : node.assignedTo ? "已改派给 " + node.assignedTo + "，等待认领" : "未认领"}</dd></div>
      {node.pruned ? <div><dt>剪枝依据</dt><dd>{who(node.pruned.actor)} · {node.pruned.reason}</dd></div> : prunedBy &&
        <div><dt>受祖先分支限制</dt><dd><Button type="button" variant="ghost" onClick={() => select(prunedBy)}>查看 {prunedBy}</Button></dd></div>}
    </dl>
    {node.evidence?.length ? <section><h4>执行证据</h4><ul>{node.evidence.map((item, index) => <li key={index}>{item}</li>)}</ul></section>
      : <p className="search-tree-note">尚未登记执行证据。</p>}
    {(["parameters", "result", "evaluation"] as const).map(key => node[key] !== undefined && <details key={key} open={key === "result"}>
      <summary>{{ parameters: "参数", result: "实际结果", evaluation: "评估" }[key]}</summary><pre>{JSON.stringify(node[key], null, 2)}</pre></details>)}
    <dl>
      <div><dt>节点 ID</dt><dd><code>{node.id}</code></dd></div>
      {origin && <div><dt>创建来源</dt><dd>{origin}</dd></div>}
      {node.reviewOf && <div><dt>独立复核</dt><dd><Button type="button" variant="ghost" onClick={() => select(node.reviewOf!)}>查看原节点 {node.reviewOf}</Button></dd></div>}
      {(["goal", "hypothesis", "method", "conditions", "source", "change"] as const).map(key => node[key] && <div key={key}>
        <dt>{{ goal: "探索目标", hypothesis: "假设", method: "方法", conditions: "适用条件", source: "创建依据", change: "方案改动" }[key]}</dt>
        <dd>{node[key]}</dd></div>)}
      {node.previousAttempt && <div><dt>前次实验</dt><dd><Button type="button" variant="ghost"
        onClick={() => viewRevision(node.previousAttempt!)}>查看交接前快照 {node.previousAttempt.slice(0, 10)}</Button></dd></div>}
      {node.version && <div><dt>代码版本</dt><dd>{node.version.status === "committed" ? <code>{node.version.commit}</code> : "未提交"}</dd></div>}
      {node.execution?.details && <div><dt>执行说明</dt><dd>{node.execution.details}</dd></div>}
      {node.execution?.performedAt && <div><dt>实际执行时间</dt><dd>{new Date(node.execution.performedAt).toLocaleString()}</dd></div>}
      {node.recorded && <div><dt>最近回填</dt><dd>{who(node.recorded.actor)} · {new Date(node.recorded.at).toLocaleString()}</dd></div>}
    </dl>
    {!!node.notes?.length && <section><h4>评价与决策记录</h4><ul className="search-tree-annotations">
      {node.notes.slice().reverse().map((note, i) => <li key={i}><small>{labels[note.action]} · {who(note.actor)} · {new Date(note.at).toLocaleString()}</small>{note.reason}</li>)}
    </ul></section>}
  </div>;
}

type Decision = keyof typeof labels;
export function SearchTreeActions({ node, prunedBy, parents, agents, disabled, submit }: {
  node: SearchNode; prunedBy?: string; parents: SearchTreeSummaryNode[]; agents: string[];
  disabled: boolean; submit: (action: Record<string, unknown>) => void;
}) {
  const [choice, setChoice] = useState<Decision>("evaluation");
  const [reason, setReason] = useState("");
  const [agentId, setAgent] = useState("");
  const [parentId, setParent] = useState("");
  const actions: Decision[] = ["evaluation", "note", "suggest_prune"];
  if (node.pruned) actions.push("restore");
  if (!prunedBy) {
    actions.push(node.required ? "unprotect" : "protect");
    if (!node.required) actions.push("prune");
    if (parents.length) actions.push("move");
    if (agents.length && node.execution?.status !== "succeeded") actions.push("reassign");
  }
  if (node.claim || node.assignedTo) actions.push("release");
  const action = actions.includes(choice) ? choice : "evaluation";
  const valid = Boolean(reason.trim()) && (action !== "move" || parents.some(n => n.id === parentId)) &&
    (action !== "reassign" || agents.includes(agentId));
  function send() {
    const fields = action === "protect" || action === "unprotect" ? { operation: "protect", required: action === "protect" } :
      action === "move" ? { operation: action, parentId } : action === "reassign" ? { operation: action, agentId } :
      ["evaluation", "note", "suggest_prune"].includes(action) ? { operation: "annotate", action } : { operation: action };
    submit({ ...fields, reason: reason.trim() });
  }
  return <details className="search-tree-optional">
    <summary>评价与分支管理</summary>
    <label className="field"><span>节点操作</span>
      <select disabled={disabled} value={action} onChange={event => setChoice(event.target.value as Decision)}>
        {actions.map(a => <option key={a} value={a}>{labels[a]}</option>)}
      </select>
    </label>
    {action === "move" && <label className="field"><span>新父节点</span><select value={parentId} onChange={e => setParent(e.target.value)}>
      <option value="">选择父节点</option>{parents.map(n => <option key={n.id} value={n.id}>{n.name}</option>)}</select></label>}
    {action === "reassign" && <label className="field"><span>接手 Agent</span><select value={agentId} onChange={e => setAgent(e.target.value)}>
      <option value="">选择 Agent</option>{agents.map(id => <option key={id} value={id}>{id}</option>)}</select></label>}
    {(action === "reassign" || action === "release") && <p className="search-tree-note">服务端须先确认旧任务已停止。改派只保留认领资格，任务仍由 Workflow 派发。</p>}
    {action === "prune" && <p className="search-tree-note">禁止在该分支下发起新探索，保留已有记录和在途任务。</p>}
    {action === "restore" && <p className="search-tree-note">单独剪枝的子节点仍保留原决定。</p>}
    <label className="field"><span>理由或依据</span><textarea rows={3} maxLength={16000} value={reason} onChange={e => setReason(e.target.value)} /></label>
    <Button type="button" variant="secondary" disabled={disabled || !valid} onClick={send}>确认{labels[action]}</Button>
  </details>;
}
