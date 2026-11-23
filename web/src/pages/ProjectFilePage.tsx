import { useEffect, useState } from "react";
import { getArtifact, getArtifactDirectory, getArtifactDownloadUrl } from "../api";
import { ErrorPanel, PageLoader } from "../components/Common";
import type { Artifact, ArtifactContent } from "../types";
import { ArtifactViewer, artifactNeedsContent, isPreviewableArtifact } from "./WorkspacePage";

function FileContent({ projectId, file, fragment }: { projectId: string; file: Artifact; fragment: string }) {
  const [content, setContent] = useState<ArtifactContent>();
  const [error, setError] = useState("");
  const previewable = isPreviewableArtifact(file);
  const readText = previewable && artifactNeedsContent(file);
  useEffect(() => {
    if (!readText) return;
    let active = true;
    getArtifact(projectId, file).then(
      result => { if (active) setContent(result); },
      reason => { if (active) setError(reason instanceof Error ? reason.message : "文件读取失败"); }
    );
    return () => { active = false; };
  }, [projectId, file, readText]);

  if (!previewable) return <div className="artifact-download-placeholder">
    <p>{file.path}</p><a href={getArtifactDownloadUrl(projectId, file)} download={file.name}>下载原文件</a>
  </div>;
  return <ArtifactViewer projectId={projectId} artifact={content ?? file} fragment={fragment}
    loading={readText && !content && !error} error={error} />;
}

export function ProjectFilePage({ projectId, path, fragment }: { projectId: string; path: string; fragment: string }) {
  const [sources, setSources] = useState<Artifact[]>([]);
  const [selected, setSelected] = useState<Artifact>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    async function loadSources() {
      const directory = path.slice(0, Math.max(0, path.lastIndexOf("/")));
      let offset = 0;
      while (active) {
        const page = await getArtifactDirectory(projectId, { scope: "project", directory, offset, limit: 200 });
        if (!active) return;
        const file = page.entries.find(entry => entry.type === "file" && entry.path === path);
        if (file) {
          const variants = file.variants?.length ? file.variants : [file];
          setSources(variants);
          if (variants.length === 1) setSelected(variants[0]);
          return;
        }
        if (!page.hasMore) throw new Error(`项目中没有找到文件 ${path}`);
        offset = page.offset + page.limit;
      }
    }
    loadSources().catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "文件目录读取失败"); });
    return () => { active = false; };
  }, [projectId, path]);

  return <main className="project-file-page">
    <header>
      <a href={`#/projects/${encodeURIComponent(projectId)}`}>返回项目</a>
      {sources.length > 1 ? <label>文件来源{" "}
        <select aria-label="选择文件来源" value={selected ? sources.indexOf(selected) : ""}
          onChange={event => setSelected(sources[Number(event.target.value)])}>
          <option value="" disabled>请选择 {path} 的版本</option>
          {sources.map((source, index) => <option key={source.id} value={index}>
            {source.workspaceLabel ?? source.agent}{source.commitSha && ` · ${source.agent} · ${source.commitSha.slice(0, 8)}`}
          </option>)}
        </select>
      </label> : selected && <span>{selected.workspaceLabel ?? selected.agent}</span>}
    </header>
    {error ? <ErrorPanel title="无法打开项目文件" message={error} />
      : selected ? <FileContent key={sources.indexOf(selected)} projectId={projectId} file={selected} fragment={fragment} />
      : !sources.length && <PageLoader label="正在读取文件目录…" />}
  </main>;
}
