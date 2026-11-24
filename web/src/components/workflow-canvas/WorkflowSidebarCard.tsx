import type { ReactNode } from "react";
import { GitBranch, History, Maximize } from "lucide-react";
import { Button, PageLoader } from "../Common";

export function WorkflowSidebarCard({ cycle, status, searchTreeEnabled, onOpen, onHistory, onSearchTree, children }: {
  cycle?: number;
  status?: string;
  searchTreeEnabled?: boolean;
  onOpen?: () => void;
  onHistory?: () => void;
  onSearchTree?: () => void;
  children: ReactNode;
}) {
  return <div className="workflow-sidebar-card">
    <div className="workflow-sidebar-heading">
      <h3><GitBranch size={15} aria-hidden="true" />运行流程</h3>{cycle !== undefined && <span>第 {cycle} 轮</span>}
    </div>
    {children}
    <div className="workflow-sidebar-actions" role="group" aria-label="运行流程操作">
      <Button variant="ghost" data-size="small" icon={<Maximize size={14} aria-hidden="true" />}
        disabled={!onOpen} onClick={onOpen}>打开画布</Button>
      <Button variant="ghost" data-size="small" icon={<History size={14} aria-hidden="true" />}
        disabled={!onHistory} onClick={onHistory}>历史回顾</Button>
      <Button type="button" variant="ghost" data-size="small" icon={<GitBranch size={14} aria-hidden="true" />}
        aria-label="查看项目搜索树" disabled={!searchTreeEnabled}
        title={searchTreeEnabled === undefined ? undefined : searchTreeEnabled ? "查看项目当前搜索树与探索记录" : "本项目创建时未启用搜索树，无法查看或在创建后补开"}
        onClick={onSearchTree}>{searchTreeEnabled === false ? "搜索树 · 未启用" : "搜索树"}</Button>
    </div>
    {status && <div className="workflow-runtime-map-actions"><span>{status}</span></div>}
  </div>;
}

export function LoadingWorkflow({ cycle }: { cycle?: number }) {
  return <div className="workflow-canvas-runtime" aria-busy="true">
    <WorkflowSidebarCard cycle={cycle}>
      <div className="runtime-canvas-surface-preview workspace-canvas-loading"><PageLoader label="正在读取运行流程…" /></div>
    </WorkflowSidebarCard>
    <section className="project-git-readonly">
      <header><span><GitBranch size={15} /> GIT / PR</span><em>只读</em></header>
      <p>正在读取 Git 状态…</p>
    </section>
  </div>;
}
