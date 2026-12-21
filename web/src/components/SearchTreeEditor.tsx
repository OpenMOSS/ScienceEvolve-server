import { useState } from "react";
import { ChevronDown, ChevronRight, GitBranch, Plus, Sprout, Trash2 } from "lucide-react";
import { initialSearchNodes, type InitialSearchNode, type SearchTreeConfig } from "../../../server/src/internal/shared/search-tree";
import { Button } from "./Common";
import { SearchTreeCanvas, searchTreeDescendants } from "./SearchTreeCanvas";
import "./SearchTree.css";

type InitialNode = InitialSearchNode & { kind: "node" };
const id = () => "node-" + crypto.randomUUID();

export function SearchTreeEditor({ value, onChange, files = [], defaultOpen = false }: {
  value?: SearchTreeConfig; onChange: (value: SearchTreeConfig | undefined) => void; files?: { path: string }[];
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [selectedId, select] = useState("root");
  const nodes = value ? initialSearchNodes(value) : [];
  const selected = nodes.find(node => node.id === selectedId);
  const excluded = selected ? searchTreeDescendants(nodes, selected.id) : new Set<string>();
  const alternatives = nodes.filter(node => !excluded.has(node.id));
  const hasChildren = nodes.some(node => node.parentId === selectedId || node.reviewOf === selectedId);
  function enable(enabled: boolean) {
    onChange(enabled ? { root: { name: "研究起点" }, nodes: [] } : undefined);
    setOpen(enabled); select("root");
  }
  function change(next: InitialNode[]) { if (value) onChange({ root: value.root, nodes: next }); }
  function add() {
    const node = { id: id(), kind: "node" as const, origin: "user" as const, parentId: selected?.id ?? "root", name: "新节点" };
    change([...nodes, node]); select(node.id);
  }
  function patch(patch: Partial<InitialNode>) {
    if (selected) change(nodes.map(node => node.id === selected.id ? { ...node, ...patch } : node));
  }
  return <section className="search-tree-section" aria-label="搜索树规划">
    <div className="search-tree-entry">
      <span className="search-tree-entry-icon"><GitBranch size={22} /></span>
      <button type="button" className="search-tree-entry-copy" aria-expanded={open && Boolean(value)}
        onClick={() => value ? setOpen(current => !current) : enable(true)}>
        <strong>搜索树规划 {value ? <span>{nodes.length} 个初始节点</span> : <span>可选</span>}</strong>
        <small>所有 Agent 共享探索进度、结论与证据，开工前先认领节点。</small>
      </button>
      <label className="search-tree-toggle"><input type="checkbox" aria-label="启用搜索树" checked={Boolean(value)}
        onChange={event => enable(event.target.checked)} /><span aria-hidden="true" /></label>
      {value && <button type="button" className="icon-button" aria-label={open ? "收起搜索树规划" : "展开搜索树规划"} aria-expanded={open}
        onClick={() => setOpen(current => !current)}>{open ? <ChevronDown size={17} /> : <ChevronRight size={17} />}</button>}
    </div>
    {value && open && <>
      <div className="search-tree-toolbar"><p><Sprout size={15} />初始规划 · 随课题保存</p>
        <div>
          <Button type="button" variant="secondary" disabled={nodes.length >= 2000} onClick={add}><Plus size={14} />{selected ? "添加子节点" : "添加节点"}</Button>
        </div>
      </div>
      <div className="search-tree-workbench">
        <SearchTreeCanvas root={{ id: "root", kind: "root", name: value.root.name }} nodes={nodes} selectedId={selected?.id ?? "root"} onSelect={select} />
        <aside className="search-tree-inspector" aria-label="初始节点详情">
          <header><span className="search-tree-kicker">{selected ? selected.origin === "suggested" ? "建议节点" : "用户指定" : "研究目标"}</span>
            <h3>{selected ? "搜索节点" : "研究起点"}</h3>
            <p>{selected ? "每个节点都可独立探索，也可以继续添加子节点。" : "仅保留根节点也能启动。Agent 可以在探索时新增节点。"}</p></header>
          {selected ? <>
            <label className="field"><span>节点名称</span><input maxLength={16000} value={selected.name} onChange={event => patch({ name: event.target.value })} /></label>
            <label className="field"><span>父节点</span><select value={selected.parentId} onChange={event => patch({ parentId: event.target.value })}>
              <option value="root">{value.root.name}（根）</option>{alternatives.map(node => <option key={node.id} value={node.id}>{node.name}</option>)}
            </select></label>
            <label className="field"><span>节点说明</span><textarea rows={4} maxLength={16000} value={selected.description ?? ""}
              placeholder="研究问题、探索范围或待验证的假设…" onChange={event => patch({ description: event.target.value })} /></label>
            <label className="search-tree-required"><input type="checkbox" checked={selected.required === true}
              onChange={event => patch({ required: event.target.checked })} />必须探索此范围</label>
            <p className="search-tree-note">勾选后，Main 不能剪掉这个分支。</p>
            <details className="search-tree-optional"><summary>探索计划（可选）</summary>
              {(["goal", "hypothesis", "method", "conditions", "source"] as const).map(key => <label key={key} className="field">
                <span>{{ goal: "目标", hypothesis: "假设", method: "方法", conditions: "适用条件", source: "创建依据" }[key]}</span>
                <textarea rows={2} maxLength={16000} value={selected[key] ?? ""} onChange={e => patch({ [key]: e.target.value || undefined })} />
              </label>)}
              {selected.parameters && <pre>{JSON.stringify(selected.parameters, null, 2)}</pre>}
            </details>
            <Button type="button" variant="danger" disabled={hasChildren} onClick={() => {
              change(nodes.filter(node => node.id !== selected.id)); select(selected.parentId);
            }}><Trash2 size={14} />删除节点</Button>
            {hasChildren && <p className="search-tree-note">请先移动或删除子节点、解除复核引用，再删除此节点。</p>}
          </> : <>
            <label className="field"><span>根节点名称</span><input maxLength={16000} value={value.root.name} onChange={event => onChange({ ...value, root: { ...value.root, name: event.target.value } })} /></label>
            <label className="field"><span>起点说明</span><textarea rows={5} maxLength={16000} value={value.root.description ?? ""} placeholder="研究目标、已有信息与约束…" onChange={event => onChange({ ...value, root: { ...value.root, description: event.target.value } })} /></label>
            {files.length > 0 && <fieldset className="search-tree-inputs"><legend>关联初始文件快照</legend>{files.map(file => <label key={file.path}>
              <input type="checkbox" checked={value.root.inputFiles?.includes(file.path) ?? false} onChange={event => onChange({ ...value, root: { ...value.root, inputFiles: event.target.checked
                ? [...(value.root.inputFiles ?? []), file.path] : value.root.inputFiles?.filter(name => name !== file.path) } })} /><span>{file.path}</span>
            </label>)}</fieldset>}
          </>}
        </aside>
      </div>
      <footer className="search-tree-footer">初始节点默认可选 · 用户和 Agent 可继续扩展 · 任务由 Workflow 调度</footer>
    </>}
  </section>;
}
