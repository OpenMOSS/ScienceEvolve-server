import { useState } from "react";
import { githubAuthorizationProject } from "../test/github-authorization-project";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  archiveProjects,
  createSavedResearchTask,
  createProject,
  createAgentConfigPreset,
  deleteAgentConfigPreset,
  deleteArchivedProject,
  deleteArchivedProjects,
  deleteSavedResearchTask,
  downloadAgentConfigPreset,
  downloadWorkflowSource,
  importAgentConfigPreset,
  getAgentConfigPresets,
  getCatalog,
  getGitHubAccounts,
  getProjects,
  getProjectSummary,
  getProjectFolders,
  createProjectFolder,
  renameProjectFolder,
  deleteProjectFolder,
  moveProjectsToFolder,
  getQueue,
  getSavedResearchTasks,
  projectAction,
  saveProjectAgentConfigPreset,
  updateAgentConfigPreset
} from "../api";
import { DEFAULT_AGENT_ORCHESTRATION, DEFAULT_AGENTS } from "../lib";
import { addScopedGroup, upgradeLegacyGroups } from "../components/workflow-canvas/core/scoped-workflow";
import type {
  AgentConfigPreset,
  GitHubAccountRecord,
  GatewayRecord,
  Project,
  ProjectFolder,
  ProjectStatus,
  QueueSnapshot,
  SavedResearchTask
} from "../types";
import { classifyProjectStatus, ProjectListPage } from "./ProjectListPage";
import { AgentPresetManagementPage } from "./AgentPresetManagementPage";

function openQuickTask() {
  const trigger = screen.getByRole("button", { name: "快速开始" });
  fireEvent.click(trigger);
}

import { cacheProjectOverview, readCachedProjectOverview } from "../project-overview-cache";
import { cacheResource } from "../resource-cache";
import {
  cacheProjectList,
  clearProjectListMemoryCache,
  readCachedProjectList
} from "../project-list-cache";

vi.mock("../api", () => ({
  archiveProjects: vi.fn(),
  createProject: vi.fn(),
  createSavedResearchTask: vi.fn(),
  createAgentConfigPreset: vi.fn(),
  deleteAgentConfigPreset: vi.fn(),
  deleteArchivedProject: vi.fn(),
  deleteArchivedProjects: vi.fn(),
  deleteSavedResearchTask: vi.fn(),
  downloadAgentConfigPreset: vi.fn(),
  downloadWorkflowSource: vi.fn(),
  importAgentConfigPreset: vi.fn(),
  getAgentConfigPresets: vi.fn(),
  getCatalog: vi.fn(),
  getHarnessPrompt: vi.fn(async () => ({ status: "source-unavailable", reason: "Native source is unavailable in this UI fixture" })),
  getGitHubAccounts: vi.fn(),
  getProjects: vi.fn(),
  getProjectSummary: vi.fn(),
  getProjectFolders: vi.fn(),
  createProjectFolder: vi.fn(),
  renameProjectFolder: vi.fn(),
  deleteProjectFolder: vi.fn(),
  moveProjectsToFolder: vi.fn(),
  getQueue: vi.fn(),
  getSavedResearchTasks: vi.fn(),
  projectAction: vi.fn(),
  saveProjectAgentConfigPreset: vi.fn(),
  updateAgentConfigPreset: vi.fn()
}));

const defaultPreset: AgentConfigPreset = {
  schemaVersion: 2,
  kind: "scienceevolve-agent-config-preset",
  id: "default",
  name: "系统默认配置",
  builtin: true,
  agents: DEFAULT_AGENTS,
  orchestration: structuredClone(DEFAULT_AGENT_ORCHESTRATION)
};

const RUNTIME_GATEWAY_ID = "gwy_0123456789abcdef0123456789abcdef";
const GITHUB_ACCOUNT_ID = "gha_0123456789abcdef0123456789abcdef";
const githubAccount: GitHubAccountRecord = {
  id: GITHUB_ACCOUNT_ID,
  login: "openfars-test",
  providerUserId: 42,
  status: "ready",
  scopes: ["repo"],
  isDefault: true,
  createdAt: "2026-09-24T00:00:00.000Z",
  updatedAt: "2026-09-24T00:00:00.000Z"
};
const RUNTIME_MODELS = ["nex-agi/Nex-N2-Pro", "gpt-5.6-terra"] as const;

const defaultAgentsWithCatalogHarness = Object.fromEntries(
  Object.entries(DEFAULT_AGENTS).map(([role, config]) => [
    role,
    { ...config, harness: "codex", gatewayId: RUNTIME_GATEWAY_ID }
  ])
) as typeof DEFAULT_AGENTS;

const runtimeGateway: GatewayRecord = {
  id: RUNTIME_GATEWAY_ID,
  name: "Responses 验收网关",
  url: "https://gateway.example.test/v1",
  models: [...RUNTIME_MODELS],
  defaultModel: "nex-agi/Nex-N2-Pro",
  protocol: "responses",
  revision: 1,
  apiKeyConfigured: true,
  test: {
    status: "passed",
    protocol: "responses",
    model: "nex-agi/Nex-N2-Pro",
    harness: "codex",
    nativeProtocol: "responses",
    routeMode: "direct",
    probeKind: "adapter-smoke",
    cacheKey: "codex-nex-agi/Nex-N2-Pro",
    adapterVersion: "1",
    executableFingerprint: "fixture-codex",
    gatewayRevision: 1,
    routerCompatibilityVersion: "1"
  },
  tests: RUNTIME_MODELS.flatMap((model) => [{
    status: "passed" as const,
    protocol: "responses" as const,
    model,
    harness: "codex",
    nativeProtocol: "responses" as const,
    routeMode: "direct" as const,
    probeKind: "route" as const
  }, {
    status: "passed" as const,
    protocol: "responses" as const,
    model,
    harness: "codex",
    nativeProtocol: "responses" as const,
    routeMode: "direct" as const,
    probeKind: "adapter-smoke" as const,
    cacheKey: `codex-${model}`,
    adapterVersion: "1",
    executableFingerprint: "fixture-codex",
    gatewayRevision: 1,
    routerCompatibilityVersion: "1"
  }]),
  createdAt: "2026-09-12T00:00:00.000Z",
  updatedAt: "2026-09-12T00:00:00.000Z"
};

const project: Project = {
  id: "prj_waiting",
  title: "长文本推理研究",
  requirement: "验证稀疏注意力在长文本推理任务上的效率与质量。",
  status: "retrying",
  phase: "execution:retrying",
  queuedAgent: "execution",
  turn: 4,
  cycle: 2,
  queuePosition: 2,
  queueDepth: 3,
  agentProgress: {
    main: { state: "completed", runs: 2 },
    idea: { state: "completed", runs: 1 },
    execution: { state: "retrying", runs: 1, queuePosition: 2 },
    writing: { state: "waiting", runs: 0 },
    review: { state: "waiting", runs: 0 }
  },
  overallProgress: {
    percent: 42,
    label: "执行智能体等待重试",
    estimated: true,
    successfulCalls: 15
  },
  tokenUsage: {
    inputTokens: 100_000,
    cachedInputTokens: 25_000,
    outputTokens: 23_456,
    totalTokens: 123_456,
    invocations: 7,
    updatedAt: "2026-07-31T03:10:00.000Z",
    byAgent: {
      idea: { inputTokens: 10_000, cachedInputTokens: 2_000, outputTokens: 2_000, totalTokens: 12_000, invocations: 1 },
      main: { inputTokens: 20_000, cachedInputTokens: 5_000, outputTokens: 4_000, totalTokens: 24_000, invocations: 2 },
      execution: { inputTokens: 70_000, cachedInputTokens: 18_000, outputTokens: 17_456, totalTokens: 87_456, invocations: 4 },
      writing: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, totalTokens: 0, invocations: 0 },
      review: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, totalTokens: 0, invocations: 0 }
    }
  },
  agents: DEFAULT_AGENTS,
  orchestration: structuredClone(DEFAULT_AGENT_ORCHESTRATION)
};

const queue: QueueSnapshot = {
  main: { capacity: 10, activeProjectIds: [], queued: [] },
  worker: {
    capacity: 10,
    activeProjectIds: ["prj_active"],
    queued: [
      {
        projectId: "prj_waiting",
        position: 2,
        enteredAt: "2026-07-31T03:00:00.000Z"
      }
    ]
  }
};

