import { useRef, useState, type ReactNode } from "react";
import {
  Activity, ArrowLeft, Bot, CircleStop, Cpu, FolderOpen, Gauge, GitBranch,
  Layers3, Menu, MessageSquareText, Pause, Play, RefreshCw
} from "lucide-react";
import { agentMeta, formatRelativeTime } from "../lib";
import { canStopProject } from "../project-status";
import type { resolvePerformanceMetrics } from "../project-performance";
import type { Project } from "../types";
import { AgentIcon, Brand, Button, OverallProgressBar, PageLoader, StatusBadge } from "./Common";
import { PerformanceMetrics } from "./PerformanceMetrics";
import { ScionTabs } from "./ScionTabs";
import { LoadingWorkflow } from "./workflow-canvas/WorkflowSidebarCard";
import { workflowOuterNodes } from "./workflow-canvas/core/workflow-nodes";

export type CenterTab = "trace" | "artifacts" | "results";
type Interaction = "request" | "explainer";

interface WorkspaceActions {
  pending?: "pause" | "resume" | "cancel";
  onWorkflow: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  interaction?: Interaction;
  onInteraction: (view: Interaction, trigger: HTMLButtonElement) => void;
  canExplain: boolean;
  pendingInputs: number;
}

export function WorkspaceHeader({ projectId, project, onBack, phase, metrics, actions }: {
  projectId: string;
  project?: Project;
  onBack: () => void;
  phase?: string;
  metrics?: ReturnType<typeof resolvePerformanceMetrics>;
  actions?: WorkspaceActions;
}) {
  const [mobileMenu, setMobileMenu] = useState(false);
  const status = project?.status;
  const mainRecovery = status === "paused" && project?.phase === "main-recovery-required";
  const waitingForUser = project?.phase === "user-intervention-required" && project.userIntervention?.status === "pending";
  return <div className="workspace-sticky-top">
    <header className="workspace-header">
      <div className="workspace-brand-zone">
        <button className="back-icon-button" onClick={onBack} title="返回项目列表"><ArrowLeft size={18} /></button>
        <Brand compact /><i />
        <div className="workspace-title">
          <h1>{project?.title ?? "科研工作台"}</h1>
          <span>
            {project && <StatusBadge status={project.status} phase={project.phase} runtime={project.runtime} />}
            {actions && project
              ? <small title="项目资料和运行统计的最近更新时间">记录更新于 {formatRelativeTime(project.updatedAt)}</small>
              : <small role="status">正在加载项目详情…</small>}
            <code>{projectId}</code>
          </span>
        </div>
      </div>
      <div id="workspace-action-controls" className={`workspace-controls ${mobileMenu ? "mobile-open" : ""}`}>
        {status !== "draft" && <Button variant="secondary" icon={<GitBranch size={16} />} disabled={!actions}
          onClick={actions?.onWorkflow}>查看与调整 Workflow</Button>}
        {mainRecovery && <Button variant="primary" icon={<RefreshCw size={16} />} loading={actions?.pending === "resume"}
          disabled={!actions} onClick={actions?.onResume}>恢复 Main</Button>}
        {status && ["running", "queued", "retrying"].includes(status) && <Button variant="secondary" icon={<Pause size={16} />}
          loading={actions?.pending === "pause"} disabled={!actions} onClick={actions?.onPause}>暂停</Button>}
        {!waitingForUser && !mainRecovery && status && ["paused", "pausing", "interrupted"].includes(status) && (
          <Button variant="primary" icon={<Play size={16} />} loading={actions?.pending === "resume"} disabled={!actions}
            onClick={actions?.onResume}>{status === "interrupted" ? "从断点恢复" : status === "pausing" ? "撤销暂停" : "继续"}</Button>
        )}
        {project && canStopProject(project) && <Button variant="ghost" icon={<CircleStop size={16} />} className="stop-control"
          disabled={!actions} onClick={actions?.onStop}>停止</Button>}
      </div>
      <button className="mobile-menu-button" onClick={() => setMobileMenu(open => !open)} aria-label="项目控制" title="项目控制"
        aria-expanded={mobileMenu} aria-controls="workspace-action-controls"><Menu size={20} /></button>
    </header>
    <div className="workspace-progress-strip" aria-label="项目进度">
      <div className="workspace-progress-primary">
        {project ? <OverallProgressBar progress={project.overallProgress} label={<>
          <small className="workspace-progress-phase-label">{actions ? "当前阶段" : "上次记录"}</small>{" "}{phase ?? project.overallProgress.label}
        </>} /> : <div className="overall-progress">
          <div className="overall-progress-copy"><strong>当前阶段</strong><span>流程进度 —</span></div>
          <div className="overall-progress-track" role="progressbar" aria-label="正在读取项目进度" />
        </div>}
      </div>
      <div className="workspace-performance-summary" role="region" aria-label="当前输出性能">
        <PerformanceMetrics performance={metrics?.current} averageFallback={metrics?.average} latestToken={metrics?.latestToken}
          hideInactiveSpeed={Boolean(actions)} showApproximation={false} compact />
      </div>
      <div className="workspace-phase-meta">
        <span><small>任务步数</small><strong>{actions && project ? `Turn ${project.turn}` : "—"}</strong></span>
        {project?.queuedAgent && !waitingForUser && <span>
          <small>{status === "interrupted" ? "恢复断点" : "队列"}</small>
          <strong title={project.queuedAgent}>
            {status === "interrupted" ? project.queuedAgent : project.queuePosition ? `#${project.queuePosition}` : "等待中"}
            {status !== "interrupted" && project.queueDepth ? ` / ${project.queueDepth}` : ""}
          </strong>
        </span>}
      </div>
      <div className="project-interaction-actions" role="group" aria-label="项目操作">
        <button type="button" disabled={!actions} aria-expanded={actions?.interaction === "request"} aria-controls="workspace-user-request"
          onClick={event => actions?.onInteraction("request", event.currentTarget)}>
          <MessageSquareText size={16} aria-hidden="true" />与 Main 对话
          {actions && actions.pendingInputs > 0 && <span>{actions.pendingInputs} 待投递</span>}
        </button>
        {(!actions || actions.canExplain) && <button type="button" disabled={!actions} aria-expanded={actions?.interaction === "explainer"}
          aria-controls="workspace-project-explainer" onClick={event => actions?.onInteraction("explainer", event.currentTarget)}>
          <Bot size={16} aria-hidden="true" />项目解说
        </button>}
      </div>
    </div>
  </div>;
}

