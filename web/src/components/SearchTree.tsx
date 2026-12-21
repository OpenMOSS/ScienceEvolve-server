import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Download, GitBranch, History, Plus, RefreshCw, Trash2 } from "lucide-react";
import { searchTreeRequest } from "../api";
import { newSearchNodeSchema, searchTreeNodeSchema, treeOverview, type SearchTreeNode } from "../../../server/src/internal/shared/search-tree";
import { Button } from "./Common";
import { SearchTreeCanvas, searchTreeDescendants, type SearchTreeSummaryNode } from "./SearchTreeCanvas";
import { SearchTreeActions, SearchTreeDetails } from "./SearchTreeDetails";
import "./SearchTree.css";
export { SearchTreeEditor } from "./SearchTreeEditor";

interface Overview {
  revision: string;
  root: { id: "root"; kind: "root"; name: string; description?: string; inputs: { path: string; sha256: string; bytes: number }[] };
  nodes: SearchTreeSummaryNode[];
}
interface SearchTreeSnapshot { revision: string; tree: { root: Overview["root"]; nodes: SearchTreeNode[] } }
interface NodeDraft { node: SearchTreeNode; revision: string; isNew: boolean; dirty: boolean }
interface TreeHistory { entries: { revision: string; requestId: string; actor: { kind: "user" } | { kind: "agent"; agentId: string }; at: string }[]; nextBefore?: string }
function treeIssue(reason: unknown): string {
  const message = reason instanceof Error ? reason.message.trim() : "";
  if (/Search tree version conflict/i.test(message)) return "搜索树版本冲突。请保留修改内容，取消编辑后重新选择节点，再合并修改。";
  if (/revision unavailable|revision does not belong/i.test(message)) return "所选版本暂不可用，请刷新搜索树后重新选择节点。";
  if (/Search tree node (not found|does not exist)/i.test(message)) return "该节点已不存在，请刷新搜索树后重新选择。";
  if (/Move child nodes/i.test(message)) return "请先移动或删除子节点，再删除当前节点。";
  if (/confirmed stopped/i.test(message)) return "还不能确认原任务已停止，请先核实其状态再解除认领或改派。";
  if (/pruned at/i.test(message)) return "此分支已剪枝，请先恢复相应分支。";
  if (/required exploration/i.test(message)) return "此范围有必须探索的节点，请先核实并取消对应的必做要求。";
  if (/referenced by a review/i.test(message)) return "该节点仍有关联的复核记录，请保留原节点。";
  if (/active claim/i.test(message)) return "此节点有任务认领或改派，不能直接删除。";
  if (/Search tree is not enabled/i.test(message)) return "当前项目未启用搜索树。";
  if (reason instanceof Error && reason.name === "ZodError") return "节点信息不完整，请检查名称、说明和父节点，刷新后再保存。";
  return message || "搜索树同步失败，请稍后刷新。";
}

type SearchTreePanelProps = { projectId: string; agents?: string[]; defaultOpen?: boolean };

