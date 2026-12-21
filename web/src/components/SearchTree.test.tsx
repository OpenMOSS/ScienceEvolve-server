import { StrictMode, useState } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act, within } from "@testing-library/react";
import { SearchTreeEditor, SearchTreePanel } from "./SearchTree";
import { SearchTreeCanvas, searchTreeDescendants } from "./SearchTreeCanvas";
import { normalizeProject, normalizeSavedResearchTasks } from "../lib";
import type { SearchTreeConfig } from "../types";
import { searchTreeRequest } from "../api";
vi.mock("../api", () => ({ searchTreeRequest: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.useRealTimers(); });
const config: SearchTreeConfig = { root: { name: "Initial" }, directions: [{ id: "speed", kind: "direction", name: "Speed", parentId: "root" }] };
const revision = "a".repeat(40), nextRevision = "b".repeat(40);
const root = { id: "root" as const, kind: "root" as const, name: "Initial", inputs: [] };
const candidate = { id: "cache", kind: "candidate" as const, parentId: "speed", name: "Cache", goal: "Reduce repeated work", source: "Agent proposal",
  version: { status: "uncommitted" as const }, execution: { status: "succeeded" as const }, evidence: ["reports/run-1.json"], result: { latency: 10 } };
const overview = { revision, root, nodes: config.directions };
function openTree() { fireEvent.click(screen.getByRole("button", { name: "展开搜索树" })); }

describe("optional search tree", () => {
  it("preserves planning through project and saved-task normalization", () => {
    expect(normalizeProject({ id: "p", searchTree: config }).searchTree).toEqual(config);
    expect(normalizeProject({ id: "p" })).not.toHaveProperty("searchTree");
    expect(normalizeSavedResearchTasks({ tasks: [{ schemaVersion: 2, kind: "scienceevolve-saved-research-task", id: "t",
      title: "Task", requirement: "Research", createdAt: "now", updatedAt: "now", searchTree: config }] })[0].searchTree).toEqual(config);
    expect(() => normalizeProject({ searchTree: { ...config, directions: [{ ...config.directions[0], parentId: "speed" }] } })).toThrow("cycle");
  });
  it("upgrades legacy planning on edits and preserves the node identity and associated files", () => {
    const onChange = vi.fn();
    const legacy = { ...config, root: { ...config.root, inputFiles: ["seed.csv"] } };
    render(<SearchTreeEditor value={legacy} onChange={onChange} defaultOpen />);
    fireEvent.click(screen.getByRole("button", { name: "节点：Speed" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "必须探索此范围" }));
    const next = onChange.mock.calls[0][0];
    expect(next).toEqual({ root: legacy.root, nodes: [{ ...config.directions[0], kind: "node", required: true }] });
    expect(normalizeProject({ id: "p", searchTree: next }).searchTree).toEqual(next);
    expect(normalizeSavedResearchTasks({ tasks: [{ schemaVersion: 2, kind: "scienceevolve-saved-research-task", id: "t",
      title: "Task", requirement: "Research", createdAt: "now", updatedAt: "now", searchTree: next }] })[0].searchTree).toEqual(next);
  });

  it("shows the previous attempt as read-only and binds evidence to its revision", async () => {
    const node = { id: "cache", parentId: "speed", kind: "node", name: "Cache", previousAttempt: revision };
    vi.mocked(searchTreeRequest).mockResolvedValueOnce({ ...overview, revision: nextRevision, nodes: [...config.directions, node] })
      .mockResolvedValueOnce({ revision: nextRevision, node })
      .mockResolvedValueOnce({ ...overview, nodes: [...config.directions, candidate] })
      .mockResolvedValueOnce({ revision, node: candidate });
    render(<SearchTreePanel projectId="p" defaultOpen />);
    fireEvent.click(await screen.findByRole("button", { name: "节点：Cache" }));
    fireEvent.click(await screen.findByRole("button", { name: /查看交接前快照/ }));
    await screen.findByRole("button", { name: "返回最新快照" });
    expect(searchTreeRequest).toHaveBeenLastCalledWith("p", { operation: "overview", revision });
    fireEvent.click(screen.getByRole("button", { name: "节点：Cache" }));
    expect(await screen.findByText("reports/run-1.json")).toBeInTheDocument();
    expect(searchTreeRequest).toHaveBeenLastCalledWith("p", { operation: "node", nodeId: "cache", revision });
    expect(screen.queryByText("评价与分支管理")).toBeNull();
    expect(screen.queryByRole("button", { name: "保存节点" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "返回最新快照" }));
    expect(screen.getByRole("button", { name: "新增节点" })).toBeEnabled();
  });

  it.each([
    ["prune", "剪枝", { operation: "prune" }], ["restore", "恢复分支", { operation: "restore" }],
    ["protect", "设为必做", { operation: "protect", required: true }],
    ["unprotect", "取消必做", { operation: "protect", required: false }],
    ["note", "补充说明", { operation: "annotate", action: "note" }],
    ["suggest_prune", "建议剪枝", { operation: "annotate", action: "suggest_prune" }],
    ["release", "解除认领", { operation: "release" }],
    ["reassign", "改派", { operation: "reassign", agentId: "review" }],
    ["evaluation", "评价", { operation: "annotate", action: "evaluation" }],
    ["move", "移动子树", { operation: "move", parentId: "alt" }]
  ] as const)("submits reasoned %s using the selected revision without sending execution fields", async (operation, label, command) => {
    const stamp = { at: "2026-12-17T00:00:00.000Z", actor: { kind: "agent", agentId: "a", invocationId: "inv" } };
    const record = { id: "speed", name: "Speed", parentId: "root", kind: "node",
      ...(["release", "reassign"].includes(operation) && { execution: { status: "running" }, claim: stamp }),
      ...(operation === "unprotect" && { required: true }),
      ...(operation === "restore" && { pruned: { ...stamp, action: "prune", reason: "bad metrics" } }) };
    const nodes = [record, { id: "alt", name: "Alternative", kind: "node", parentId: "root" }];
    vi.mocked(searchTreeRequest).mockResolvedValueOnce({ ...overview, nodes })
      .mockResolvedValueOnce({ revision, node: record })
      .mockResolvedValueOnce({ revision: nextRevision, tree: { nodes, root } });
    render(<SearchTreePanel projectId="p" agents={["a", "review"]} defaultOpen />);
    fireEvent.click(await screen.findByRole("button", { name: "节点：Speed" }));
    fireEvent.click(await screen.findByText("评价与分支管理"));
    if (operation === "unprotect") expect(screen.queryByRole("option", { name: "剪枝" })).toBeNull();
    if (operation === "restore") expect(screen.getByRole("button", { name: "添加子节点" })).toBeDisabled();
    if (operation === "release") expect(screen.getByRole("button", { name: "删除节点" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("节点操作"), { target: { value: operation } });
    const confirm = screen.getByRole("button", { name: "确认" + label });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText("理由或依据"), { target: { value: "复核结果" } });
    if (operation === "move") fireEvent.change(screen.getByLabelText("新父节点"), { target: { value: "alt" } });
    if (operation === "reassign") fireEvent.change(screen.getByLabelText("接手 Agent"), { target: { value: "review" } });
    await act(async () => { fireEvent.click(confirm); });
    expect(searchTreeRequest).toHaveBeenLastCalledWith("p", { requestId: expect.any(String), expectedRevision: revision,
      nodeId: "speed", reason: "复核结果", ...command });
  });

  it("opens a visual tree, edits nested initial nodes and excludes cyclic parents", () => {
    const change = vi.fn();
    function Editor() { const [value, setValue] = useState<SearchTreeConfig>(); return <SearchTreeEditor value={value} onChange={next => { change(next); setValue(next); }} />; }
    render(<Editor />);
    fireEvent.click(screen.getByRole("checkbox", { name: "启用搜索树" }));
    expect(screen.getByRole("textbox", { name: "根节点名称" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "添加节点" }));
    fireEvent.change(screen.getByRole("textbox", { name: "节点名称" }), { target: { value: "Speed" } });
    fireEvent.click(screen.getByRole("button", { name: "添加子节点" }));
    fireEvent.change(screen.getByRole("textbox", { name: "节点名称" }), { target: { value: "Latency" } });
    const value = change.mock.calls.at(-1)![0] as Extract<SearchTreeConfig, { nodes: unknown }>;
    expect(value.nodes[1].parentId).toBe(value.nodes[0].id);
    fireEvent.click(screen.getByRole("button", { name: "节点：Speed" }));
    expect(within(screen.getByRole("combobox", { name: "父节点" })).getAllByRole("option")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "删除节点" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "收起搜索树规划" }));
    fireEvent.click(screen.getByRole("button", { name: "展开搜索树规划" }));
    expect(screen.getByRole("button", { name: "节点：Latency" })).toBeTruthy();
  });
  it("opens existing planning without replacing its node identities or input snapshots", () => {
    const change = vi.fn();
    render(<SearchTreeEditor value={{ ...config, root: { ...config.root, inputFiles: ["seed.csv"] } }} files={[{ path: "seed.csv" }]} onChange={change} />);
    fireEvent.click(screen.getByRole("button", { name: "展开搜索树规划" }));
    expect(screen.getByRole("button", { name: "节点：Speed" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "seed.csv" })).toBeChecked();
    expect(change).not.toHaveBeenCalled();
  });
  it("collapses branches without changing data and computes all descendant exclusions", () => {
    const nodes = [...config.directions, candidate].map(n => ({ ...n, kind: "node" as const }));
    expect([...searchTreeDescendants(nodes, "speed")]).toEqual(["speed", "cache"]);
    render(<SearchTreeCanvas root={root} nodes={nodes} selectedId="speed" onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "折叠 Speed" }));
    expect(screen.queryByRole("button", { name: "节点：Cache" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "展开 Speed" }));
    expect(screen.getByRole("button", { name: "节点：Cache" })).toBeTruthy();
  });
  it("reveals new children inside collapsed branches without losing initial planning", () => {
    function Editor() { const [value, setValue] = useState<SearchTreeConfig>(config); return <SearchTreeEditor value={value} onChange={next => setValue(next!)} />; }
    render(<Editor />);
    fireEvent.click(screen.getByRole("button", { name: "展开搜索树规划" }));
    fireEvent.click(screen.getByRole("button", { name: "节点：Speed" }));
    fireEvent.click(screen.getByRole("button", { name: "添加子节点" }));
    fireEvent.change(screen.getByRole("textbox", { name: "节点名称" }), { target: { value: "Latency" } });
    fireEvent.click(screen.getByRole("button", { name: "节点：Speed" }));
    fireEvent.click(screen.getByRole("button", { name: "折叠 Speed" }));
    expect(screen.queryByRole("button", { name: "节点：Latency" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "添加子节点" }));
    expect(screen.getByRole("button", { name: "节点：新节点" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "节点：Latency" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "折叠 Speed" })).toHaveAttribute("aria-expanded", "true");
  });
  it("preserves explicit branch collapse across refreshes and reveals a newly selected descendant", () => {
    const nodes = [...config.directions, candidate].map(n => ({ ...n, kind: "node" as const }));
    const view = render(<SearchTreeCanvas root={root} nodes={nodes} selectedId="cache" onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "折叠 Speed" }));
    view.rerender(<SearchTreeCanvas root={root} nodes={[...nodes]} selectedId="cache" onSelect={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "节点：Cache" })).toBeNull();
    view.rerender(<SearchTreeCanvas root={root} nodes={nodes} selectedId="root" onSelect={vi.fn()} />);
    view.rerender(<SearchTreeCanvas root={root} nodes={nodes} selectedId="cache" onSelect={vi.fn()} />);
    expect(screen.getByRole("button", { name: "节点：Cache" })).toHaveAttribute("aria-pressed", "true");
  });
  it("loads only on expansion and fetches candidate details on demand with explicit errors", async () => {
    vi.mocked(searchTreeRequest).mockResolvedValueOnce({ ...overview, nodes: [...config.directions, candidate] }).mockRejectedValueOnce(new Error("revision unavailable"));
    render(<StrictMode><SearchTreePanel projectId="p" /></StrictMode>);
    expect(searchTreeRequest).not.toHaveBeenCalled();
    openTree();
    fireEvent.click(await screen.findByRole("button", { name: "节点：Cache" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/版本.*不可用/);
    expect(searchTreeRequest).toHaveBeenNthCalledWith(2, "p", { operation: "node", nodeId: "cache" });
  });
  it("saves user nodes to the persistent tree with version checks", async () => {
    vi.mocked(searchTreeRequest).mockResolvedValueOnce(overview).mockImplementationOnce(async (_id, input) => ({ revision: nextRevision, tree: { root, nodes: [...config.directions, input.node] } }));
    render(<SearchTreePanel projectId="p" />); openTree();
    await screen.findByRole("button", { name: "节点：Speed" });
    fireEvent.click(screen.getByRole("button", { name: "新增节点" }));
    expect(screen.queryByRole("button", { name: "删除节点" })).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "名称" }), { target: { value: "Quality" } });
    fireEvent.click(screen.getByRole("button", { name: "保存节点" }));
    await screen.findByRole("button", { name: "节点：Quality" });
    expect(searchTreeRequest).toHaveBeenLastCalledWith("p", expect.objectContaining({ operation: "put", expectedRevision: revision,
      requestId: expect.any(String), node: expect.objectContaining({ kind: "node", parentId: "root", name: "Quality" }) }));
  });
  it("keeps unsaved edits when Agent updates arrive and never rebases a stale write silently", async () => {
    vi.useFakeTimers();
    vi.mocked(searchTreeRequest).mockResolvedValueOnce(overview)
      .mockResolvedValueOnce({ revision, node: config.directions[0] })
      .mockResolvedValueOnce({ ...overview, revision: nextRevision, nodes: [...config.directions, candidate] })
      .mockRejectedValueOnce(new Error("Search tree version conflict"));
    render(<SearchTreePanel projectId="p" />);
    await act(async () => { openTree(); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "节点：Speed" })); });
    fireEvent.change(screen.getByRole("textbox", { name: "名称" }), { target: { value: "My unsaved direction" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByRole("button", { name: "节点：Cache" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "名称" })).toHaveValue("My unsaved direction");
    fireEvent.click(screen.getByRole("button", { name: "节点：Cache" }));
    expect(screen.getByText(/当前节点有未保存的修改/)).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "保存节点" })); });
    expect(searchTreeRequest).toHaveBeenLastCalledWith("p", expect.objectContaining({ operation: "put", expectedRevision: revision }));
    expect(screen.getByRole("alert")).toHaveTextContent(/版本冲突/);
    expect(screen.getByRole("textbox", { name: "名称" })).toHaveValue("My unsaved direction");
    const count = vi.mocked(searchTreeRequest).mock.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
    expect(searchTreeRequest).toHaveBeenCalledTimes(count);
  });
  it("shows legacy evidence but submits only editable labels and the selected node revision", async () => {
    vi.mocked(searchTreeRequest).mockResolvedValueOnce({ ...overview, nodes: [...config.directions, candidate] })
      .mockResolvedValueOnce({ revision: nextRevision, node: candidate })
      .mockImplementationOnce(async (_id, input) => ({ revision: "c".repeat(40), tree: { root, nodes: [...config.directions, input.node] } }));
    render(<SearchTreePanel projectId="p" />); openTree();
    fireEvent.click(await screen.findByRole("button", { name: "节点：Cache" }));
    expect(await screen.findByText("reports/run-1.json")).toBeTruthy();
    expect(screen.getByText("已完成")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "名称" }), { target: { value: "Updated cache" } });
    fireEvent.click(screen.getByRole("button", { name: "保存节点" }));
    await screen.findByRole("button", { name: "节点：Updated cache" });
    expect(searchTreeRequest).toHaveBeenLastCalledWith("p", expect.objectContaining({ operation: "put", expectedRevision: nextRevision, node: { kind: "node", id: "cache", parentId: "speed", name: "Updated cache" } }));
  });
  it("stops synchronizing when collapsed and reloads on reopening", async () => {
    vi.useFakeTimers(); vi.mocked(searchTreeRequest).mockResolvedValue(overview);
    render(<SearchTreePanel projectId="p" />);
    await act(async () => { openTree(); });
    fireEvent.click(screen.getByRole("button", { name: "收起搜索树" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
    expect(searchTreeRequest).toHaveBeenCalledTimes(1);
    await act(async () => { openTree(); });
    expect(searchTreeRequest).toHaveBeenCalledTimes(2);
  });
  it("does not show a late response from a different project", async () => {
    let resolve!: (value: unknown) => void;
    vi.mocked(searchTreeRequest).mockImplementationOnce(() => new Promise(done => { resolve = done; })).mockResolvedValueOnce({ ...overview, root: { ...root, name: "Other project" } });
    const view = render(<SearchTreePanel projectId="p" />); openTree();
    view.rerender(<SearchTreePanel projectId="other" />); openTree();
    await screen.findByRole("button", { name: "根：Other project" });
    await act(async () => resolve(overview));
    expect(screen.queryByRole("button", { name: "根：Initial" })).toBeNull();
  });
  it("renders attributed history and pages older updates", async () => {
    const entry = { revision, requestId: "initialize", actor: { kind: "user" }, at: "2026-11-17T06:00:00Z" };
    vi.mocked(searchTreeRequest).mockResolvedValueOnce(overview).mockResolvedValueOnce({ entries: [entry], nextBefore: nextRevision })
      .mockResolvedValueOnce({ entries: [{ ...entry, revision: nextRevision, requestId: "agent-write", actor: { kind: "agent", agentId: "worker" } }] });
    render(<SearchTreePanel projectId="p" />); openTree();
    fireEvent.click(await screen.findByRole("button", { name: "查看变更历史" }));
    expect(await screen.findByText("创建初始搜索树")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "加载更早记录" }));
    expect(await screen.findByText("Agent · worker")).toBeTruthy();
    expect(searchTreeRequest).toHaveBeenLastCalledWith("p", { operation: "history", before: nextRevision });
  });
});
