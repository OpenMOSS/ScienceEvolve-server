import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getArtifact, getArtifactDirectory } from "../api";
import type { Artifact, ArtifactDirectoryPage } from "../types";
import { ProjectFilePage } from "./ProjectFilePage";

vi.mock("../api", async importOriginal => ({
  ...await importOriginal<typeof import("../api")>(),
  getArtifact: vi.fn(), getArtifactDirectory: vi.fn()
}));

const path = "src/signatures/recovery_evaluator_v1/tests.txt";
const file: Artifact = { id: "workspace:shared:tests", workspaceId: "shared", workspaceLabel: "共享工作区", path, name: "tests.txt", kind: "text" };
const page: ArtifactDirectoryPage = { agent: "shared", directory: "src/signatures/recovery_evaluator_v1", limit: 200,
  offset: 0, total: 1, hasMore: false, entries: [{ ...file, type: "file" }] };

describe("project file links", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("finds the exact path across directory pages and reads its declared source", async () => {
    vi.mocked(getArtifactDirectory).mockResolvedValueOnce({ ...page, entries: [], hasMore: true, total: 201 })
      .mockResolvedValueOnce({ ...page, offset: 200, total: 201 });
    vi.mocked(getArtifact).mockResolvedValue({ ...file, content: "Tests passed." });
    render(<ProjectFilePage projectId="p" path={path} fragment="" />);
    expect(await screen.findByText("Tests passed.")).toBeVisible();
    expect(getArtifactDirectory).toHaveBeenLastCalledWith("p", { scope: "project", directory: page.directory, offset: 200, limit: 200 });
    expect(getArtifact).toHaveBeenCalledWith("p", expect.objectContaining({ path, workspaceId: "shared" }));
  });

  it("lets the reader choose same-path versions and retains the selected publication binding", async () => {
    const published: Artifact = { id: "publication", agent: "reviewer", path, name: "tests.txt", kind: "text", commitSha: "c".repeat(40), workspaceLabel: "已发布版本" };
    vi.mocked(getArtifactDirectory).mockResolvedValue({ ...page, entries: [{ ...file, type: "file", variants: [file, published] }] });
    vi.mocked(getArtifact).mockResolvedValue({ ...published, content: "Published results." });
    render(<ProjectFilePage projectId="p" path={path} fragment="" />);
    const source = await screen.findByRole("combobox", { name: "选择文件来源" });
    expect(getArtifact).not.toHaveBeenCalled();
    fireEvent.change(source, { target: { value: "1" } });
    expect(await screen.findByText("Published results.")).toBeVisible();
    expect(getArtifact).toHaveBeenCalledWith("p", published);
  });

  it("reports a missing file without requesting a different path", async () => {
    vi.mocked(getArtifactDirectory).mockResolvedValue({ ...page, entries: [] });
    render(<ProjectFilePage projectId="p" path={path} fragment="" />);
    expect(await screen.findByRole("alert")).toHaveTextContent(path);
    expect(getArtifact).not.toHaveBeenCalled();
  });
});