export function RosterPanel({ nodeCount, onEditModels, onEditGroups, children }: {
  nodeCount?: number; onEditModels?: () => void; onEditGroups?: () => void; children: ReactNode;
}) {
  return <aside className="workspace-panel agent-roster" aria-label="智能体协作">
    <div className="panel-heading">
      <div><span className="panel-kicker">Orchestration</span><h2>智能体协作</h2></div>
      <div className="agent-roster-heading-actions">
        {nodeCount !== undefined && <span className="agent-online-count"><span />{nodeCount} 个外层节点</span>}
        <button type="button" className="agent-model-edit-trigger" disabled={!onEditModels} onClick={onEditModels}
          aria-label="编辑 Agent 模型、Prompt、Skills 与 MCP"><Cpu size={13} />编辑配置</button>
        {onEditGroups && <button type="button" className="agent-model-edit-trigger" onClick={onEditGroups}
          aria-label="编辑协作组配置"><Layers3 size={13} />编辑协作组</button>}
      </div>
    </div>
    <div className="agent-roster-list">{children}</div>
  </aside>;
}

function LoadingRoster({ project }: { project?: Project }) {
  const nodes = project && workflowOuterNodes(project.orchestration);
  return <RosterPanel nodeCount={nodes?.length}>
    {nodes ? nodes.map(node => <div className={`roster-agent roster-standalone${node.id === project?.currentAgent ? " current" : ""}`} key={node.id}>
      <div className="roster-standalone-summary">
        <span className={`roster-agent-icon agent-${agentMeta(node.id, node.definition?.template).color}`}>
          <AgentIcon role={node.definition?.template ?? node.id} size={16} />
        </span>
        <span className="roster-agent-copy">
          <span className="roster-agent-heading">
            <strong>{node.displayName}</strong><span className="workspace-loading-state" aria-hidden="true" />
          </span>
          <span className="workspace-loading-line" aria-hidden="true" />
          <small>{node.kind === "agent" ? `角色 · ${node.definition?.template ?? "general"}`
            : node.kind === "collaboration" ? "协作组" : "Gate"}</small>
        </span>
      </div>
    </div>) : <PageLoader label="正在读取智能体…" />}
  </RosterPanel>;
}