export function SearchTreePanel(props: SearchTreePanelProps) {
  return <ProjectSearchTree key={props.projectId} {...props} />;
}
function ProjectSearchTree({ projectId, agents = [], defaultOpen = false }: SearchTreePanelProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [latest, setLatest] = useState<Overview>();
  const [historical, setHistorical] = useState<Overview>();
  const [snapshotNode, setSnapshotNode] = useState<SearchTreeNode>();
  const overview = historical ?? latest;
  const snapshot = Boolean(historical);
  const [draft, setDraft] = useState<NodeDraft>();
  const [history, setHistory] = useState<TreeHistory>();
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const alive = useRef(true);
  const pending = useRef<symbol>();
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const load = useCallback(async () => {
    if (pending.current) return;
    const request = Symbol();
    pending.current = request;
    setLoading(true);
    try {
      const result = await searchTreeRequest(projectId, { operation: "overview" }) as Overview;
      if (alive.current && pending.current === request) {
        setLatest(result);
        setHistorical(undefined);
        setSnapshotNode(undefined);
        setIssue("");
      }
    } catch (reason) {
      if (alive.current && pending.current === request) setIssue(treeIssue(reason));
    } finally {
      if (pending.current === request) {
        pending.current = undefined;
        if (alive.current) setLoading(false);
      }
    }
  }, [projectId]);
  useEffect(() => { if (open) void load(); }, [open, load]);
  useEffect(() => {
    if (!open || snapshot || busy || issue) return;
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 5000);
    return () => window.clearInterval(timer);
  }, [open, snapshot, busy, issue, load]);
  async function action<T>(input: () => Record<string, unknown>, accept: (result: T) => void, kind: "read" | "write" = "read") {
    // A late overview must never replace a newer write or clear its conflict.
    if (kind === "write" && snapshot) return;
    const request = Symbol();
    pending.current = request;
    setLoading(false);
    setIssue(""); setNotice(""); setBusy(true);
    try {
      const result = await searchTreeRequest(projectId, input()) as T;
      if (!alive.current || pending.current !== request) return;
      accept(result);
    } catch (reason) {
      if (!alive.current || pending.current !== request) return;
      setIssue(treeIssue(reason));
    } finally {
      if (pending.current === request) {
        pending.current = undefined;
        if (alive.current) setBusy(false);
      }
    }
  }
  function canSelect() {
    if (busy || issue) return false;
    if (!snapshot && draft?.dirty) { setNotice("当前节点有未保存的修改，请先保存或取消编辑。"); return false; }
    setNotice(""); return true;
  }
  function select(id: string) {
    if (!overview || !canSelect()) return;
    if (id === "root") {
      if (snapshot) setSnapshotNode(undefined);
      else setDraft(undefined);
      return;
    }
    void action<{ revision: string; node: SearchTreeNode }>(
      () => ({ operation: "node", nodeId: id, ...(snapshot ? { revision: overview.revision } : {}) }),
      result => {
        if (snapshot) {
          if (result.revision !== overview.revision) throw new Error("Revision unavailable");
          setSnapshotNode(searchTreeNodeSchema.parse(result.node));
        } else setDraft({ node: searchTreeNodeSchema.parse(result.node), revision: result.revision, isNew: false, dirty: false });
      });
  }
  function viewRevision(revision: string) {
    if (!latest || !canSelect()) return;
    setDraft(undefined);
    if (revision === latest.revision) {
      setHistorical(undefined); setSnapshotNode(undefined); setIssue("");
      return;
    }
    void action<Overview>(() => ({ operation: "overview", revision }), result => {
      if (result.revision !== revision) throw new Error("Revision unavailable");
      setHistorical(result); setSnapshotNode(undefined);
    });
  }
  function add() {
    if (snapshot || !overview || !canSelect()) return;
    setDraft({ revision: overview.revision, isNew: true, dirty: true, node: {
      id: `node-${crypto.randomUUID()}`, kind: "node", parentId: draft?.node.id ?? "root", name: "新节点"
    } });
  }
  function patch(patch: { name?: string; description?: string; parentId?: string }) {
    setDraft(current => current ? { ...current, dirty: true, node: { ...current.node, ...patch } } : current);
  }
  function write(command: "put" | "delete" | Record<string, unknown>) {
    if (!draft || snapshot) return;
    const { id, name, description, parentId } = draft.node;
    void action<SearchTreeSnapshot>(() => ({
      requestId: crypto.randomUUID(), expectedRevision: draft.revision,
      ...(command === "put" ? { operation: command, node: newSearchNodeSchema.parse({ id, name, description, parentId, kind: "node" }) }
        : { nodeId: id, ...(command === "delete" ? { operation: command } : command) })
    }), result => {
      const nodes = result.tree.nodes.map(node => searchTreeNodeSchema.parse(node));
      setLatest({ revision: result.revision, root: result.tree.root, nodes: treeOverview(nodes) });
      const current = nodes.find(node => node.id === id);
      setDraft(current ? { node: current, revision: result.revision, isNew: false, dirty: false } : undefined);
      setHistory(undefined); setNotice("搜索树已保存，Agent 将读取更新后的同一棵树。");
    }, "write");
  }
  const blocked = busy || Boolean(issue);
  const selected = snapshot ? snapshotNode : draft?.node;
  const excluded = !snapshot && overview && selected ? searchTreeDescendants(overview.nodes, selected.id) : new Set<string>();
  const hasChildren = overview?.nodes.some(node => node.parentId === selected?.id);
  const prunedBy = selected?.pruned ? selected.id : overview?.nodes.find(n => n.id === selected?.id)?.prunedBy;
  const parents = overview ? [overview.root, ...overview.nodes.filter(n => !excluded.has(n.id) && !n.prunedBy)] : [];
  const stale = draft && overview && draft.revision !== overview.revision;
  return <section className="search-tree-section search-tree-runtime" aria-label="搜索树与探索记录">
    <div className="search-tree-entry">
      <span className="search-tree-entry-icon"><GitBranch size={22} /></span>
      <button type="button" className="search-tree-entry-copy" aria-expanded={open} onClick={() => setOpen(current => !current)}>
        <strong>搜索树与探索记录 {overview && <span>{overview.nodes.length} 个节点 · {overview.nodes.filter(node => node.owner).length} 个已认领</span>}</strong>
        <small>沿用初始规划，查看 Agent 的探索分支、真实结果和变更历史。</small>
      </button>
      <button type="button" className="icon-button" aria-label={open ? "收起搜索树" : "展开搜索树"} aria-expanded={open} onClick={() => setOpen(current => !current)}>{open ? <ChevronDown size={18} /> : <ChevronRight size={18} />}</button>
    </div>
    <div className="search-tree-runtime-body" hidden={!open}>
      <div className="search-tree-toolbar">
        <p role="status"><span className={issue ? "search-tree-live-dot is-paused" : snapshot ? "search-tree-live-dot is-snapshot" : "search-tree-live-dot"} />
          {issue ? (snapshot ? "快照读取失败" : "同步已暂停") : historical
            ? "历史快照 · 只读 · " + historical.revision.slice(0, 10) : "展开时每 5 秒同步 · 不覆盖未保存编辑"}</p>
        <div>
          {historical && latest && <Button type="button" variant="secondary" disabled={busy || loading} onClick={() => viewRevision(latest.revision)}>返回最新快照</Button>}
          <Button type="button" variant="ghost" disabled={busy || loading} onClick={() => void load()}><RefreshCw size={14} className={loading ? "spin" : ""} />刷新</Button>
          {overview && !snapshot && <Button type="button" variant="secondary" disabled={blocked || Boolean(prunedBy)} onClick={add}><Plus size={14} />{selected ? "添加子节点" : "新增节点"}</Button>}
        </div>
      </div>
      {issue && <p className="search-tree-error" role="alert">{issue}</p>}
      {notice && <p className="search-tree-notice" role="status">{notice}</p>}
      {!overview && !issue && <p className="search-tree-empty">正在读取搜索树…</p>}
      {overview && <>
        <div className="search-tree-workbench">
          <SearchTreeCanvas key={snapshot ? overview.revision : "live"} root={overview.root} nodes={!snapshot && draft?.isNew ? [...overview.nodes, draft.node] : overview.nodes} selectedId={selected?.id ?? "root"} onSelect={select} />
          <aside key={selected?.id ?? "root"} className="search-tree-inspector" aria-label="搜索节点详情" aria-busy={busy}>
            {selected ? <>
              {snapshot ? <>
                <header><span className="search-tree-kicker">搜索节点 · 只读</span>
                  <h3>{selected.name}</h3>
                  <p>父节点　{selected.parentId === "root" ? overview.root.name : overview.nodes.find(node => node.id === selected.parentId)?.name ?? selected.parentId}</p>
                </header>
                {selected.description && <p className="search-tree-description">{selected.description}</p>}
              </> : <>
                <header><span className="search-tree-kicker">{draft?.isNew ? "新增节点" : "搜索节点"}</span><h3>{selected.name || "未命名"}</h3><p>{draft?.isNew ? "保存后写入当前搜索树。" : "编辑与 Agent 共用的节点，保留完整变更记录。"}</p></header>
                {stale && <p className="search-tree-stale" role="status">节点与画布版本不同。保存时会校验所读版本，不会覆盖其他人的更新。请刷新画布，或取消编辑后重新选择节点以读取最新内容。</p>}
              </>}
              {!snapshot && !draft?.isNew && <SearchTreeActions key={selected.id + draft?.revision}
                node={selected} prunedBy={prunedBy} agents={agents} disabled={blocked || Boolean(draft?.dirty || stale)}
                parents={parents.filter(n => n.id !== selected.parentId)} submit={write} />}
              {(snapshot || !draft?.isNew) && <SearchTreeDetails node={selected} prunedBy={prunedBy} select={select} viewRevision={viewRevision} />}
              {!snapshot && <>
                <fieldset className="search-tree-edit-fields" disabled={busy}>
                  <label className="field"><span>名称</span><input value={selected.name} onChange={event => patch({ name: event.target.value })} /></label>
                  {draft?.isNew ? <label className="field"><span>父节点</span><select value={selected.parentId} onChange={event => patch({ parentId: event.target.value })}>
                    {parents.map(node => <option key={node.id} value={node.id}>{node.name}</option>)}
                  </select></label> : <p className="search-tree-note">父节点　{selected.parentId === "root" ? overview.root.name : overview.nodes.find(n => n.id === selected.parentId)?.name ?? selected.parentId}</p>}
                  <label className="field"><span>说明</span><textarea rows={4} value={selected.description ?? ""} onChange={event => patch({ description: event.target.value })} /></label>
                </fieldset>
              </>}
              {!snapshot && <div className="search-tree-edit-actions">
                <Button type="button" disabled={blocked || !draft?.dirty} onClick={() => write("put")}>保存节点</Button>
                <Button type="button" variant="secondary" disabled={busy} onClick={() => { setDraft(undefined); setNotice(""); }}>取消编辑</Button>
                {!draft?.isNew && <Button type="button" variant="danger" disabled={blocked || hasChildren || Boolean(selected.claim || selected.assignedTo)} onClick={() => write("delete")}><Trash2 size={13} />删除节点</Button>}
              </div>}
              {!snapshot && hasChildren && <p className="search-tree-note">请先移动或删除子节点，再删除此节点。</p>}
            </> : <>
              <header><span className="search-tree-kicker">RESEARCH ROOT</span><h3>{overview.root.name}</h3><p>创建时的研究起点 · 只读快照</p></header>
              <p className="search-tree-description">{overview.root.description || "未填写起点说明。"}</p>
              <p className="search-tree-note">{snapshot ? "选择节点查看详情、结果和证据。展开变更历史可查看之前的版本。" : "用户和 Agent 可添加搜索节点。点击节点查看认领、执行结果和证据，或管理分支。"}</p>
              {overview.root.inputs?.length > 0 && <section className="search-tree-snapshots"><h4>初始文件快照</h4>{overview.root.inputs.map(input => <div key={input.path}>
                <button type="button" disabled={blocked} onClick={() => void action<{ content: string }>(() => ({ operation: "input", path: input.path }), result => {
                  const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(result.content), char => char.charCodeAt(0))]));
                  try { const link = document.createElement("a"); link.href = url; link.download = input.path.split("/").pop()!; link.click(); }
                  finally { URL.revokeObjectURL(url); }
                })}><Download size={14} />{input.path}</button><small>{input.bytes.toLocaleString()} bytes · SHA-256 <code title={input.sha256}>{input.sha256.slice(0, 12)}</code></small>
              </div>)}</section>}
            </>}
          </aside>
        </div>
        <footer className="search-tree-footer"><span>树版本 <code title={overview.revision}>{overview.revision.slice(0, 10)}</code> · 初始规划与运行记录持续保留</span>
          <Button type="button" variant="ghost" disabled={busy || (!history && Boolean(issue))} onClick={() => {
            if (history) { setHistory(undefined); return; }
            void action<TreeHistory>(() => ({ operation: "history" }), setHistory);
          }}><History size={14} />{history ? "收起变更历史" : "查看变更历史"}</Button>
        </footer>
      </>}
      {history && <section className="search-tree-history" aria-label="搜索树变更历史"><h3>变更历史</h3>
        <ol>{history.entries.map(entry => <li key={entry.revision}><span className="search-tree-history-dot" /><div><strong>{entry.actor.kind === "user" ? "用户" : `Agent · ${entry.actor.agentId}`}</strong><small>{entry.requestId === "initialize" ? "创建初始搜索树" : entry.requestId}</small></div><time dateTime={entry.at}>{new Date(entry.at).toLocaleString()}</time><code title={entry.revision}>{entry.revision.slice(0, 10)}</code>
          <Button type="button" variant="secondary" disabled={blocked || loading || overview?.revision === entry.revision}
            onClick={() => viewRevision(entry.revision)}>{overview?.revision === entry.revision ? "正在查看" : "查看此版本"}</Button>
        </li>)}</ol>
        {history.nextBefore && <Button type="button" variant="secondary" disabled={blocked} onClick={() => void action<TreeHistory>(
          () => ({ operation: "history", before: history.nextBefore }),
          more => setHistory({ ...more, entries: [...history.entries, ...more.entries] })
        )}>加载更早记录</Button>}
      </section>}
    </div>
  </section>;
}
