import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";

export function projectFileHref(projectId: string, path: string) {
  return `#/projects/${encodeURIComponent(projectId)}/files/${path.split("/").map(encodeURIComponent).join("/")}`;
}

function agentLink(projectId: string | undefined, href: string | undefined) {
  if (!href || !projectId || /^[#/?]|^[a-z][a-z\d+.-]*:/i.test(href)) return href;
  const hashIndex = href.indexOf("#");
  const fragment = hashIndex < 0 ? "" : href.slice(hashIndex);
  let path: string;
  try {
    path = decodeURIComponent(href.split(/[?#]/, 1)[0]);
  } catch {
    return undefined;
  }
  if (path.startsWith("/")) return undefined;
  const segments: string[] = [];
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!segments.length) return undefined;
      segments.pop();
    } else {
      if (part.startsWith(".") || part.includes("\\")) return undefined;
      segments.push(part);
    }
  }
  if (!segments.length) return undefined;
  return projectFileHref(projectId, segments.join("/")) + fragment;
}

export function AgentMarkdown({ projectId, children }: { projectId?: string; children: string }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeSanitize, rehypeKatex]}
    components={{ a: ({ href, title, children }) => <a href={agentLink(projectId, href)} title={title}
      target={href?.startsWith("#") ? undefined : "_blank"} rel="noreferrer">{children}</a> }}>
    {children}
  </ReactMarkdown>;
}
