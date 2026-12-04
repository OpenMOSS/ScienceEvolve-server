import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { getHarnessPrompt } from "../../api";
import { runtimeProjectFixture } from "../../test/runtime-project";
import { RuntimeAgentNodeDetail } from "./RuntimeAgentNodeDetail";

vi.mock("../../api", () => ({
  getCatalog: vi.fn(async () => ({ mainSystemPrompt: "FIXED_MAIN_SYSTEM", defaultHarnessId: "codex", harnesses: [] })),
  getHarnessPrompt: vi.fn(async config => ({ harness: config.harness, model: config.model, resolvedModel: config.model,
    installedVersion: "0.153.4", status: "available", text: "NATIVE_RUNTIME_PROMPT", source: "installed bundled models", collectedAt: "2026-10-28" }))
}));

it("shows only role instructions in runtime node details", async () => {
  const project = runtimeProjectFixture();
  delete project.agents.main.harness;
  project.agents.main.instructions = "USER_RUNTIME_PROMPT";
  render(<RuntimeAgentNodeDetail node={{ id: "main", name: "main", kind: "agent", x: 0, y: 0 }} project={project}
    title="Main" state="running" executionCount={1} />);
  expect(screen.getByRole("tab", { name: "运行" })).toHaveAttribute("aria-selected", "true");
  expect(screen.queryByRole("textbox", { name: "用户 Prompt" })).toBeNull();
  fireEvent.click(screen.getByRole("tab", { name: "提示词" }));
  expect(screen.queryByLabelText("System Prompt")).toBeNull();
  expect(screen.queryByLabelText("Harness Prompt")).toBeNull();
  expect(getHarnessPrompt).not.toHaveBeenCalled();
  for (const label of ["用户 Prompt"]) {
    expect(screen.getByLabelText(label)).toBeVisible();
    expect(screen.getByLabelText(label)).toHaveAttribute("readonly");
  }
});