describe("ProjectListPage task overview", () => {
  const generatedTask: SavedResearchTask = { schemaVersion: 2, kind: "scienceevolve-saved-research-task",
    id: `task_${"c".repeat(32)}`, title: "助手刚生成的草稿", requirement: "核对成功生成后的草稿立即出现在主界面。",
    agents: DEFAULT_AGENTS, orchestration: DEFAULT_AGENT_ORCHESTRATION, git: { enabled: false },
    createdAt: "2026-10-28T08:00:00Z", updatedAt: "2026-10-28T08:00:00Z" };

  it("refreshes the saved drafts themselves when the assistant publishes a new draft", async () => {
    render(<ProjectListPage view="saved-tasks" onCreate={vi.fn()} onOpen={vi.fn()} />);
    await waitFor(() => expect(getSavedResearchTasks).toHaveBeenCalledOnce());
    vi.mocked(getSavedResearchTasks).mockResolvedValue([generatedTask]);
    act(() => { window.dispatchEvent(new Event("openfars:saved-tasks-changed")); });
    expect(await screen.findByText(generatedTask.title)).toBeVisible();
    expect(getSavedResearchTasks).toHaveBeenCalledTimes(2);
  });

  it("renders cached drafts while a returning page revalidates in the background", () => {
    cacheResource("saved-tasks", [generatedTask]);
    vi.mocked(getSavedResearchTasks).mockImplementation(() => new Promise(() => undefined));
    render(<ProjectListPage view="saved-tasks" onCreate={vi.fn()} onOpen={vi.fn()} />);
    expect(screen.getByText(generatedTask.title)).toBeVisible();
  });

  it("shows draft preflight notices only after Start and submits unchanged configuration when forced", async () => {
    const agents = structuredClone(defaultAgentsWithCatalogHarness);
    agents.main.harness = "retired-harness";
    const task = { ...generatedTask, agents };
    vi.mocked(getSavedResearchTasks).mockResolvedValue([task]);
    vi.mocked(createProject).mockRejectedValue(new Error("服务端无法启动 retired-harness"));
    render(<ProjectListPage view="saved-tasks" onCreate={vi.fn()} onOpen={vi.fn()} />);
    const library = screen.getByRole("region", { name: "已保存科研任务" });
    const start = await within(library).findByRole("button", { name: `启动任务 ${task.title}` });
    expect(within(library).queryByText(/retired-harness/)).not.toBeInTheDocument();
    fireEvent.click(start);
    expect(within(library).getByText(/retired-harness 不在服务端 Harness 目录中/)).toBeVisible();
    expect(within(library).queryByRole("alert")).not.toBeInTheDocument();
    expect(createProject).not.toHaveBeenCalled();
    fireEvent.click(within(library).getByRole("button", { name: "取消" }));
    expect(within(library).queryByText(/retired-harness/)).not.toBeInTheDocument();
    expect(createProject).not.toHaveBeenCalled();
    fireEvent.click(start);
    fireEvent.click(within(library).getByRole("button", { name: "强制启动" }));
    await waitFor(() => expect(createProject).toHaveBeenCalledOnce());
    expect(vi.mocked(createProject).mock.calls[0]![0].agents?.main.harness).toBe("retired-harness");
    expect(await within(library).findByRole("alert")).toHaveTextContent("服务端无法启动 retired-harness");
    expect(within(library).queryByText(/已启动新项目/)).not.toBeInTheDocument();
  });

  it("waits for runtime directories before checking a cached draft's gateway and Git account", async () => {
    const catalog = await getCatalog();
    let resolveCatalog!: (value: typeof catalog) => void;
    let resolveAccounts!: (value: Awaited<ReturnType<typeof getGitHubAccounts>>) => void;
    vi.mocked(getCatalog).mockImplementation(() => new Promise(resolve => { resolveCatalog = resolve; }));
    vi.mocked(getGitHubAccounts).mockImplementation(() => new Promise(resolve => { resolveAccounts = resolve; }));
    const task = { ...generatedTask, agents: defaultAgentsWithCatalogHarness,
      git: { enabled: true, provider: "github" as const, accountId: GITHUB_ACCOUNT_ID } };
    cacheResource("saved-tasks", [task]);
    vi.mocked(getSavedResearchTasks).mockResolvedValue([task]);
    render(<ProjectListPage view="saved-tasks" onCreate={vi.fn()} onOpen={vi.fn()} />);
    const library = screen.getByRole("region", { name: "已保存科研任务" });
    expect(within(library).queryByText(/所选全局网关不存在|授权正常的 GitHub 账号|启动前检查未通过/)).not.toBeInTheDocument();
    expect(within(library).queryByRole("alert")).not.toBeInTheDocument();
    expect(within(library).queryByText(/运行目录仍在加载/)).not.toBeInTheDocument();
    fireEvent.click(within(library).getByRole("button", { name: `启动任务 ${task.title}` }));
    expect(within(library).getByText(/运行目录仍在加载/).closest('[role="status"]')).toHaveClass("launch-advisory");
    expect(createProject).not.toHaveBeenCalled();
    await act(async () => resolveCatalog(catalog));
    expect(within(library).queryByText(/授权正常的 GitHub 账号/)).not.toBeInTheDocument();
    await act(async () => resolveAccounts({ accounts: [], oauthConfigured: false }));
    expect(within(library).getByText(/请选择|请编辑任务并选择一个授权正常的 GitHub 账号/)).toBeVisible();
  });

  beforeEach(() => {
    HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close ??= function () { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); };
    vi.mocked(getProjectFolders).mockReset().mockResolvedValue([]);
    vi.mocked(createProjectFolder).mockReset();
    vi.mocked(renameProjectFolder).mockReset();
    vi.mocked(deleteProjectFolder).mockReset();
    vi.mocked(moveProjectsToFolder).mockReset();
    localStorage.clear();
    clearProjectListMemoryCache();
    vi.mocked(getProjects).mockReset().mockResolvedValue([project]);
    vi.mocked(getProjectSummary).mockReset().mockResolvedValue(project);
    vi.mocked(getQueue).mockReset().mockResolvedValue(queue);
    vi.mocked(getAgentConfigPresets)
      .mockReset()
      .mockResolvedValue([defaultPreset]);
    vi.mocked(getCatalog).mockReset().mockResolvedValue({
      skills: [],
      models: ["nex-agi/Nex-N2-Pro"],
      agentPrompts: {},
      gateways: [runtimeGateway],
      defaultGatewayId: runtimeGateway.id,
      harnesses: [
        {
          id: "codex",
          label: "Codex",
          adapterVersion: "1",
          nativeProtocol: "responses",
          purposes: ["workflow", "explainer", "probe"],
          mode: "workflow",
          notes: "OpenFARS Codex Runner",
          capabilities: {
            durableSession: true, officialEvents: true, toolEvents: true, usageEvents: true,
            readOnlyExplainer: true, webSearch: true, skills: true, mcp: true
          },
          available: true
        }
      ]
    });
    vi.mocked(getGitHubAccounts).mockReset().mockResolvedValue({
      accounts: [githubAccount],
      defaultAccountId: GITHUB_ACCOUNT_ID,
      oauthConfigured: true
    });
    vi.mocked(createProject).mockReset();
    vi.mocked(createSavedResearchTask).mockReset();
    vi.mocked(createAgentConfigPreset).mockReset();
    vi.mocked(projectAction).mockReset().mockResolvedValue(project);
    vi.mocked(archiveProjects).mockReset();
    vi.mocked(deleteArchivedProject).mockReset().mockResolvedValue(undefined);
    vi.mocked(deleteArchivedProjects).mockReset();
    vi.mocked(saveProjectAgentConfigPreset).mockReset();
    vi.mocked(deleteAgentConfigPreset).mockReset().mockResolvedValue(undefined);
    vi.mocked(deleteSavedResearchTask).mockReset().mockResolvedValue(undefined);
    vi.mocked(getSavedResearchTasks).mockReset().mockResolvedValue([]);
    vi.mocked(downloadAgentConfigPreset).mockReset();
    vi.mocked(downloadWorkflowSource).mockReset();
    vi.mocked(importAgentConfigPreset).mockReset();
    vi.mocked(updateAgentConfigPreset).mockReset();
  });

  it("filters project folders together with status, search and the archive view", async () => {
    const running = { ...project, id: "prj_folder_running", title: "文献检索", status: "running" as const };
    const completed = { ...project, id: "prj_folder_complete", title: "实验报告", status: "completed" as const };
    const unfiled = { ...project, id: "prj_folder_unfiled", title: "待分类研究" };
    const archived = { ...completed, id: "prj_folder_archived", title: "历史文献", archivedAt: "2026-11-01T00:00:00Z" };
    vi.mocked(getProjects).mockResolvedValue([running, completed, unfiled, archived]);
    vi.mocked(getProjectFolders).mockResolvedValue([{ id: "folder_research", name: "研究资料", projectIds: [running.id, completed.id, archived.id] }]);
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: "研究资料" }));
    expect(screen.getByRole("heading", { name: running.title })).toBeVisible();
    expect(screen.queryByRole("heading", { name: unfiled.title })).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "进行中" }));
    expect(screen.queryByRole("heading", { name: completed.title })).not.toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "搜索项目" }), "实验");
    expect(screen.getByText("此分类下没有匹配的项目")).toBeVisible();
    await user.clear(screen.getByRole("textbox", { name: "搜索项目" }));
    await user.click(screen.getByRole("tab", { name: "全部项目" }));
    await user.click(screen.getByRole("button", { name: "未分类" }));
    expect(screen.getByRole("heading", { name: unfiled.title })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "研究资料" }));
    await user.click(screen.getByRole("button", { name: "已归档（1）" }));
    expect(screen.getByRole("heading", { name: archived.title })).toBeVisible();
    expect(screen.getByRole("combobox", { name: `项目 ${archived.title} 所属文件夹` })).toHaveValue("folder_research");
  });

  it("creates, renames and deletes folders while preserving projects, and cancels without submitting", async () => {
    let folders: ProjectFolder[] = [];
    vi.mocked(getProjectFolders).mockImplementation(async () => folders);
    vi.mocked(createProjectFolder).mockImplementation(async name => (folders = [{ id: "folder_research", name, projectIds: [project.id] }]));
    vi.mocked(renameProjectFolder).mockImplementation(async (_id, name) => (folders = folders.map(folder => ({ ...folder, name }))));
    vi.mocked(deleteProjectFolder).mockImplementation(async () => (folders = []));
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    const create = await screen.findByRole("button", { name: "新建文件夹" });
    await waitFor(() => expect(create).toBeEnabled());
    await user.click(create);
    await user.type(screen.getByRole("textbox", { name: "文件夹名称" }), "取消的分类");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "取消" }));
    expect(createProjectFolder).not.toHaveBeenCalled();
    expect(create).toHaveFocus();
    await user.click(create);
    await user.type(screen.getByRole("textbox", { name: "文件夹名称" }), "文献");
    await user.click(screen.getByRole("button", { name: "保存文件夹" }));
    await user.click(await screen.findByRole("button", { name: "文献" }));
    await user.click(screen.getByRole("button", { name: "重命名文件夹" }));
    await user.clear(screen.getByRole("textbox", { name: "文件夹名称" }));
    await user.type(screen.getByRole("textbox", { name: "文件夹名称" }), "文献研究");
    await user.click(screen.getByRole("button", { name: "保存文件夹" }));
    expect(await screen.findByRole("button", { name: "文献研究" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "删除文件夹" }));
    const dialog = screen.getByRole("dialog", { name: "删除文件夹" });
    expect(dialog).toHaveTextContent("其中的项目会移回“未分类”");
    await user.click(within(dialog).getByRole("button", { name: "删除文件夹" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "未分类" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: project.title })).toBeVisible();
    expect(deleteArchivedProject).not.toHaveBeenCalled();
    expect(projectAction).not.toHaveBeenCalled();
  });

  it("moves a single project only after confirmation from the folder API and reports failures", async () => {
    const folder = { id: "folder_research", name: "文献", projectIds: [] as string[] };
    vi.mocked(getProjectFolders).mockResolvedValue([folder]);
    vi.mocked(moveProjectsToFolder).mockRejectedValueOnce(new Error("分类存储暂不可写")).mockImplementation(async () => {
      const next = [{ ...folder, projectIds: [project.id] }];
      vi.mocked(getProjectFolders).mockResolvedValue(next);
      return next;
    });
    const user = userEvent.setup();
    const view = render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    const select = await screen.findByRole("combobox", { name: `项目 ${project.title} 所属文件夹` });
    await waitFor(() => expect(select).toBeEnabled());
    await user.selectOptions(select, folder.id);
    expect(await screen.findByText("分类存储暂不可写")).toBeVisible();
    expect(select).toHaveValue("");
    await user.selectOptions(select, folder.id);
    await waitFor(() => expect(select).toHaveValue(folder.id));
    expect(moveProjectsToFolder).toHaveBeenCalledWith([project.id], folder.id);
    view.unmount();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: `项目 ${project.title} 所属文件夹` })).toHaveValue(folder.id));
  });

  it("allows running projects in batch folder moves and selects only the rendered page", async () => {
    const projects = Array.from({ length: 13 }, (_, index) => ({ ...project,
      id: `prj_folder_${index}`, title: `分类项目 ${index}`, status: "running" as const,
      createdAt: new Date(Date.UTC(2026, 10, 1, 0, 0, index)).toISOString() }));
    const folder = { id: "folder_research", name: "文献", projectIds: [] as string[] };
    vi.mocked(getProjects).mockResolvedValue(projects);
    vi.mocked(getProjectFolders).mockResolvedValue([folder]);
    vi.mocked(moveProjectsToFolder).mockResolvedValue([{ ...folder, projectIds: projects.slice(1).map(p => p.id) }]);
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    await screen.findByRole("heading", { name: "分类项目 12" });
    await user.click(screen.getByRole("button", { name: "批量分类" }));
    expect(screen.getByRole("checkbox", { name: "选择项目 分类项目 12" })).toBeEnabled();
    expect(screen.queryByRole("checkbox", { name: "选择项目 分类项目 0" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "全选当前页面项目" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "批量分类目标文件夹" }), folder.id);
    await user.click(screen.getByRole("button", { name: "移动所选项目" }));
    await waitFor(() => expect(moveProjectsToFolder).toHaveBeenCalledWith(expect.arrayContaining(projects.slice(1).map(p => p.id)), folder.id));
    expect(vi.mocked(moveProjectsToFolder).mock.calls[0][0]).toHaveLength(12);
    expect(archiveProjects).not.toHaveBeenCalled();
  });

  it("does not let an earlier folder refresh undo a confirmed move", async () => {
    const folder = { id: "folder_research", name: "文献", projectIds: [] as string[] };
    const moved = [{ ...folder, projectIds: [project.id] }];
    let finishRefresh!: (folders: ProjectFolder[]) => void;
    vi.mocked(getProjectFolders).mockResolvedValueOnce([folder]).mockImplementationOnce(() => new Promise(resolve => { finishRefresh = resolve; })).mockResolvedValue(moved);
    vi.mocked(moveProjectsToFolder).mockResolvedValue(moved);
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    const select = await screen.findByRole("combobox", { name: `项目 ${project.title} 所属文件夹` });
    await waitFor(() => expect(select).toBeEnabled());
    act(() => window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(getProjectFolders).toHaveBeenCalledTimes(2));
    await user.selectOptions(select, folder.id);
    await waitFor(() => expect(select).toHaveValue(folder.id));
    await act(async () => finishRefresh([folder]));
    expect(select).toHaveValue(folder.id);
  });

  it("keeps the folder dialog open on a server error and closes it with Escape", async () => {
    vi.mocked(createProjectFolder).mockRejectedValue(new Error("文件夹名称已存在"));
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    const create = await screen.findByRole("button", { name: "新建文件夹" });
    await waitFor(() => expect(create).toBeEnabled());
    await user.click(create);
    await user.type(screen.getByRole("textbox", { name: "文件夹名称" }), "文献");
    await user.click(screen.getByRole("button", { name: "保存文件夹" }));
    expect(await within(screen.getByRole("dialog")).findByRole("alert")).toHaveTextContent("文件夹名称已存在");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(create).toHaveFocus();
  });

  it("shows folder-load errors without inventing classifications or hiding the project list", async () => {
    vi.mocked(getProjectFolders).mockRejectedValue(new Error("分类文件无效"));
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    expect(await screen.findByText("文件夹加载失败：分类文件无效")).toBeVisible();
    expect(screen.getByRole("heading", { name: project.title })).toBeVisible();
    expect(screen.getByRole("button", { name: "新建文件夹" })).toBeDisabled();
    vi.mocked(getProjectFolders).mockResolvedValue([]);
    await user.click(screen.getByRole("button", { name: "重新加载文件夹" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "新建文件夹" })).toBeEnabled());
  });

  it("opens the first streamed card before the list finishes and only publishes totals on completion", async () => {
    let finish!: (rows: Project[]) => void;
    vi.mocked(getProjects).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockImplementation(() => new Promise(() => {}));
    const onOpen = vi.fn();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={onOpen} />);
    const stream = vi.mocked(getProjects).mock.calls[0][1]!;
    const second = { ...project, id: "prj_slow", title: "等候写入的项目" };
    act(() => stream.onProjects([project]));
    const heading = screen.getByRole("heading", { name: project.title });
    expect(heading).toBeVisible();
    fireEvent.click(heading.closest("button")!);
    expect(onOpen).toHaveBeenCalledWith(project.id);
    expect(readCachedProjectList()).toMatchObject({ partial: true, projects: [{ id: project.id, overallProgress: project.overallProgress }] });
    expect(screen.getByLabelText("项目统计").querySelector("strong")).toHaveTextContent("—");
    await act(async () => finish([project, second]));
    expect(screen.getByRole("heading", { name: second.title })).toBeVisible();
    expect(screen.getByLabelText("项目统计").querySelector("strong")).toHaveTextContent("2");
    expect(readCachedProjectList()).not.toHaveProperty("partial");
  });

  it("keeps cached and newly received cards when a project stream breaks and ignores late rows after navigation", async () => {
    cacheProjectList([project], Date.now());
    let fail!: (reason: Error) => void;
    vi.mocked(getProjects).mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
    const view = render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    const stream = vi.mocked(getProjects).mock.calls[0][1]!;
    const second = { ...project, id: "prj_other", title: "新收到的项目" };
    act(() => stream.onProjects([second]));
    await act(async () => fail(new Error("列表连接中断")));
    expect(screen.getByText(/列表连接中断/)).toBeVisible();
    for (const row of [project, second]) expect(screen.getByRole("heading", { name: row.title })).toBeVisible();
    expect(screen.getByLabelText("项目统计").querySelector("strong")).toHaveTextContent("1");

    vi.mocked(getProjects).mockImplementationOnce(() => new Promise(() => {}));
    fireEvent(window, new Event("focus"));
    const refreshing = vi.mocked(getProjects).mock.lastCall![1]!;
    view.unmount();
    expect(refreshing.signal.aborted).toBe(true);
    act(() => refreshing.onProjects([{ ...second, title: "过时的刷新" }]));
    expect(readCachedProjectList()?.projects.map(row => row.title)).toEqual([project.title, second.title]);
    clearProjectListMemoryCache();
    expect(readCachedProjectList()?.projects.map(row => row.title)).toEqual([project.title]);
  });

  it("keeps newer card progress during a stale stream and removes absent cached projects only on completion", async () => {
    const newer = { ...project, collaboration: { stateRevision: 8 }, updatedAt: "2026-11-01T12:00:00Z",
      overallProgress: { ...project.overallProgress, percent: 70, label: "详情已确认的进度" } };
    const old = { ...newer, collaboration: { stateRevision: 7 }, updatedAt: "2026-11-01T12:00:01Z",
      overallProgress: { ...newer.overallProgress, percent: 10, label: "旧进度" } };
    const removed = { ...project, id: "prj_removed", title: "已从服务端移除" };
    cacheProjectList([newer, removed], Date.now());
    let finish!: (rows: Project[]) => void;
    vi.mocked(getProjects).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    act(() => vi.mocked(getProjects).mock.calls[0][1]!.onProjects([old]));
    expect(screen.getByText(newer.overallProgress.label)).toBeVisible();
    expect(screen.getByRole("heading", { name: removed.title })).toBeVisible();
    await act(async () => finish([old]));
    expect(screen.queryByRole("heading", { name: removed.title })).not.toBeInTheDocument();
    expect(readCachedProjectList()?.projects).toMatchObject([{ collaboration: { stateRevision: 8 }, overallProgress: { percent: 70 } }]);
  });

  it("shows cached project cards immediately on re-entry while refreshing in the background", async () => {
    const first = render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    await screen.findByRole("heading", { name: project.title });
    expect(screen.queryByRole("heading", { name: "从一个例子开始" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "快速开始" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "导入 SDK workflow.json" })).not.toBeInTheDocument();
    await waitFor(() => expect(readCachedProjectList()?.projects).toHaveLength(1));
    first.unmount();

    let resolveProjects!: (projects: Project[]) => void;
    let resolveQueue!: (snapshot: QueueSnapshot) => void;
    vi.mocked(getProjects).mockImplementationOnce(() => new Promise((resolve) => { resolveProjects = resolve; }));
    vi.mocked(getQueue).mockImplementationOnce(() => new Promise((resolve) => { resolveQueue = resolve; }));
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);

    expect(screen.getByRole("heading", { name: project.title })).toBeVisible();
    expect(screen.queryByText("正在整理科研项目…")).not.toBeInTheDocument();
    const updated = { ...project, title: "最新项目状态", status: "completed" as const };
    await act(async () => resolveProjects([updated]));
    expect(screen.getByRole("heading", { name: updated.title })).toBeVisible();
    expect(screen.queryByRole("heading", { name: project.title })).not.toBeInTheDocument();
    expect(readCachedProjectList()?.projects[0].status).toBe("completed");
    await act(async () => resolveQueue(queue));
  });

  it("restores persisted cards after the in-memory cache is cleared and replaces them with an empty response", async () => {
    cacheProjectList([project], Date.now());
    clearProjectListMemoryCache();
    let resolveProjects!: (projects: Project[]) => void;
    vi.mocked(getProjects).mockImplementationOnce(() => new Promise((resolve) => { resolveProjects = resolve; }));
    const first = render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);

    expect(screen.getByRole("heading", { name: project.title })).toBeVisible();
    expect(screen.queryByText("正在整理科研项目…")).not.toBeInTheDocument();
    await act(async () => resolveProjects([]));
    expect(screen.queryByRole("heading", { name: project.title })).not.toBeInTheDocument();
    expect(readCachedProjectList()?.projects).toEqual([]);
    first.unmount();

    vi.mocked(getProjects).mockImplementationOnce(() => new Promise(() => {}));
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    expect(screen.queryByText("正在整理科研项目…")).not.toBeInTheDocument();
    expect(screen.getByLabelText("项目统计").querySelector("strong")).toHaveTextContent("0");
  });

  it("retains cached cards when the background refresh fails", async () => {
    cacheProjectList([project], Date.now());
    vi.mocked(getProjects).mockRejectedValueOnce(new Error("后台刷新暂不可用"));
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);

    expect(screen.getByRole("heading", { name: project.title })).toBeVisible();
    await screen.findByText(/后台刷新暂不可用/);
    expect(screen.getByRole("heading", { name: project.title })).toBeVisible();
    expect(readCachedProjectList()?.projects[0].id).toBe(project.id);
  });

  it("shows the backend's retained Git recovery reason instead of an idle resource queue", async () => {
    const reason = "等待恢复：opportunity 的 Git 操作结果待确认";
    vi.mocked(getProjects).mockResolvedValue([{ ...project, status: "queued", currentAgent: undefined, queuedAgent: undefined,
      runtime: { stateRevision: 3, status: "queued", phase: "collaboration:scoped-recovery-waiting", executionCount: 2, activities: [],
        waiting: { kind: "recovery", reason, agentId: "opportunity", executionId: "exec-a", operationId: "original-push" } } }]);
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    const heading = await screen.findByRole("heading", { name: project.title });
    const card = within(heading.closest("article")!);
    expect(card.getByText("等待恢复")).toBeVisible();
    expect(card.getByText(reason)).toBeVisible();
    expect(card.queryByText("排队中")).not.toBeInTheDocument();
    expect(card.queryByText("等待资源")).not.toBeInTheDocument();
  });

  it("makes expired GitHub authorization actionable on the project card", async () => {
    vi.mocked(getProjects).mockResolvedValue([githubAuthorizationProject(project)]);
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    const heading = await screen.findByRole("heading", { name: project.title });
    const card = within(heading.closest(".project-card-shell")! as HTMLElement);
    expect(card.getByText("等待授权修复")).toBeVisible();
    expect(card.getByRole("alert", { name: "GitHub 授权异常" })).toHaveTextContent("test-owner");
    expect(card.getByRole("link", { name: "前往 GitHub 账号" })).toHaveAttribute("href", "#/github-accounts");
    expect(card.queryByText("等待恢复")).not.toBeInTheDocument();
  });

  it("shows the first project response without waiting for the queue", async () => {
    let resolveQueue!: (snapshot: QueueSnapshot) => void;
    vi.mocked(getQueue).mockImplementationOnce(() => new Promise((resolve) => { resolveQueue = resolve; }));
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);

    expect(await screen.findByRole("heading", { name: project.title })).toBeVisible();
    expect(screen.queryByText("正在整理科研项目…")).not.toBeInTheDocument();
    await act(async () => resolveQueue(queue));
  });

  it("ignores an old page's response after a newer page has refreshed the cache", async () => {
    let resolveOldProjects!: (projects: Project[]) => void;
    vi.mocked(getProjects).mockImplementationOnce(() => new Promise((resolve) => { resolveOldProjects = resolve; }));
    const first = render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    first.unmount();

    const updated = { ...project, title: "新页面返回的项目" };
    vi.mocked(getProjects).mockResolvedValueOnce([updated]);
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    await screen.findByRole("heading", { name: updated.title });
    await act(async () => resolveOldProjects([project]));

    expect(screen.getByRole("heading", { name: updated.title })).toBeVisible();
    expect(readCachedProjectList()?.projects[0].title).toBe(updated.title);
  });

  it("does not restore deleted cached projects from a refresh started before deletion", async () => {
    const archived = { ...project, status: "cancelled" as const, archivedAt: "2026-10-12T00:00:00.000Z" };
    cacheProjectList([archived], Date.now());
    let resolveProjects!: (projects: Project[]) => void;
    vi.mocked(getProjects).mockImplementationOnce(() => new Promise((resolve) => { resolveProjects = resolve; }));
    vi.mocked(deleteArchivedProjects).mockResolvedValue({ successCount: 1, failureCount: 0,
      results: [{ projectId: archived.id, ok: true }] });
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    const previous = vi.mocked(getProjects).mock.calls[0][1]!;

    await user.click(screen.getByRole("button", { name: "已归档（1）" }));
    await user.click(screen.getByRole("button", { name: "批量管理" }));
    await user.click(screen.getByRole("checkbox", { name: `选择项目 ${archived.title}` }));
    await user.click(screen.getByRole("button", { name: "永久删除所选" }));
    await user.type(screen.getByRole("textbox", { name: "批量删除确认词" }), "永久删除");
    await user.click(screen.getByRole("button", { name: "永久删除" }));
    await screen.findByText("永久删除完成：成功 1 个，失败 0 个。");
    expect(previous.signal.aborted).toBe(true);
    act(() => previous.onProjects([archived]));
    await act(async () => resolveProjects([archived]));

    expect(screen.queryByRole("heading", { name: archived.title })).not.toBeInTheDocument();
    expect(readCachedProjectList()?.projects).toEqual([]);
  });

  it("refreshes projects independently while a queue request remains pending", async () => {
    let resolveQueue!: (snapshot: QueueSnapshot) => void;
    vi.mocked(getQueue).mockImplementationOnce(() => new Promise((resolve) => { resolveQueue = resolve; }));
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    await screen.findByRole("heading", { name: project.title });
    const updated = { ...project, title: "队列等待期间更新的项目" };
    vi.mocked(getProjects).mockResolvedValueOnce([updated]);
    fireEvent(document, new Event("visibilitychange"));

    expect(await screen.findByRole("heading", { name: updated.title })).toBeVisible();
    expect(getQueue).toHaveBeenCalledTimes(1);
    await act(async () => resolveQueue(queue));
  });

  it("shows a committed card while another row holds up the list, and retains it after the stale list arrives", async () => {
    vi.useFakeTimers();
    try {
      const previous = { ...project, updatedAt: "2026-11-01T00:00:00Z" };
      const completed = { ...previous, status: "completed" as const, phase: "accepted", updatedAt: "2026-11-01T00:00:01Z",
        overallProgress: { ...previous.overallProgress, percent: 100, label: "项目已完成" } };
      cacheProjectList([previous], Date.now());
      let finish!: (rows: Project[]) => void;
      vi.mocked(getProjects).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValue([completed]);
      await act(async () => { render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />); });
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
      expect(getProjectSummary).not.toHaveBeenCalled();
      expect(screen.getByText("项目已完成")).toBeVisible();
      await act(async () => finish([previous]));
      expect(screen.getByText("项目已完成")).toBeVisible();
      expect(readCachedProjectList()?.projects[0].overallProgress.percent).toBe(100);
    } finally { vi.useRealTimers(); }
  });

  it("keeps one current-project read across multiple polls and applies its response after the archive scan finishes", async () => {
    vi.useFakeTimers();
    try {
      const previous = { ...project, updatedAt: "2026-12-01T00:00:00Z" };
      cacheProjectList([previous], Date.now());
      let finishList!: (rows: Project[]) => void;
      let finishCards!: (rows: Project[]) => void;
      vi.mocked(getProjects).mockImplementationOnce(() => new Promise(resolve => { finishList = resolve; }))
        .mockImplementationOnce(() => new Promise(resolve => { finishCards = resolve; }));
      await act(async () => { render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />); });
      await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
      expect(vi.mocked(getProjects).mock.calls.map(([archived]) => archived)).toEqual([true, false]);
      expect(getProjectSummary).not.toHaveBeenCalled();
      const cardSignal = vi.mocked(getProjects).mock.calls[1][1]!.signal;
      await act(async () => finishList([previous]));
      expect(cardSignal.aborted).toBe(false);
      await act(async () => finishCards([{ ...previous, title: "新卡片结果", status: "completed", updatedAt: "2026-12-01T00:00:01Z" }]));
      expect(screen.getByRole("heading", { name: "新卡片结果" })).toBeVisible();
    } finally { vi.useRealTimers(); }
  });

  it("discovers new and resumed projects during a pending archive scan and keeps them when its older rows arrive", async () => {
    vi.useFakeTimers();
    try {
      const paused = { ...project, status: "paused" as const, updatedAt: "2026-12-01T00:00:00Z" };
      const resumed = { ...paused, title: "已恢复的项目", status: "running" as const, updatedAt: "2026-12-01T00:00:01Z" };
      const created = { ...resumed, id: "prj_external", title: "外部新建项目" };
      cacheProjectList([paused], Date.now());
      let finishList!: (rows: Project[]) => void;
      vi.mocked(getProjects).mockImplementationOnce(() => new Promise(resolve => { finishList = resolve; }))
        .mockResolvedValueOnce([resumed, created]);
      await act(async () => { render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />); });
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
      expect(getProjects).toHaveBeenCalledWith(false, expect.objectContaining({ onProjects: expect.any(Function) }));
      for (const row of [resumed, created]) expect(screen.getByRole("heading", { name: row.title })).toBeVisible();
      await act(async () => finishList([paused]));
      for (const row of [resumed, created]) expect(screen.getByRole("heading", { name: row.title })).toBeVisible();
    } finally { vi.useRealTimers(); }
  });

  it("reconciles externally archived and deleted projects when they leave the current-project list", async () => {
    vi.useFakeTimers();
    try {
      const removed = { ...project, id: "prj_removed", title: "外部删除" };
      const archived = { ...project, archivedAt: "2026-12-01T12:00:00Z", updatedAt: "2026-12-01T12:00:00Z" };
      vi.mocked(getProjects).mockResolvedValueOnce([project, removed]).mockResolvedValueOnce([]).mockResolvedValueOnce([archived]);
      await act(async () => { render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />); });
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
      expect(vi.mocked(getProjects).mock.calls.map(([all]) => all)).toEqual([true, false, true]);
      expect(readCachedProjectList()?.projects.map(row => [row.id, row.archivedAt])).toEqual([[archived.id, archived.archivedAt]]);
      expect(screen.queryByRole("heading", { name: removed.title })).not.toBeInTheDocument();
    } finally { vi.useRealTimers(); }
  });

  it("recovers a failed archive scan and clears refresh errors while keeping the greatest state revision", async () => {
    vi.useFakeTimers();
    try {
      const completed = { ...project, status: "completed" as const, title: "已确认完成",
        collaboration: { stateRevision: 9 }, updatedAt: "2026-12-01T12:00:00Z" };
      const stale = { ...project, status: "running" as const, title: "过时运行状态",
        collaboration: { stateRevision: 8 }, updatedAt: "2026-12-01T12:00:01Z" };
      const archived = { ...project, id: "prj_archive", archivedAt: "2026-12-01T11:00:00Z" };
      vi.mocked(getProjects).mockRejectedValueOnce(new Error("初次完整读取失败")).mockResolvedValueOnce([completed, archived])
        .mockRejectedValueOnce(new Error("当前项目刷新中断")).mockResolvedValueOnce([stale]);
      await act(async () => { render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />); });
      expect(screen.getByText(/初次完整读取失败/)).toBeVisible();
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
      expect(readCachedProjectList()?.projects).toHaveLength(2);
      expect(screen.queryByText(/初次完整读取失败/)).not.toBeInTheDocument();
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
      expect(screen.getByText(/当前项目刷新中断/)).toBeVisible();
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
      expect(screen.queryByText(/当前项目刷新中断/)).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { name: completed.title })).toBeVisible();
      expect(screen.queryByRole("heading", { name: stale.title })).not.toBeInTheDocument();
      expect(vi.mocked(getProjects).mock.calls.map(([all]) => all)).toEqual([true, true, false, false]);
    } finally { vi.useRealTimers(); }
  });

  it("updates project cards every two seconds without a page reload", async () => {
    vi.useFakeTimers();
    try {
      await act(async () => { render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />); });
      expect(screen.getByRole("heading", { name: project.title })).toBeVisible();
      vi.mocked(getProjects).mockResolvedValueOnce([{ ...project, title: "两秒后的最新状态", status: "completed" }]);
      await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
      const card = screen.getByRole("heading", { name: "两秒后的最新状态" }).closest("article")!;
      expect(card).toHaveAttribute("data-status-category", "terminal");
      expect(within(card).getByText("已完成")).toBeVisible();
    } finally { vi.useRealTimers(); }
  });

  it("revalidates immediately after a slow response when focus requested fresher status", async () => {
    let finish!: (projects: Project[]) => void;
    vi.mocked(getProjects).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    vi.mocked(getProjects).mockResolvedValueOnce([{ ...project, title: "焦点恢复后的最新状态", status: "running" }]);
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    fireEvent(window, new Event("focus"));
    await act(async () => finish([project]));
    expect(await screen.findByRole("heading", { name: "焦点恢复后的最新状态" })).toBeVisible();
    expect(getProjects).toHaveBeenCalledTimes(2);
  });

  it("does not let a pending action on an unmounted page overwrite a newer cached snapshot", async () => {
    const cancelled = { ...project, status: "cancelled" as const, phase: "cancelled" };
    vi.mocked(getProjects).mockResolvedValueOnce([cancelled]);
    let resolveAction!: (project: Project) => void;
    vi.mocked(projectAction).mockImplementationOnce(() => new Promise((resolve) => { resolveAction = resolve; }));
    const user = userEvent.setup();
    const first = render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    await screen.findByRole("heading", { name: cancelled.title });
    await user.click(screen.getByRole("button", { name: "归档项目" }));
    first.unmount();

    const updated = { ...cancelled, title: "重新进入后的新快照" };
    vi.mocked(getProjects).mockResolvedValueOnce([updated]);
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    await screen.findByRole("heading", { name: updated.title });
    await act(async () => resolveAction(cancelled));

    expect(readCachedProjectList()?.projects[0].title).toBe(updated.title);
    expect(getProjects).toHaveBeenCalledTimes(2);
  });

  it("restores saved counts before refresh finishes and replaces them with a real empty result", async () => {
    const first = render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    await screen.findByLabelText("正在推进 1");
    await waitFor(() => expect(readCachedProjectOverview()?.total).toBe(1));
    first.unmount();

    let resolveProjects!: (projects: Project[]) => void;
    vi.mocked(getProjects).mockImplementationOnce(() => new Promise((resolve) => { resolveProjects = resolve; }));
    const second = render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    const summary = screen.getByLabelText("项目统计");
    expect(summary.querySelector("strong")).toHaveTextContent("1");
    expect(screen.getByLabelText("正在推进 1")).toBeInTheDocument();
    expect(summary).toHaveAttribute("aria-busy", "true");
    await act(async () => resolveProjects([]));
    expect(summary.querySelector("strong")).toHaveTextContent("0");
    expect(summary).toHaveAttribute("aria-busy", "false");
    expect(readCachedProjectOverview()?.total).toBe(0);
    second.unmount();

    vi.mocked(getProjects).mockImplementationOnce(() => new Promise(() => {}));
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    expect(screen.getByLabelText("项目统计").querySelector("strong")).toHaveTextContent("0");
  });

  it("retains cached statistics when the initial refresh fails", async () => {
    cacheProjectOverview({ total: 7, archived: 2, totalCycles: 13,
      statusCounts: { active: 2, attention: 3, stopping: 1, terminal: 1 } });
    vi.mocked(getProjects).mockRejectedValueOnce(new Error("项目服务暂不可用"));
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    await screen.findByText("项目服务暂不可用");
    expect(screen.getByLabelText("项目统计").querySelector("strong")).toHaveTextContent("7");
    expect(screen.getByLabelText("正在推进 2")).toBeInTheDocument();
    expect(readCachedProjectOverview()?.total).toBe(7);
  });

  it("shows unknown counts instead of false zeroes before the first successful response", async () => {
    let resolveProjects!: (projects: Project[]) => void;
    vi.mocked(getProjects).mockImplementationOnce(() => new Promise((resolve) => { resolveProjects = resolve; }));
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    const summary = screen.getByLabelText("项目统计");
    expect(Array.from(summary.querySelectorAll("strong"), (element) => element.textContent)).toEqual(Array(6).fill("—"));
    await act(async () => resolveProjects([project]));
    expect(summary.querySelector("strong")).toHaveTextContent("1");
  });

  it("classifies every project status into one list category", () => {
    const statuses: Record<ProjectStatus, ReturnType<typeof classifyProjectStatus>> = {
      draft: "attention",
      queued: "active",
      running: "active",
      retrying: "active",
      interrupting: "stopping",
      interrupted: "attention",
      pausing: "stopping",
      paused: "attention",
      cancelling: "stopping",
      cancelled: "terminal",
      stopping: "stopping",
      stopped: "terminal",
      completed: "terminal",
      failed: "terminal"
    };

    for (const [status, category] of Object.entries(statuses)) {
      expect(classifyProjectStatus(status as ProjectStatus)).toBe(category);
    }
  });

  it("counts paused projects as attention and keeps them out of the active filter", async () => {
    const pausedProjects = Array.from({ length: 14 }, (_, index): Project => ({
      ...project,
      id: `prj_paused_${String(index).padStart(2, "0")}`,
      title: `暂停项目 ${index + 1}`,
      status: "paused",
      phase: "paused",
      currentAgent: undefined,
      queuedAgent: "execution",
      queuePosition: undefined,
      createdAt: new Date(Date.UTC(2026, 8, 1, 0, index)).toISOString()
    }));
    vi.mocked(getProjects).mockResolvedValue(pausedProjects);
    const user = userEvent.setup();

    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);

    expect(await screen.findByLabelText("正在推进 0")).toBeVisible();
    expect(screen.getByLabelText("待处理 14")).toBeVisible();

    await user.click(screen.getByRole("tab", { name: "进行中" }));
    expect(await screen.findByText("没有正在推进的项目")).toBeVisible();
    expect(screen.queryByText(pausedProjects[13].title)).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "待处理" }));
    const pausedTitle = await screen.findByText(pausedProjects[13].title);
    expect(pausedTitle.closest("article")).toHaveAttribute(
      "data-status-category",
      "attention"
    );
    expect(screen.queryByText("没有正在推进的项目")).not.toBeInTheDocument();
  });

  it("restores the quick task text when the page remounts", async () => {
    function DraftHost() {
      const [requirement, setRequirement] = useState("");
      const [visible, setVisible] = useState(true);
      return <>
        <button onClick={() => setVisible((current) => !current)}>切换页面</button>
        {visible && <ProjectListPage
          onCreate={vi.fn()}
          onOpen={vi.fn()}
          quickDraft={{ requirement, onRequirementChange: setRequirement }}
        />}
      </>;
    }
    const user = userEvent.setup();
    render(<DraftHost />);
    openQuickTask();

    const draft = "这段快速任务说明尚未保存";
    await user.type(screen.getByRole("textbox", { name: "研究任务需求" }), draft);
    await user.click(screen.getByRole("button", { name: "切换页面" }));
    expect(screen.queryByRole("textbox", { name: "研究任务需求" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "切换页面" }));
    openQuickTask();
    expect(screen.getByRole("textbox", { name: "研究任务需求" })).toHaveValue(draft);
  });

  it("shows Catalog load failure on launch while quick draft save remains available", async () => {
    vi.mocked(getCatalog).mockRejectedValue(new Error("运行目录服务超时"));
    const savedTask: SavedResearchTask = {
      schemaVersion: 2,
      kind: "scienceevolve-saved-research-task",
      id: "task_quick_catalog_failure_000000001",
      title: "Catalog 故障期间的快速草稿",
      requirement: "Catalog 暂时不可用时仍可保存完整研究任务副本。",
      createdAt: "2026-09-16T00:00:00.000Z",
      updatedAt: "2026-09-16T00:00:00.000Z",
      agents: DEFAULT_AGENTS,
      orchestration: structuredClone(DEFAULT_AGENT_ORCHESTRATION)
    };
    vi.mocked(createSavedResearchTask).mockResolvedValue(savedTask);
    vi.mocked(getSavedResearchTasks).mockResolvedValue([savedTask]);
    const user = userEvent.setup();

    const page = (view: "projects" | "saved-tasks" = "projects") => <ProjectListPage view={view} onCreate={vi.fn()} onOpen={vi.fn()} />;
    const { rerender } = render(page());
    openQuickTask();

    const input = await screen.findByPlaceholderText(
      "描述研究问题、数据约束、评价指标和期望产物…"
    );
    const quickForm = input.closest("form");
    expect(quickForm).not.toBeNull();
    await user.type(input, savedTask.requirement);
    expect(within(quickForm!).queryByText(/运行目录加载失败/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "提交并继续" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "提交并继续" }));
    expect(within(quickForm!).getByText("运行目录加载失败：运行目录服务超时").closest('[role="status"]')).toHaveClass("launch-advisory");
    fireEvent.click(screen.getByRole("button", { name: "关闭快速发起" }));
    rerender(page("saved-tasks"));
    const savedStart = await screen.findByRole("button", { name: `启动任务 ${savedTask.title}` });
    expect(savedStart).toBeEnabled();
    await user.click(savedStart);
    expect(within(screen.getByRole("region", { name: "已保存科研任务" })).getByText("运行目录加载失败：运行目录服务超时").closest('[role="status"]'))
      .toHaveClass("launch-advisory");

    rerender(page());
    openQuickTask();
    await user.click(screen.getByRole("button", { name: "保存研究任务副本" }));

    await waitFor(() => expect(createSavedResearchTask).toHaveBeenCalledTimes(1));
    expect(createProject).not.toHaveBeenCalled();
  });

  it("reports an empty loaded Catalog only when launching", async () => {
    vi.mocked(getCatalog).mockResolvedValue({
      skills: [],
      models: [],
      gateways: [],
      harnesses: [],
      agentPrompts: {}
    });

    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    openQuickTask();

    fireEvent.change(screen.getByRole("textbox", { name: "研究任务需求" }), { target: { value: "运行目录为空时允许显式尝试启动。" } });
    await act(async () => {});
    expect(screen.queryByText(/服务端没有可用的 Workflow Harness/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "提交并继续" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "提交并继续" }));
    expect(screen.getByText(/运行目录已加载，但服务端没有可用的 Workflow Harness。/).closest('[role="status"]')).toHaveClass("launch-advisory");
    expect(screen.getByRole("button", { name: "强制启动" })).toBeEnabled();
  });

  it("reports missing global Gateways after clicking quick and saved-task launch", async () => {
    const savedTask: SavedResearchTask = {
      schemaVersion: 2,
      kind: "scienceevolve-saved-research-task",
      id: "task_no_gateway_000000000000000001",
      title: "无网关历史任务",
      requirement: "服务端没有任何全局网关时显示实际配置检查结果。",
      createdAt: "2026-09-16T00:00:00.000Z",
      updatedAt: "2026-09-16T00:00:00.000Z",
      agents: DEFAULT_AGENTS,
      orchestration: structuredClone(DEFAULT_AGENT_ORCHESTRATION)
    };
    vi.mocked(getSavedResearchTasks).mockResolvedValue([savedTask]);
    vi.mocked(getCatalog).mockResolvedValue({
      skills: [],
      models: ["nex-agi/Nex-N2-Pro"],
      gateways: [],
      harnesses: [{
        id: "codex",
        label: "Codex",
        adapterVersion: "1",
        nativeProtocol: "responses",
        purposes: ["workflow", "explainer", "probe"],
        mode: "workflow",
        notes: "OpenFARS Codex Runner",
        capabilities: {
          durableSession: true, officialEvents: true, toolEvents: true, usageEvents: true,
          readOnlyExplainer: true, webSearch: true, skills: true, mcp: true
        },
        available: true
      }],
      defaultHarnessId: "codex",
      agentPrompts: {}
    });

    const page = (view: "projects" | "saved-tasks" = "projects") => <ProjectListPage view={view} onCreate={vi.fn()} onOpen={vi.fn()} />;
    const { rerender } = render(page());
    openQuickTask();

    expect(screen.queryByText(/服务端没有可用的全局网关/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "研究任务需求" }), { target: { value: savedTask.requirement } });
    expect(screen.getByRole("button", { name: "提交并继续" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "提交并继续" }));
    expect((await screen.findByText(/运行目录已加载，但服务端没有可用的全局网关。/)).closest('[role="status"]')).toHaveClass("launch-advisory");
    fireEvent.click(screen.getByRole("button", { name: "关闭快速发起" }));
    rerender(page("saved-tasks"));
    const savedStart = await screen.findByRole("button", { name: `启动任务 ${savedTask.title}` });
    expect(savedStart).toBeEnabled();
    fireEvent.click(savedStart);
    expect(within(screen.getByRole("region", { name: "已保存科研任务" })).getByText(/服务端没有可用的全局网关/).closest('[role="status"]'))
      .toHaveClass("launch-advisory");
    expect(createProject).not.toHaveBeenCalled();
  });

  it("saves quick briefs and lets users inspect, edit, start and delete saved tasks", async () => {
    const savedTask: SavedResearchTask = {
      schemaVersion: 2,
      kind: "scienceevolve-saved-research-task",
      id: "task_00000000000000000000000000000001",
      title: "快速保存课题",
      requirement: "快速保存课题。保存快速发起内容与当前选择的完整 Agent 配置供以后启动。",
      createdAt: "2026-08-08T00:00:00.000Z",
      updatedAt: "2026-08-08T00:00:00.000Z",
      agents: defaultAgentsWithCatalogHarness,
      orchestration: structuredClone(DEFAULT_AGENT_ORCHESTRATION)
    };
    vi.mocked(createSavedResearchTask).mockResolvedValue(savedTask);
    vi.mocked(createProject).mockResolvedValue({
      ...project,
      id: "prj_started_from_saved_task",
      title: savedTask.title,
      requirement: savedTask.requirement
    });
    const onEditSavedTask = vi.fn();
    const user = userEvent.setup();
    const page = (view: "projects" | "saved-tasks" = "projects") => <ProjectListPage view={view} onCreate={vi.fn()} onOpen={vi.fn()} onEditSavedTask={onEditSavedTask} />;
    const { rerender } = render(page());
    openQuickTask();

    const quickInput = screen.getByPlaceholderText(
      "描述研究问题、数据约束、评价指标和期望产物…"
    );
    await user.type(quickInput, savedTask.requirement);
    await user.click(screen.getByRole("button", { name: "保存" }));
    await user.click(screen.getByRole("menuitem", { name: /仅本次项目使用/ }));
    await waitFor(() =>
      expect(createSavedResearchTask).toHaveBeenCalledWith({
        title: savedTask.title,
        requirement: savedTask.requirement,
        agents: defaultAgentsWithCatalogHarness,
        orchestration: DEFAULT_AGENT_ORCHESTRATION,
        git: { enabled: false }
      })
    );
    expect(screen.queryByRole("region", { name: "已保存科研任务" })).toBeNull();
    expect(screen.getByRole("link", { name: "已保存任务" })).toHaveAttribute("href", "#/saved-tasks");
    rerender(page("saved-tasks"));
    expect(
      screen.getByRole("region", { name: "已保存科研任务" })
    ).toHaveTextContent(savedTask.title);

    await user.click(
      screen.getByRole("button", { name: `查看任务 ${savedTask.title}` })
    );
    expect(screen.getByText("完整科研需求")).toBeInTheDocument();
    expect(screen.getAllByText("nex-agi/Nex-N2-Pro").length).toBeGreaterThan(0);
    const mainConfigSummary = screen.getByLabelText("查看main完整配置");
    await user.click(mainConfigSummary);
    const mainConfig = mainConfigSummary.closest("details");
    expect(mainConfig).not.toBeNull();
    expect(within(mainConfig!).getByText("Prompt")).toBeInTheDocument();
    expect(within(mainConfig!).getByText("权限：原生完全访问")).toBeInTheDocument();
    expect(within(mainConfig!).getByText("固定 Skills")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: `编辑任务 ${savedTask.title}` })
    );
    expect(onEditSavedTask).toHaveBeenCalledWith(savedTask.id);

    await user.click(
      screen.getByRole("button", { name: `启动任务 ${savedTask.title}` })
    );
    await waitFor(() =>
      expect(createProject).toHaveBeenCalledWith({
        title: savedTask.title,
        requirement: savedTask.requirement,
        sourceSavedTaskId: savedTask.id,
        agents: defaultAgentsWithCatalogHarness,
        orchestration: DEFAULT_AGENT_ORCHESTRATION,
        git: { enabled: false }
      })
    );
    expect(
      await screen.findByText("prj_started_from_saved_task")
    ).toBeInTheDocument();

    vi.spyOn(window, "confirm").mockReturnValue(true);
    await user.click(
      screen.getByRole("button", { name: `删除任务 ${savedTask.title}` })
    );
    await waitFor(() =>
      expect(deleteSavedResearchTask).toHaveBeenCalledWith(savedTask.id)
    );
  });

  it("shows task identity, overall progress, queued agent and shared kind queues", async () => {
    const intervalSpy = vi.spyOn(window, "setInterval");
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);

    expect(await screen.findByText("prj_waiting")).toBeInTheDocument();
    expect(screen.getByText("执行智能体等待重试")).toBeInTheDocument();
    expect(screen.getByText("流程进度 42%")).toBeInTheDocument();
    expect(screen.getByText("队列 #2 / 3")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Agent 队列看板" })).toBeInTheDocument();
    expect(screen.getAllByText("prj_active").length).toBeGreaterThan(0);
    expect(screen.getByText("1/10 槽占用 · 1 个排队")).toBeInTheDocument();
    expect(screen.getByText("Token 消耗每 10 分钟更新")).toBeInTheDocument();
    expect(
      screen.getByTitle("累计 123,456 tokens；每 10 分钟更新")
    ).toBeInTheDocument();
    expect(intervalSpy).toHaveBeenCalledWith(expect.any(Function), 10 * 60_000);
    intervalSpy.mockRestore();
  });

  it("shows concurrent calls in one Git project separately and keeps recovery out of active counts", async () => {
    vi.mocked(getQueue).mockResolvedValue({ main: { capacity: 10, activeProjectIds: [project.id], activeTasks: [{ id: "leader", projectId: project.id, agentId: "leader", state: "running" }], queued: [] },
      worker: { capacity: 10, activeProjectIds: [project.id], activeTasks: [{ id: "a", projectId: project.id, agentId: "alice", state: "running" }, { id: "b", projectId: project.id, agentId: "bob", state: "starting" }],
        recoveringTasks: [{ id: "old", projectId: project.id, agentId: "retained-agent", state: "recovering" }],
        queued: [{ id: "q1", projectId: project.id, agentId: "alice", position: 1, enteredAt: "2026-10-14T00:00:00Z" }, { id: "q2", projectId: project.id, agentId: "bob", position: 2, enteredAt: "2026-10-14T00:00:00Z" }],
        pools: [{ id: "project-pool", scope: "project", projectId: project.id, capacity: 2, occupied: 2 }] } });
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    const board = within(await screen.findByRole("region", { name: "Agent 队列看板" }));
    expect(await board.findByText("2 个调用中 · 2 个排队")).toBeVisible();
    expect(board.getByText("2 个任务正在执行")).toBeVisible();
    expect(board.getByText("bob · 正在启动")).toBeVisible();
    expect(board.getByText("leader · 调用中")).toBeVisible();
    expect(board.getByText("1 个调用等待恢复")).toBeVisible();
    expect(board.getByText("1 个项目队列 · 单项目并发上限 2")).toBeVisible();
  });

  it("keeps queue refresh failures visible when a previous snapshot is retained", async () => {
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    const board = within(await screen.findByRole("region", { name: "Agent 队列看板" }));
    await board.findByText("1/10 槽占用 · 1 个排队");
    vi.mocked(getQueue).mockRejectedValue(new Error("队列服务不可用"));
    await user.click(board.getByRole("button", { name: "刷新" }));
    expect(await board.findByText(/当前显示最近一次成功读取的快照/)).toBeVisible();
    expect(board.getByText("1/10 槽占用 · 1 个排队")).toBeVisible();
  });

  it("does not claim idle slots when no queue snapshot is available", async () => {
    vi.mocked(getQueue).mockRejectedValue(new Error("队列服务不可用"));
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    const board = within(await screen.findByRole("region", { name: "Agent 队列看板" }));
    expect(await board.findByText(/队列快照暂不可用/)).toBeVisible();
    expect(board.queryByText(/槽位空闲/)).not.toBeInTheDocument();
    expect(board.getAllByText("状态未读取")).toHaveLength(2);
  });

  it("keeps project cards newest-to-oldest by start time across live refreshes", async () => {
    const oldest: Project = {
      ...project,
      id: "prj_oldest",
      title: "最早启动项目",
      createdAt: "2026-07-31T08:00:00.000Z",
      updatedAt: "2026-08-01T10:00:00.000Z"
    };
    const middle: Project = {
      ...project,
      id: "prj_middle",
      title: "中间启动项目",
      createdAt: "2026-07-31T09:00:00.000Z",
      updatedAt: "2026-08-01T09:00:00.000Z"
    };
    const newest: Project = {
      ...project,
      id: "prj_newest",
      title: "最新启动项目",
      createdAt: "2026-07-31T10:00:00.000Z",
      updatedAt: "2026-07-31T10:00:00.000Z"
    };
    vi.mocked(getProjects)
      .mockReset()
      .mockResolvedValueOnce([oldest, newest, middle])
      .mockResolvedValueOnce([
        { ...middle, updatedAt: "2026-08-01T12:00:00.000Z" },
        { ...oldest, updatedAt: "2026-08-01T13:00:00.000Z" },
        newest
      ]);

    const { container } = render(
      <ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />
    );
    expect(await screen.findByText("最新启动项目")).toBeInTheDocument();

    const displayedTitles = () =>
      [...container.querySelectorAll(".project-grid .project-card h3")].map(
        (heading) => heading.textContent
      );
    expect(displayedTitles()).toEqual([
      "最新启动项目",
      "中间启动项目",
      "最早启动项目"
    ]);

    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(getProjects).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(displayedTitles()).toEqual([
        "最新启动项目",
        "中间启动项目",
        "最早启动项目"
      ])
    );
  });

  it("renders large project portfolios in bounded batches", async () => {
    const manyProjects = Array.from({ length: 13 }, (_, index): Project => ({
      ...project,
      id: `prj_batch_${index}`,
      title: `批次项目 ${index + 1}`,
      createdAt: new Date(Date.UTC(2026, 7, 1, 0, index)).toISOString()
    }));
    vi.mocked(getProjects).mockReset().mockResolvedValue(manyProjects);
    const user = userEvent.setup();
    const { container } = render(
      <ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />
    );

    expect(await screen.findByText("批次项目 13")).toBeInTheDocument();
    expect(container.querySelectorAll(".project-grid .project-card")).toHaveLength(12);
    expect(screen.queryByText("批次项目 1")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "再显示 1 个" }));
    expect(await screen.findByText("批次项目 1")).toBeInTheDocument();
    expect(container.querySelectorAll(".project-grid .project-card")).toHaveLength(13);
  });

  it("submits consecutive quick tasks with the default agent configuration", async () => {
    const created = { ...project, id: "prj_created", title: "新的研究需求" };
    vi.mocked(createProject).mockResolvedValue(created);
    const onOpen = vi.fn();
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={onOpen} />);
    openQuickTask();

    const input = await screen.findByPlaceholderText(
      "描述研究问题、数据约束、评价指标和期望产物…"
    );
    await user.type(input, "研究一个可复现的多智能体调度基准并输出论文");
    await user.click(screen.getByRole("button", { name: "提交并继续" }));

    await waitFor(() => expect(createProject).toHaveBeenCalledTimes(1));
    expect(createProject).toHaveBeenCalledWith(
      expect.objectContaining({
        requirement: "研究一个可复现的多智能体调度基准并输出论文",
        agents: defaultAgentsWithCatalogHarness,
        orchestration: DEFAULT_AGENT_ORCHESTRATION
      })
    );
    expect(input).toHaveValue("");
    expect(screen.getByText("prj_created")).toBeInTheDocument();
    expect(screen.getByText(/可继续提交下一条需求/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /查看任务/ }));
    expect(onOpen).toHaveBeenCalledWith("prj_created");
  });

  it("lets quick start edit the orchestration template before launch", async () => {
    vi.mocked(createProject).mockResolvedValue({
      ...project,
      id: "prj_quick_orchestration"
    });
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    openQuickTask();

    await user.click(
      await screen.findByRole("button", { name: "高级配置" })
    );
    const advancedDialog = await screen.findByRole("dialog", {
      name: "高级配置",
    });
    expect(
      within(advancedDialog).getByText("文字版 Workflow 编排")
    ).toBeInTheDocument();
    await user.selectOptions(
      within(advancedDialog).getByLabelText("输入目标外层节点"),
      "execution"
    );
    await user.selectOptions(
      within(advancedDialog).getByLabelText("执行智能体第 1 条出边目标"),
      "writing"
    );
    await user.click(within(advancedDialog).getByRole("button", { name: "完成" }));
    const input = screen.getByPlaceholderText(
      "描述研究问题、数据约束、评价指标和期望产物…"
    );
    await user.type(input, "从 Execution 开始验证一个自定义快速启动编排流程。");
    await user.click(screen.getByRole("button", { name: "提交并继续" }));

    await waitFor(() => expect(createProject).toHaveBeenCalledTimes(1));
    expect(vi.mocked(createProject).mock.calls[0][0].orchestration).toMatchObject({
      input: { target: "execution" },
      routes: {
        execution: [{ target: "writing", kind: "strong" }]
      }
    });
  });

  it.each([true, false])("quick-starts with a saved project Agent configuration preset (exact reasoning match: %s)", async exactMatch => {
    const savedPreset: AgentConfigPreset = {
      ...defaultPreset,
      id: "cfg_00000000000000000000000000000001",
      name: "高思考实验配置",
      builtin: false,
      sourceProjectId: "prj_00000000000000000000000000000001",
      sourceProjectTitle: "来源项目",
      agents: {
        ...defaultAgentsWithCatalogHarness,
        execution: {
          ...defaultAgentsWithCatalogHarness.execution,
          model: "gpt-5.6-terra",
          reasoningEffort: "xhigh",
          instructions: "Use the exported execution prompt.",
          skills: ["builtin:experiment-runner", "builtin:inspire"],
          autoSkills: ["builtin:nature-figure"],
          mcpServers: [
            { name: "metrics", url: "https://metrics.example.test/mcp" }
          ]
        }
      }
    };
    vi.mocked(getAgentConfigPresets).mockResolvedValue([
      defaultPreset,
      savedPreset
    ]);
    const model = savedPreset.agents.execution.model;
    if (exactMatch) {
      const catalog = await getCatalog();
      const tests = runtimeGateway.tests!.filter(test => test.model === model);
      vi.mocked(getCatalog).mockResolvedValue({ ...catalog, gateways: [{
        ...runtimeGateway,
        modelReasoning: { [model]: { parameter: "reasoning_effort", options: [
          { id: "provider-xhigh", label: "最高", value: "xhigh" }
        ] } },
        tests: [...runtimeGateway.tests!, ...tests.map(test => ({ ...test, reasoningOptionId: "provider-xhigh" }))]
      }] });
    }
    vi.mocked(createProject).mockResolvedValue({
      ...project,
      id: "prj_quick_preset"
    });
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    openQuickTask();

    await user.selectOptions(
      await screen.findByLabelText("快速启动 Agent 配置"),
      savedPreset.id
    );
    expect(
      screen.getByRole("option", { name: /高思考实验配置/ })
    ).toBeInTheDocument();
    await user.type(
      screen.getByPlaceholderText("描述研究问题、数据约束、评价指标和期望产物…"),
      "使用保存的完整智能体配置运行新的可复现实验研究任务"
    );
    await user.click(screen.getByRole("button", { name: "提交并继续" }));

    const expectedExecution = structuredClone(savedPreset.agents.execution);
    delete expectedExecution.reasoningEffort;
    if (exactMatch) {
      expectedExecution.gatewayReasoningOption = "provider-xhigh";
      expect(screen.queryByRole("button", { name: "强制启动" })).not.toBeInTheDocument();
    } else {
      expectedExecution.reasoningMigrationWarning =
        "旧 Harness 思考深度“xhigh”无法精确匹配当前 Gateway/model 选项，已改用 Provider 默认值";
      const warning = await screen.findByText(`execution：${expectedExecution.reasoningMigrationWarning}`);
      expect(warning).toBeVisible();
      expect(createProject).not.toHaveBeenCalled();
      await user.click(within(warning.closest('[role="status"]')!).getByRole("button", { name: "强制启动" }));
    }
    await waitFor(() => expect(createProject).toHaveBeenCalledTimes(1));
    expect(vi.mocked(createProject).mock.calls[0][0].agents.execution).toEqual(
      expectedExecution
    );
  });

  it("keeps quick launch clickable and reports invalid requirements before contacting the server", async () => {
    vi.mocked(createProject).mockResolvedValue({ ...project, id: "prj_click_to_validate" });
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    openQuickTask();
    await screen.findByRole("option", { name: "系统默认配置" });
    const start = screen.getByRole("button", { name: "提交并继续" });
    expect(start).toBeEnabled();
    await user.click(start);
    expect(screen.getByRole("alert")).toHaveTextContent("请至少输入 10 个字符");
    expect(createProject).not.toHaveBeenCalled();
    await user.type(screen.getByRole("textbox", { name: "研究任务需求" }), "修正研究需求后再正式启动项目，不能悄悄忽略点击。");
    await user.click(start);
    await waitFor(() => expect(createProject).toHaveBeenCalledTimes(1));
  });

  it.each([2, 3] as const)("starts a quick Git task from v%s without requiring or adding collaboration groups", async schemaVersion => {
    const preset = structuredClone(defaultPreset);
    if (schemaVersion === 3) upgradeLegacyGroups(preset.orchestration);
    const expectedGraph = structuredClone(preset.orchestration.scopedWorkflow);
    vi.mocked(getAgentConfigPresets).mockResolvedValue([preset]);
    vi.mocked(createProject).mockResolvedValue({ ...project, id: "prj_quick_git_without_group" });
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    openQuickTask();
    await screen.findByRole("option", { name: "系统默认配置" });
    const gitSwitch = screen.getByRole("switch", { name: "快速发起启用 Git 机制" });
    await user.click(gitSwitch);
    expect(gitSwitch).toBeChecked();
    expect(gitSwitch).toBeEnabled();
    await user.click(gitSwitch);
    expect(gitSwitch).not.toBeChecked();
    await user.click(gitSwitch);
    await user.type(screen.getByRole("textbox", { name: "研究任务需求" }), "使用 Git 管理普通 Workflow 的研究产物，不创建协作组。");
    const start = screen.getByRole("button", { name: "提交并继续" });
    await waitFor(() => expect(start).toBeEnabled());
    await user.click(start);
    await waitFor(() => expect(createProject).toHaveBeenCalledTimes(1));
    const input = vi.mocked(createProject).mock.calls[0]![0];
    expect(input.git).toEqual({ enabled: true, provider: "github", accountId: GITHUB_ACCOUNT_ID });
    expect(input.orchestration?.collaborations).toEqual([]);
    expect(input.orchestration?.schemaVersion).toBe(schemaVersion);
    expect(input.orchestration?.scopedWorkflow).toEqual(expectedGraph);
    expect(input.orchestration?.agents).toEqual(DEFAULT_AGENT_ORCHESTRATION.agents);
    expect(input.orchestration?.routes).toEqual(DEFAULT_AGENT_ORCHESTRATION.routes);
  });

  it("starts valid v3 saved tasks and quick presets while rejecting incomplete scoped graphs", async () => {
    const orchestration = structuredClone(DEFAULT_AGENT_ORCHESTRATION);
    upgradeLegacyGroups(orchestration);
    addScopedGroup(orchestration, {
      id: "evidence_group", displayName: "Evidence group",
      leaderAgentId: "main", memberAgentIds: ["idea", "execution"]
    });
    orchestration.routes.evidence_group = [{ target: "review", kind: "strong" }];
    orchestration.routes.main.push({ target: "evidence_group", kind: "weak" });
    const savedTask: SavedResearchTask = {
      schemaVersion: 2, kind: "scienceevolve-saved-research-task",
      id: "task_scoped_start_0000000000000001",
      title: "有效的分层协作课题", requirement: "使用保存的分层 Workflow 配置启动并核对图结构与 Git 设置。",
      agents: defaultAgentsWithCatalogHarness, orchestration,
      git: { enabled: true, provider: "github", accountId: GITHUB_ACCOUNT_ID },
      createdAt: "2026-09-29T00:00:00.000Z", updatedAt: "2026-09-29T00:00:00.000Z"
    };
    const incomplete = structuredClone(savedTask);
    incomplete.id = "task_scoped_incomplete_0000000001";
    incomplete.title = "未连完的分层草稿";
    incomplete.orchestration.scopedWorkflow!.groups[0]!.workflow.routes = {};
    const preset: AgentConfigPreset = {
      ...defaultPreset, id: "cfg_scoped_start_0000000000000001",
      name: "分层协作配置", builtin: false, agents: savedTask.agents, orchestration
    };
    vi.mocked(getSavedResearchTasks).mockResolvedValue([savedTask, incomplete]);
    vi.mocked(getAgentConfigPresets).mockResolvedValue([defaultPreset, preset]);
    vi.mocked(createProject).mockResolvedValue({ ...project, id: "prj_scoped_start" });
    const user = userEvent.setup();
    const page = (view: "projects" | "saved-tasks" = "projects") => <ProjectListPage view={view} onCreate={vi.fn()} onOpen={vi.fn()} />;
    const { rerender } = render(page());
    rerender(page("saved-tasks"));
    const start = await screen.findByRole("button", { name: `启动任务 ${savedTask.title}` });
    await waitFor(() => expect(start).toBeEnabled());
    expect(screen.getByRole("button", { name: `启动任务 ${incomplete.title}` })).toBeEnabled();
    await user.click(start);
    await waitFor(() => expect(createProject).toHaveBeenCalledTimes(1));
    expect(vi.mocked(createProject).mock.calls[0]![0]).toMatchObject({
      title: savedTask.title, orchestration, git: savedTask.git
    });
    rerender(page());
    openQuickTask();
    await user.selectOptions(screen.getByLabelText("快速启动 Agent 配置"), preset.id);
    const gitSwitch = screen.getByRole("switch", { name: "快速发起启用 Git 机制" });
    await user.click(gitSwitch);
    expect(gitSwitch).toBeChecked();
    expect(gitSwitch).toBeEnabled();
    await user.click(gitSwitch);
    expect(gitSwitch).not.toBeChecked();
    await user.type(screen.getByRole("textbox", { name: "研究任务需求" }), savedTask.requirement);
    const quickStart = screen.getByRole("button", { name: "提交并继续" });
    expect(quickStart).toBeEnabled();
    await user.click(quickStart);
    await waitFor(() => expect(createProject).toHaveBeenCalledTimes(2));
    expect(vi.mocked(createProject).mock.calls[1]![0]).toMatchObject({
      orchestration, git: { enabled: false }
    });
  });

  it("creates and edits reusable presets through the Workflow editor", async () => {
    const created = { ...defaultPreset, id: "cfg_custom", builtin: false, name: "材料研究" };
    const updated = { ...created, name: "材料研究修订" };
    vi.mocked(createAgentConfigPreset).mockResolvedValueOnce(created);
    vi.mocked(updateAgentConfigPreset).mockResolvedValueOnce(updated);
    render(<AgentPresetManagementPage onBack={vi.fn()} />);
    await screen.findByRole("button", { name: "复制并编辑 系统默认配置" });
    fireEvent.click(screen.getByRole("button", { name: "新建预设" }));
    const editor = screen.getByRole("dialog", { name: "新建 Agent 配置" });
    fireEvent.change(within(editor).getByRole("textbox", { name: "工作流名称" }), { target: { value: created.name } });
    fireEvent.click(within(editor).getByRole("button", { name: "保存流程" }));
    fireEvent.click(await screen.findByRole("button", { name: `编辑配置 ${created.name}` }));
    expect(createAgentConfigPreset).toHaveBeenCalledWith(expect.objectContaining({ name: created.name, agents: expect.objectContaining({ main: expect.any(Object) }) }));

    const edit = screen.getByRole("dialog", { name: "编辑 Agent 配置" });
    fireEvent.change(within(edit).getByRole("textbox", { name: "工作流名称" }), { target: { value: updated.name } });
    fireEvent.click(within(edit).getByRole("button", { name: "保存流程" }));
    expect(await screen.findByRole("button", { name: `编辑配置 ${updated.name}` })).toBeVisible();
    expect(updateAgentConfigPreset).toHaveBeenCalledWith(created.id, expect.objectContaining({ name: updated.name }));
  });

  it("imports an SDK visualization in the dedicated preset library", async () => {
    const imported: AgentConfigPreset = {
      ...structuredClone(defaultPreset), id: "cfg_sdk_preview", name: "SDK preview", builtin: false,
      importSource: { filename: "workflow.json", text: "{\"sdk\":true}", notices: [] }
    };
    imported.agents.idea.skills = ["./skills/not-installed"];
    imported.agents.idea.harness = "codex";
    vi.mocked(importAgentConfigPreset).mockResolvedValue(imported);
    render(<AgentPresetManagementPage onBack={vi.fn()} />);
    const library = await screen.findByRole("region", { name: "已有 Agent 配置" });
    expect(within(library).getByRole("button", { name: "导入 SDK workflow.json" })).toBeInTheDocument();
    fireEvent.change(within(library).getByLabelText("导入 SDK Workflow 文件"), { target: { files: [new File(["{\"sdk\":true}"], "workflow.json")] } });
    const dialog = await screen.findByRole("dialog", { name: "查看 Workflow：SDK preview" });
    expect(importAgentConfigPreset).toHaveBeenCalledWith("workflow.json", "{\"sdk\":true}");
    expect(within(dialog).getByText("SDK Workflow · 原始配置只读预览")).toBeInTheDocument();
    fireEvent.click(dialog.querySelector('[data-node-id="idea"]')!);
    const harnessSelect = within(dialog).getByLabelText("idea Harness");
    expect(within(harnessSelect).getByRole("option", { name: "Codex" })).toBeInTheDocument();
    expect(within(dialog).queryByText(/该历史 Harness 当前未注册/)).not.toBeInTheDocument();
    expect(within(dialog).getByText("{\"sdk\":true}")).toBeInTheDocument();
    expect(createProject).not.toHaveBeenCalled();
    expect(createAgentConfigPreset).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "关闭 Workflow 预览" }));
    fireEvent.click(screen.getByRole("button", { name: "查看 Workflow SDK preview" }));
    expect(screen.getByRole("dialog", { name: "查看 Workflow：SDK preview" })).toBeInTheDocument();
  });

  it("keeps imported visualizations visible after reload and reports failed imports in the library", async () => {
    const imported: AgentConfigPreset = {
      ...structuredClone(defaultPreset), id: "cfg_reloaded_sdk", name: "Saved SDK", builtin: false,
      importSource: { filename: "sdk.json", text: "{}", notices: [] }
    };
    vi.mocked(getAgentConfigPresets).mockResolvedValue([defaultPreset, imported]);
    vi.mocked(importAgentConfigPreset).mockRejectedValue(new Error("orchestration.input.target：未知 Agent"));
    render(<AgentPresetManagementPage onBack={vi.fn()} />);
    await screen.findByRole("button", { name: "查看 Workflow Saved SDK" });
    expect(getAgentConfigPresets).toHaveBeenCalledWith(true);
    expect(screen.queryByRole("button", { name: "重命名配置 Saved SDK" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "下载配置 Saved SDK" }));
    expect(downloadWorkflowSource).toHaveBeenCalledWith(imported);
    fireEvent.change(screen.getByLabelText("导入 SDK Workflow 文件"), { target: { files: [new File(["{}"], "bad.json")] } });
    expect(await screen.findByText("orchestration.input.target：未知 Agent")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "查看 Workflow Saved SDK" })).toBeInTheDocument();
    expect(createProject).not.toHaveBeenCalled();
  });

  it("loads an SDK preset for quick launch, requires Web gateways and never overwrites the source", async () => {
    const imported: AgentConfigPreset = {
      ...structuredClone(defaultPreset), id: "cfg_sdk_run", name: "SDK run", builtin: false,
      agents: structuredClone(defaultAgentsWithCatalogHarness),
      importSource: { filename: "sdk.json", text: "{\"original\":true}", notices: [] }
    };
    for (const agent of Object.values(imported.agents)) delete agent.gatewayId;
    imported.agents.main.sessionPersistence = false;
    imported.agents.idea.instructions = "Keep the SDK research instructions.";
    imported.orchestration.routes.main = [{ target: "idea", kind: "strong" }];
    const original = structuredClone(imported);
    vi.mocked(getAgentConfigPresets).mockResolvedValue([defaultPreset, imported]);
    vi.mocked(createProject).mockResolvedValue({ ...project, id: "prj_sdk_run" });
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    openQuickTask();
    await screen.findByRole("option", { name: "SDK run" });
    // Exercise the saved-flow entry as well as the dropdown selection.
    fireEvent.click(screen.getByRole("button", { name: "打开 Workflow 画布编辑器" }));
    const editor = screen.getByRole("dialog", { name: "编辑快速发起 Workflow" });
    fireEvent.click(screen.getByRole("button", { name: "载入 SDK run" }));
    expect(screen.getByLabelText("快速启动 Agent 配置")).toHaveValue(imported.id);
    expect(screen.getByText(/已载入 SDK Workflow 的可编辑副本/)).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("描述研究问题、数据约束、评价指标和期望产物…"), {
      target: { value: "Use the imported SDK research workflow with configured Web gateways." }
    });
    expect(screen.getByRole("button", { name: "提交并继续" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "提交并继续" }));
    expect(screen.getByText("main：必须选择全局网关").closest('[role="status"]')).toHaveClass("launch-advisory");
    expect(createProject).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "保存 SDK run" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "修改 SDK run 名称" })).toBeDisabled();
    for (const { name } of imported.orchestration.agents) {
      fireEvent.click(editor.querySelector(`[data-node-id="${name}"]`)!);
      fireEvent.change(screen.getByLabelText(`${name}全局网关`), { target: { value: runtimeGateway.id } });
    }
    expect(screen.getByRole("button", { name: "提交并继续" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "提交并继续" }));
    await waitFor(() => expect(createProject).toHaveBeenCalledTimes(1));
    const payload = vi.mocked(createProject).mock.calls[0][0];
    expect(payload.agents.idea).toMatchObject({ harness: "codex", instructions: imported.agents.idea.instructions, gatewayId: runtimeGateway.id });
    expect(payload.agents.main.sessionPersistence).toBe(true);
    expect(payload.orchestration?.routes.main.every((edge) => edge.kind === "weak")).toBe(true);
    expect(imported).toEqual(original);
    expect(updateAgentConfigPreset).not.toHaveBeenCalled();
  });

  it("does not replace an imported Harness when the local Catalog arrives after selection", async () => {
    const imported: AgentConfigPreset = {
      ...structuredClone(defaultPreset), id: "cfg_sdk_other", name: "SDK other", builtin: false,
      agents: structuredClone(defaultAgentsWithCatalogHarness),
      importSource: { filename: "sdk.json", text: "{}", notices: [] }
    };
    imported.agents.idea.harness = "missing-sdk-harness";
    delete imported.agents.idea.gatewayId;
    const catalog = await getCatalog();
    let resolveCatalog!: (value: typeof catalog) => void;
    vi.mocked(getCatalog).mockImplementation(() => new Promise((resolve) => { resolveCatalog = resolve; }));
    vi.mocked(getAgentConfigPresets).mockResolvedValue([defaultPreset, imported]);
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    openQuickTask();
    await screen.findByRole("option", { name: "SDK other" });
    fireEvent.change(screen.getByLabelText("快速启动 Agent 配置"), { target: { value: imported.id } });
    await act(async () => { resolveCatalog(catalog); });
    expect(screen.queryByText(/idea：missing-sdk-harness 不在服务端 Harness 目录中/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "研究任务需求" }), { target: { value: "检查当前导入的 Harness 并保留原配置。" } });
    fireEvent.click(screen.getByRole("button", { name: "提交并继续" }));
    expect(screen.getByText(/idea：missing-sdk-harness 不在服务端 Harness 目录中/)).toBeInTheDocument();
    expect(screen.getByText(/idea：必须选择全局网关/)).toBeInTheDocument();
    expect(createProject).not.toHaveBeenCalled();
  });

  it("saves a titled project configuration and downloads it separately from the library", async () => {
    const customTitle = "H200 高思考论文实验配置";
    const exportedPreset: AgentConfigPreset = {
      ...defaultPreset,
      id: "cfg_00000000000000000000000000000002",
      name: customTitle,
      builtin: false,
      sourceProjectId: project.id,
      sourceProjectTitle: project.title,
      agents: {
        ...project.agents,
        main: {
          ...project.agents.main,
          mcpServers: [
            {
              name: "research-docs",
              url: "https://docs.example.test/mcp"
            }
          ]
        }
      }
    };
    vi.mocked(saveProjectAgentConfigPreset).mockResolvedValue(exportedPreset);
    const user = userEvent.setup();
    const view = render(
      <ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />
    );

    expect(screen.queryByRole("region", { name: "已有 Agent 配置" })).not.toBeInTheDocument();

    await user.click(
      await screen.findByRole("button", {
        name: `保存项目 ${project.id} 的 Agent 配置`
      })
    );
    expect(
      screen.queryByRole("button", {
        name: `保存并导出项目 ${project.id} 的 Agent 配置`
      })
    ).not.toBeInTheDocument();
    const titleInput = screen.getByLabelText("Agent 配置标题");
    expect(titleInput).toHaveValue(`${project.title} · Agent 配置`);
    await user.clear(titleInput);
    await user.type(titleInput, customTitle);
    await user.click(screen.getByRole("button", { name: "保存到配置库" }));

    await waitFor(() =>
      expect(saveProjectAgentConfigPreset).toHaveBeenCalledWith(
        project.id,
        customTitle
      )
    );
    expect(downloadAgentConfigPreset).not.toHaveBeenCalled();
    expect(
      screen.getByText(`${customTitle} 已保存到配置库`)
    ).toBeInTheDocument();
    view.unmount();
    vi.mocked(getAgentConfigPresets).mockResolvedValue([defaultPreset, exportedPreset]);
    render(<AgentPresetManagementPage onBack={vi.fn()} />);
    expect(await screen.findByText(`来源：${project.title}`)).toBeInTheDocument();
    expect(screen.getByText("1 个 MCP 绑定")).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: `下载配置 ${customTitle}` })
    );
    expect(downloadAgentConfigPreset).toHaveBeenCalledWith(exportedPreset);

    expect(
      screen.queryByRole("button", { name: "删除配置 系统默认配置" })
    ).not.toBeInTheDocument();
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    await user.click(
      screen.getByRole("button", { name: `删除配置 ${customTitle}` })
    );
    expect(confirmSpy).toHaveBeenCalledWith(
      expect.stringContaining(`确定删除配置“${customTitle}”吗？`)
    );
    await waitFor(() =>
      expect(deleteAgentConfigPreset).toHaveBeenCalledWith(exportedPreset.id)
    );
    expect(
      screen.queryByRole("button", { name: `下载配置 ${customTitle}` })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("option", { name: new RegExp(customTitle) })
    ).not.toBeInTheDocument();
    confirmSpy.mockRestore();
  });

  it("exposes the three Workflow save actions and protects the default preset", async () => {
    const reusablePreset: AgentConfigPreset = {
      ...defaultPreset,
      id: "cfg_00000000000000000000000000000004",
      name: "可复用 Workflow",
      builtin: false
    };
    const updatedPreset = { ...reusablePreset, name: "可复用 Workflow" };
    const copiedTask: SavedResearchTask = {
      schemaVersion: 2,
      kind: "scienceevolve-saved-research-task",
      id: "task_00000000000000000000000000000004",
      title: "快速保存课题",
      requirement: "保存当前 Workflow 副本供本次项目使用并保持配置库不变。",
      createdAt: "2026-08-08T00:00:00.000Z",
      updatedAt: "2026-08-08T00:00:00.000Z",
      agents: DEFAULT_AGENTS,
      orchestration: structuredClone(DEFAULT_AGENT_ORCHESTRATION)
    };
    vi.mocked(getAgentConfigPresets).mockResolvedValue([defaultPreset, reusablePreset]);
    vi.mocked(updateAgentConfigPreset).mockResolvedValue(updatedPreset);
    vi.mocked(createAgentConfigPreset).mockResolvedValue({
      ...updatedPreset,
      id: "cfg_00000000000000000000000000000005",
      name: "新 Workflow"
    });
    vi.mocked(createSavedResearchTask).mockResolvedValue(copiedTask);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    openQuickTask();

    const presetSelect = await screen.findByLabelText("快速启动 Agent 配置");
    await user.selectOptions(presetSelect, reusablePreset.id);
    await user.type(
      screen.getByPlaceholderText("描述研究问题、数据约束、评价指标和期望产物…"),
      "验证 Workflow 三种保存动作都连接到统一配置状态。"
    );

    await user.click(screen.getByRole("button", { name: /^保存$/ }));
    expect(screen.getByRole("menuitem", { name: /更新当前配置/ })).not.toBeDisabled();
    await user.click(screen.getByRole("menuitem", { name: /更新当前配置/ }));
    await waitFor(() => expect(updateAgentConfigPreset).toHaveBeenCalledWith(
      reusablePreset.id,
      expect.objectContaining({ name: reusablePreset.name })
    ));

    await user.click(screen.getByRole("button", { name: /^保存$/ }));
    await user.click(screen.getByRole("menuitem", { name: /另存为新配置/ }));
    const nameInput = await screen.findByLabelText("Workflow 配置名称");
    await user.clear(nameInput);
    await user.type(nameInput, "新 Workflow");
    await user.click(screen.getByRole("button", { name: "保存新配置" }));
    await waitFor(() => expect(createAgentConfigPreset).toHaveBeenCalledWith(
      expect.objectContaining({ name: "新 Workflow" })
    ));

    await user.click(screen.getByRole("button", { name: /^保存$/ }));
    await user.click(screen.getByRole("menuitem", { name: /仅本次项目使用/ }));
    await waitFor(() => expect(createSavedResearchTask).toHaveBeenCalled());
    await user.selectOptions(presetSelect, "default");
    await user.click(screen.getByRole("button", { name: /^保存$/ }));
    expect(screen.getByRole("menuitem", { name: /更新当前配置/ })).toBeDisabled();
  });

  it("allows forced quick submission when the server catalog marks the selected Harness unavailable", async () => {
    const unavailableAgents = structuredClone(DEFAULT_AGENTS);
    unavailableAgents.main.harness = "dsh";
    vi.mocked(getAgentConfigPresets).mockResolvedValue([{
      ...defaultPreset,
      agents: unavailableAgents
    }]);
    vi.mocked(getCatalog).mockResolvedValue({
      skills: [],
      models: ["nex-agi/Nex-N2-Pro"],
      gateways: [runtimeGateway],
      agentPrompts: {},
      harnesses: [{
        id: "dsh",
        label: "dsh",
        adapterVersion: "1",
        nativeProtocol: "chat-completions",
        purposes: ["workflow", "probe"],
        mode: "workflow",
        notes: "Embedded dsh",
        capabilities: {
          durableSession: true, officialEvents: true, toolEvents: true, usageEvents: true,
          readOnlyExplainer: false, webSearch: true, skills: true, mcp: true
        },
        available: false,
        availabilityReason: "项目内置 dsh 入口不可执行"
      }]
    });
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    openQuickTask();

    const input = screen.getByPlaceholderText("描述研究问题、数据约束、评价指标和期望产物…");
    await user.type(input, "验证快速入口可以在显示 Harness 检查结果后强制提交。 ");
    expect(screen.queryByText(/main：dsh 当前不可用/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "提交并继续" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "提交并继续" }));
    expect(screen.getByText(/main：dsh 当前不可用/).closest('[role="status"]')).toHaveClass("launch-advisory");
    expect(screen.getByRole("button", { name: "保存研究任务副本" })).not.toBeDisabled();
    expect(createProject).not.toHaveBeenCalled();
    vi.mocked(createProject).mockResolvedValue(project);
    fireEvent.click(screen.getByRole("button", { name: "强制启动" }));
    await waitFor(() => expect(createProject).toHaveBeenCalledOnce());
    expect(vi.mocked(createProject).mock.calls[0]![0].agents.main.harness).toBe("dsh");
  });

  it("allows forced submission of a saved task with a Harness missing from the current Catalog", async () => {
    const retiredAgents = structuredClone(defaultAgentsWithCatalogHarness);
    retiredAgents.main.harness = "retired-harness";
    const savedTask: SavedResearchTask = {
      schemaVersion: 2,
      kind: "scienceevolve-saved-research-task",
      id: "task_retired_harness_000000000001",
      title: "历史 Harness 任务",
      requirement: "保留历史 Harness ID，并允许在确认检查提示后提交。",
      createdAt: "2026-09-16T00:00:00.000Z",
      updatedAt: "2026-09-16T00:00:00.000Z",
      agents: retiredAgents,
      orchestration: structuredClone(DEFAULT_AGENT_ORCHESTRATION)
    };
    vi.mocked(getSavedResearchTasks).mockResolvedValue([savedTask]);

    render(<ProjectListPage view="saved-tasks" onCreate={vi.fn()} onOpen={vi.fn()} />);

    const start = await screen.findByRole("button", { name: `启动任务 ${savedTask.title}` });
    expect(start).toBeEnabled();
    fireEvent.click(start);
    expect(await screen.findByText(/main：retired-harness 不在服务端 Harness 目录中/)).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(createProject).not.toHaveBeenCalled();
    vi.mocked(createProject).mockResolvedValue(project);
    fireEvent.click(screen.getByRole("button", { name: "强制启动" }));
    await waitFor(() => expect(createProject).toHaveBeenCalledOnce());
  });

  it("warns about failed gateway tests but allows quick and saved task starts", async () => {
    const failedTest: GatewayRecord["test"] = {
      status: "failed",
      protocol: "responses",
      model: runtimeGateway.defaultModel,
      error: "上游返回 HTTP 401",
      harness: "codex",
      nativeProtocol: "responses",
      routeMode: "direct",
      probeKind: "route"
    };
    const failedGateway: GatewayRecord = {
      ...runtimeGateway,
      test: failedTest,
      tests: [failedTest]
    };
    const catalog = await getCatalog();
    vi.mocked(getCatalog).mockResolvedValue({ ...catalog, gateways: [failedGateway] });
    const savedTask: SavedResearchTask = {
      schemaVersion: 2,
      kind: "scienceevolve-saved-research-task",
      id: "task_failed_gateway_000000000000001",
      title: "待尝试的课题",
      requirement: "网关连接验证失败后仍允许尝试启动。",
      createdAt: "2026-09-16T00:00:00.000Z",
      updatedAt: "2026-09-16T00:00:00.000Z",
      agents: defaultAgentsWithCatalogHarness,
      orchestration: structuredClone(DEFAULT_AGENT_ORCHESTRATION)
    };
    vi.mocked(getSavedResearchTasks).mockResolvedValue([savedTask]);
    vi.mocked(createProject).mockResolvedValue(project);
    const user = userEvent.setup();
    const page = (view: "projects" | "saved-tasks" = "projects") => <ProjectListPage view={view} onCreate={vi.fn()} onOpen={vi.fn()} />;
    const { rerender } = render(page());
    openQuickTask();

    const quickInput = screen.getByRole("textbox", { name: "研究任务需求" });
    await user.type(quickInput, "即使网关验证失败，也允许尝试启动快速任务。");
    expect(within(quickInput.closest("form")!).queryByText(/网关尚未通过/)).not.toBeInTheDocument();
    const quickStart = screen.getByRole("button", { name: "提交并继续" });
    expect(quickStart).not.toBeDisabled();
    await user.click(quickStart);
    expect(within(quickInput.closest("form")!).getByText(/main：网关尚未通过/).closest('[role="status"]')).toHaveClass("launch-advisory");
    await user.click(within(quickInput.closest("form")!).getByRole("button", { name: "强制启动" }));
    await waitFor(() => expect(createProject).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "关闭快速发起" }));
    rerender(page("saved-tasks"));
    const savedStart = screen.getByRole("button", { name: `启动任务 ${savedTask.title}` });
    expect(savedStart).not.toBeDisabled();
    expect(within(screen.getByRole("region", { name: "已保存科研任务" })).queryByText(/网关尚未通过/)).not.toBeInTheDocument();
    await user.click(savedStart);
    const library = screen.getByRole("region", { name: "已保存科研任务" });
    expect(within(library).getByText(/main：网关尚未通过/).closest('[role="status"]')).toHaveClass("launch-advisory");
    await user.click(within(library).getByRole("button", { name: "强制启动" }));
    await waitFor(() => expect(createProject).toHaveBeenCalledTimes(2));
  });

  it("pauses active projects and starts paused projects from their list cards", async () => {
    const running: Project = {
      ...project,
      id: "prj_running",
      title: "运行中的项目",
      status: "running",
      phase: "execution:running",
      currentAgent: "execution",
      queuedAgent: undefined,
      queuePosition: undefined
    };
    const paused: Project = {
      ...project,
      id: "prj_paused",
      title: "已暂停的项目",
      status: "paused",
      phase: "paused",
      currentAgent: undefined,
      queuedAgent: "execution",
      queuePosition: undefined
    };
    vi.mocked(getProjects).mockResolvedValue([running, paused]);
    const user = userEvent.setup();

    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);

    const pauseButton = await screen.findByRole("button", {
      name: `暂停项目 ${running.id}`
    });
    const startButton = screen.getByRole("button", {
      name: `启动项目 ${paused.id}`
    });
    expect(
      screen.getByRole("group", { name: `项目 ${running.id} 运行控制` })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("group", { name: `项目 ${paused.id} 运行控制` })
    ).toBeInTheDocument();

    await user.click(pauseButton);
    await waitFor(() =>
      expect(projectAction).toHaveBeenCalledWith(running.id, "pause")
    );

    await user.click(startButton);
    await waitFor(() =>
      expect(projectAction).toHaveBeenCalledWith(paused.id, "resume")
    );
  });

  it("stops a paused serial project and enables archive before a slow list refresh finishes", async () => {
    const paused: Project = { ...project, status: "paused", phase: "paused", git: { enabled: false, status: "disabled" } };
    const stopped: Project = { ...paused, status: "cancelled", phase: "cancelled" };
    let finishRefresh!: (projects: Project[]) => void;
    vi.mocked(getProjects).mockResolvedValueOnce([paused]).mockImplementationOnce(() =>
      new Promise(resolve => { finishRefresh = resolve; }));
    vi.mocked(projectAction).mockResolvedValueOnce(stopped);
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);

    await user.click(await screen.findByRole("button", { name: `停止项目 ${paused.id}` }));
    expect(projectAction).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", { name: "停止这个科研项目？" });
    expect(dialog).toHaveTextContent("停止完成后可归档");
    // A hovered card is transformed; the fixed modal must be outside it.
    expect(dialog.closest(".project-card-shell")).toBeNull();
    expect(dialog.parentElement?.parentElement).toBe(document.body);
    expect(screen.queryByRole("button", { name: "归档项目" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "确认停止" }));

    await waitFor(() => expect(projectAction).toHaveBeenCalledWith(paused.id, "cancel"));
    expect(await screen.findByRole("button", { name: "归档项目" })).toBeEnabled();
    expect(screen.queryByRole("dialog", { name: "停止这个科研项目？" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: `停止项目 ${paused.id}` })).not.toBeInTheDocument();
    expect(readCachedProjectList()?.projects[0].status).toBe("cancelled");
    await act(async () => finishRefresh([stopped]));
  });

  it("keeps archive unavailable while the native stop is still pending", async () => {
    const running: Project = { ...project, status: "running", phase: "worker:running" };
    const stopping: Project = { ...running, status: "cancelling", phase: "cancelling" };
    vi.mocked(getProjects).mockResolvedValueOnce([running]).mockResolvedValue([stopping]);
    vi.mocked(projectAction).mockResolvedValueOnce(stopping);
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: `停止项目 ${running.id}` }));
    await user.click(screen.getByRole("button", { name: "确认停止" }));
    await waitFor(() => expect(readCachedProjectList()?.projects[0].status).toBe("cancelling"));
    expect(screen.queryByRole("button", { name: "归档项目" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: `停止项目 ${running.id}` })).not.toBeInTheDocument();
  });

  it("shows the actual stop failure without marking the project as stopped or archivable", async () => {
    const paused: Project = { ...project, status: "paused", phase: "paused" };
    vi.mocked(getProjects).mockResolvedValue([paused]);
    vi.mocked(projectAction).mockRejectedValueOnce(new Error("Native process stop could not be confirmed: pid 42"));
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: `停止项目 ${paused.id}` }));
    await user.click(screen.getByRole("button", { name: "确认停止" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Native process stop could not be confirmed: pid 42");
    expect(screen.queryByRole("button", { name: "归档项目" })).not.toBeInTheDocument();
    expect(readCachedProjectList()?.projects[0].status).toBe("paused");
  });

  it.each(["main-recovery-required", "gateway-recovery-required", "user-intervention-required"])(
    "allows Stop while a paused project waits in %s", async phase => {
      vi.mocked(getProjects).mockResolvedValue([{ ...project, status: "paused", phase }]);
      render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
      expect(await screen.findByRole("button", { name: `停止项目 ${project.id}` })).toBeEnabled();
    }
  );

  it("resumes an interrupted project from its project card", async () => {
    const interrupted: Project = {
      ...project,
      status: "interrupted",
      phase: "execution:interrupted",
      interruptedAt: "2026-07-31T07:00:00.000Z",
      queuePosition: undefined,
      queueDepth: 0,
      agentProgress: {
        ...project.agentProgress,
        execution: { state: "interrupted", runs: 1 }
      },
      overallProgress: {
        ...project.overallProgress,
        label: "执行 Agent 运行中断，等待恢复"
      }
    };
    vi.mocked(getProjects).mockResolvedValue([interrupted]);
    const user = userEvent.setup();

    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);

    await screen.findByRole("button", { name: `启动项目 ${interrupted.id}` });
    expect(screen.getByText("已保存到 execution 断点")).toBeInTheDocument();
    expect(
      screen.getByText("启动后重新运行该 Agent 并继续全流程")
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: `启动项目 ${interrupted.id}` })
    );

    await waitFor(() =>
      expect(projectAction).toHaveBeenCalledWith(
        interrupted.id,
        "resume"
      )
    );
  });

  it("marks a paused project that needs user intervention", async () => {
    const intervention: Project = {
      ...project,
      status: "paused",
      phase: "user-intervention-required",
      queuedAgent: "main",
      queuePosition: undefined,
      userIntervention: {
        id: "usr_list",
        status: "pending",
        requestedAt: "2026-07-31T08:00:00.000Z",
        message: "请完成 GitHub 登录。",
        rationale: "账号授权只能由用户完成。",
        successCriteria: ["确认登录成功。"]
      },
      overallProgress: {
        ...project.overallProgress,
        label: "系统调度等待用户介入"
      }
    };
    vi.mocked(getProjects).mockResolvedValue([intervention]);
    const onOpen = vi.fn();
    const user = userEvent.setup();

    render(<ProjectListPage onCreate={vi.fn()} onOpen={onOpen} />);

    expect(await screen.findByText("需要用户介入")).toBeInTheDocument();
    expect(screen.getByText("请完成 GitHub 登录。")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: `启动项目 ${intervention.id}` })
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "查看并回复" }));
    expect(onOpen).toHaveBeenCalledWith(intervention.id);
  });

  it("marks exhausted Gateway recovery as actionable and retries from the project card", async () => {
    const gatewayRecovery: Project = {
      ...project,
      status: "paused",
      phase: "gateway-recovery-required",
      queuedAgent: "main",
      queuePosition: undefined,
      overallProgress: {
        ...project.overallProgress,
        label: "网关工具参数异常，等待重新尝试"
      }
    };
    vi.mocked(getProjects).mockResolvedValue([gatewayRecovery]);
    const user = userEvent.setup();

    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);

    expect(await screen.findByText("网关工具参数连续异常")).toBeInTheDocument();
    expect(screen.getByText("网关异常，等待重试")).toBeInTheDocument();
    expect(screen.getByText(/重试会保留项目上下文与现有成果/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: `启动项目 ${gatewayRecovery.id}` })
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "待处理" }));
    expect(screen.getAllByText(gatewayRecovery.title).length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: "重新尝试" }));
    await waitFor(() =>
      expect(projectAction).toHaveBeenCalledWith(gatewayRecovery.id, "resume")
    );
  });

  it("archives only cancelled projects and can restore them from the archive view", async () => {
    const cancelled: Project = {
      ...project,
      id: "prj_cancelled",
      title: "已取消的研究项目",
      status: "cancelled",
      phase: "cancelled",
      queuedAgent: undefined,
      queuePosition: undefined,
      queueDepth: 0,
      agentProgress: {
        ...project.agentProgress,
        execution: { state: "cancelled", runs: 1 }
      }
    };
    const archived: Project = {
      ...cancelled,
      archivedAt: "2026-07-31T14:00:00.000Z"
    };
    vi.mocked(getProjects)
      .mockReset()
      .mockResolvedValueOnce([cancelled])
      .mockResolvedValueOnce([archived])
      .mockResolvedValue([cancelled]);
    const user = userEvent.setup();

    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);

    expect(await screen.findByText("项目已停止，可安全归档")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "归档项目" }));

    await waitFor(() =>
      expect(projectAction).toHaveBeenCalledWith(cancelled.id, "archive")
    );
    expect(
      await screen.findByText(/已归档，轨迹与产物均已保留/)
    ).toBeInTheDocument();
    expect(getProjects).toHaveBeenCalledWith(true, expect.objectContaining({ onProjects: expect.any(Function) }));

    await user.click(screen.getByRole("button", { name: "已归档（1）" }));
    expect(await screen.findByText("项目已归档")).toBeInTheDocument();
    expect(screen.getByText("已归档项目不会进入 Agent 队列，数据仍完整保留"))
      .toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "取消归档" }));
    await waitFor(() =>
      expect(projectAction).toHaveBeenCalledWith(cancelled.id, "unarchive")
    );
    expect(await screen.findByText(/已取消归档/)).toBeInTheDocument();
  });

  it.each([true, false])("shows archive and restore for a paused scoped project with Git enabled %s", async enabled => {
    const paused: Project = { ...project, status: "paused", phase: "collaboration:user-cancelled",
      currentAgent: undefined, queuedAgent: undefined,
      orchestration: { ...project.orchestration, schemaVersion: 3,
        scopedWorkflow: { schemaVersion: 1, rootAgentIds: project.orchestration.agents.map(agent => agent.name), groups: [] } },
      git: enabled ? { enabled: true, status: "ready" } : { enabled: false, status: "disabled" } };
    const archived: Project = { ...paused, archivedAt: "2026-10-04T12:00:00.000Z" };
    vi.mocked(getProjects).mockResolvedValueOnce([paused]).mockResolvedValue([archived]);
    const user = userEvent.setup();
    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    expect(await screen.findByText("项目已停止，可安全归档")).toBeVisible();
    expect(screen.getByText("已停止")).toBeVisible();
    expect(screen.queryByRole("button", { name: `停止项目 ${paused.id}` })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: `启动项目 ${paused.id}` })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "归档项目" }));
    await waitFor(() => expect(projectAction).toHaveBeenCalledWith(paused.id, "archive"));
    await user.click(screen.getByRole("button", { name: "已归档（1）" }));
    expect(await screen.findByText("项目已归档")).toBeVisible();
    expect(screen.getByRole("button", { name: "取消归档" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "启动项目" })).not.toBeInTheDocument();
  });

  it("selects only eligible filtered projects and reports partial batch archive results", async () => {
    const cancelled: Project = {
      ...project,
      id: "prj_batch_cancelled",
      title: "可归档项目",
      status: "cancelled",
      phase: "cancelled",
      currentAgent: undefined,
      queuedAgent: undefined
    };
    const running: Project = {
      ...project,
      id: "prj_batch_running",
      title: "不可归档项目",
      status: "running",
      phase: "execution:running",
      currentAgent: "execution",
      queuedAgent: undefined
    };
    vi.mocked(getProjects).mockResolvedValue([cancelled, running]);
    vi.mocked(archiveProjects).mockResolvedValue({
      successCount: 0,
      failureCount: 1,
      results: [{
        projectId: cancelled.id,
        ok: false,
        error: "项目状态刚刚发生变化"
      }]
    });
    const user = userEvent.setup();

    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    await screen.findByText(cancelled.title);
    await user.click(screen.getByRole("button", { name: "批量管理" }));

    expect(screen.getByRole("checkbox", { name: `选择项目 ${running.title}` }))
      .toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: `选择项目 ${cancelled.title}` }));
    await user.click(screen.getByRole("button", { name: "归档所选" }));
    expect(screen.getByRole("dialog", { name: "批量归档项目" })).toHaveTextContent(
      "逐项处理 1 个项目"
    );
    await user.click(screen.getByRole("button", { name: "确认归档" }));

    await waitFor(() => expect(archiveProjects).toHaveBeenCalledWith([cancelled.id]));
    expect(await screen.findByText("归档完成：成功 0 个，失败 1 个。")).toBeVisible();
    expect(screen.getByText("项目状态刚刚发生变化")).toBeVisible();
  });

  it("limits batch select-all to the project cards currently rendered by pagination", async () => {
    const cancelledProjects = Array.from({ length: 13 }, (_, index): Project => ({
      ...project,
      id: `prj_visible_${String(index).padStart(2, "0")}`,
      title: `分页归档项目 ${index + 1}`,
      status: "cancelled",
      phase: "cancelled",
      currentAgent: undefined,
      queuedAgent: undefined,
      createdAt: new Date(Date.UTC(2026, 8, 19, 0, 0, index)).toISOString()
    }));
    vi.mocked(getProjects).mockResolvedValue(cancelledProjects);
    const user = userEvent.setup();

    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    await screen.findByText("分页归档项目 13");
    await user.click(screen.getByRole("button", { name: "批量管理" }));
    const batchBar = screen.getByRole("region", { name: "批量管理项目" });
    await user.click(within(batchBar).getByRole("checkbox", {
      name: "全选当前页面中的可归档项目"
    }));

    expect(batchBar).toHaveTextContent("已选择 12 个");
    expect(screen.getAllByRole("checkbox", { name: /选择项目 分页归档项目/ }))
      .toHaveLength(12);
  });

  it("requires the fixed confirmation before batch deleting archived projects", async () => {
    const archived: Project = {
      ...project,
      id: "prj_batch_archived",
      title: "待永久删除项目",
      status: "cancelled",
      phase: "cancelled",
      currentAgent: undefined,
      queuedAgent: undefined,
      archivedAt: "2026-09-19T00:00:00.000Z"
    };
    vi.mocked(getProjects).mockResolvedValue([archived]);
    vi.mocked(deleteArchivedProjects).mockResolvedValue({
      successCount: 1,
      failureCount: 0,
      results: [{ projectId: archived.id, ok: true }]
    });
    const user = userEvent.setup();

    render(<ProjectListPage onCreate={vi.fn()} onOpen={vi.fn()} />);
    await user.click(await screen.findByRole("button", { name: "已归档（1）" }));
    await screen.findByText(archived.title);
    await user.click(screen.getByRole("button", { name: "批量管理" }));
    await user.click(screen.getByRole("checkbox", { name: `选择项目 ${archived.title}` }));
    await user.click(screen.getByRole("button", { name: "永久删除所选" }));

    const confirmButton = screen.getByRole("button", { name: "永久删除" });
    expect(confirmButton).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: "批量删除确认词" }), "永久删除");
    expect(confirmButton).toBeEnabled();
    await user.click(confirmButton);

    await waitFor(() => expect(deleteArchivedProjects).toHaveBeenCalledWith(
      [archived.id],
      "永久删除"
    ));
    expect(await screen.findByText("永久删除完成：成功 1 个，失败 0 个。")).toBeVisible();
    expect(screen.queryByText(archived.title)).not.toBeInTheDocument();
  });
});
