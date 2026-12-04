import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { getHarnessPrompt, getRecommendationExplainerConfig } from "../api";
import { runtimeProjectFixture } from "../test/runtime-project";
import type { HarnessCatalogEntry } from "../types";
import { AgentModelEditor } from "./WorkspacePage";

vi.mock("../api", async original => ({ ...await original<typeof import("../api")>(),
  getHarnessPrompt: vi.fn(), getCatalog: vi.fn(), getRecommendationExplainerConfig: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getRecommendationExplainerConfig).mockResolvedValue({ fingerprint: "fixture", config: {
    harness: "codex", model: "native-a", available: false
  } } as Awaited<ReturnType<typeof getRecommendationExplainerConfig>>);
  vi.mocked(getHarnessPrompt).mockImplementation(async config => ({
    harness: config.harness ?? "codex", model: config.model, resolvedModel: config.model,
    installedVersion: "0.153.4", status: "available", sourceType: "bundled-default",
    source: "installed bundled models", scope: "base-default", collectedAt: "2026-10-28T07:00:00Z",
    configurationDigest: "fixture", text: `NATIVE_${config.model}`
  }));
});

it("edits project Agent instructions without fetching fixed prompts", async () => {
  const project = runtimeProjectFixture();
  for (const [role, config] of Object.entries(project.agents)) {
    Object.assign(config, { harness: "codex", model: "native-a", instructions: `USER_${role}` });
  }
  const apply = vi.fn(async () => true);
  const props = { project, gateways: [], models: ["native-a", "native-b"], skills: [], mcpDirectory: [],
    defaultPrompts: {}, mainSystemPrompt: "FIXED_MAIN_SYSTEM", saving: false, error: "", notice: "",
    harnesses: [{ id: "codex", label: "Codex", adapterVersion: "fixture", available: true, default: true,
      purposes: ["workflow", "explainer", "probe"], mode: "workflow", nativeProtocol: "responses",
      capabilities: { skills: true, mcp: true, webSearch: true } } as HarnessCatalogEntry],
    onClose: vi.fn(), onAddSkill: vi.fn(), onApply: apply };
  const view = render(<AgentModelEditor {...props} />);
  expect(screen.queryByLabelText("System Prompt")).toBeNull();

  fireEvent.change(screen.getByLabelText("idea模型"), { target: { value: "native-b" } });
  expect(screen.queryByLabelText("Harness Prompt")).toBeNull();
  expect(project.agents.idea.model).toBe("native-a");
  expect(apply).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("idea自定义 Prompt"), { target: { value: "EDITED_USER_INSTRUCTIONS" } });
  const row = screen.getByLabelText("idea模型").closest(".agent-model-edit-row") as HTMLElement;
  fireEvent.click(within(row).getByRole("button", { name: "应用到该 Agent" }));
  expect(apply).toHaveBeenCalledWith({ idea: expect.objectContaining({ model: "native-b", instructions: "EDITED_USER_INSTRUCTIONS" }) });
  expect(JSON.stringify(apply.mock.calls)).not.toContain("FIXED_MAIN_SYSTEM");
  expect(JSON.stringify(apply.mock.calls)).not.toContain("NATIVE_");

  view.rerender(<AgentModelEditor {...props} saving />);
  expect(screen.getByLabelText("idea自定义 Prompt")).toBeDisabled();
  expect(getHarnessPrompt).not.toHaveBeenCalled();
});