export function WorkspacePanels({ project, tab = "trace", onTabChange, traceCount, artifactCount, resultCount,
  roster, calls, context, assistance, children }: {
  project?: Project; tab?: CenterTab; onTabChange?: (tab: CenterTab) => void;
  traceCount?: number; artifactCount?: number; resultCount?: number;
  roster?: ReactNode; calls?: ReactNode; context?: ReactNode; assistance?: ReactNode; children?: ReactNode;
}) {
  const center = useRef<HTMLElement>(null);
  const [inspector, setInspector] = useState<"calls" | "context">("calls");
  const tabs = [
    { value: "trace", title: "实时轨迹", short: "轨迹", Icon: Activity, count: traceCount || undefined },
    { value: "artifacts", title: "研究产物", short: "产物", Icon: FolderOpen, count: artifactCount || undefined },
    { value: "results", title: "最终结果", short: "结果", Icon: Gauge, count: resultCount }
  ] as const;
  return <>
    <div className="workspace-layout">
      {roster ?? <LoadingRoster project={project} />}
      <section ref={center} className={`workspace-panel workspace-center ${tab === "trace" ? "workspace-center-trace" : ""}`}
        aria-label={tabs.find(item => item.value === tab)?.title}>
        <div className="center-tabs"><div role="tablist" aria-label="项目内容">
          {tabs.map(({ value, title, Icon, count }) => <button type="button" key={value} role="tab" aria-selected={tab === value}
            className={tab === value ? "active" : ""} disabled={!onTabChange} onClick={() => onTabChange?.(value)}>
            <Icon size={16} />{title}{count !== undefined && <span>{count}</span>}
          </button>)}
        </div></div>
        {children ?? <PageLoader label={tab === "trace" ? "正在读取最近轨迹…" : "正在加载项目详情…"} />}
      </section>
      <section className="workspace-inspector" aria-label="项目监控">
        <ScionTabs label="项目监控视图" value={inspector} onChange={setInspector} disabled={!onTabChange} tabs={[
          { value: "calls", label: <><GitBranch size={15} aria-hidden="true" />调用轨迹</>,
            content: calls ?? <div className="workspace-panel agent-call-graph-panel"><div className="agent-call-graph-scroll">
              <LoadingWorkflow cycle={project?.cycle} /><h2 className="agent-call-ledger-title">调用记录</h2>
            </div></div> },
          { value: "context", label: <><Gauge size={15} aria-hidden="true" />运行详情</>,
            content: context ?? <PageLoader label="正在读取运行详情…" /> }
        ]} />
        {assistance}
      </section>
    </div>
    <nav className="mobile-workspace-nav" aria-label="项目内容导航">
      {tabs.map(({ value, short, Icon }) => <button type="button" key={value} aria-current={tab === value ? "true" : undefined}
        disabled={!onTabChange} onClick={() => {
          onTabChange?.(value);
          center.current?.scrollIntoView({ block: "start", inline: "nearest" });
        }}><Icon size={18} />{short}</button>)}
    </nav>
  </>;
}
