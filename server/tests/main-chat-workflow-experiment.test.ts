import { once } from "node:events";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { CollaborationRuntimeCoordinator, type CollaborationResidentOpenInput } from "../src/collaboration-runtime.js";
import { EventHub } from "../src/event-hub.js";
import { harnessCatalogRegistry, toPublicHarnessDescriptor } from "../src/harness-runtime/registry.js";
import { Orchestrator } from "../src/orchestrator.js";
import { SkillCatalog } from "../src/skill-catalog.js";
import { ProjectStorage } from "../src/storage.js";
import type { AgentRunRequest, ProjectView, TimelineEvent } from "../src/types.js";
import { agentFixtureMainDecision, agentFixtureRequests } from "./helpers/agent-git-native-fixture.js";

async function readSse(url: string, after: number, through: number): Promise<number[]> {
  const abort = new AbortController();
  const ids: number[] = [];
  try {
    const response = await fetch(url, { headers: { "Last-Event-ID": String(after) },
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(4000)]) });
    expect(response.status).toBe(200);
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (ids.at(-1) !== through) {
      const chunk = await reader.read();
      if (chunk.done) throw new Error("SSE ended before sequence " + through);
      buffer += decoder.decode(chunk.value, { stream: true });
      let end: number;
      while ((end = buffer.indexOf("\n\n")) >= 0) {
        const frame = buffer.slice(0, end); buffer = buffer.slice(end + 2);
        const match = /^id: (\d+)$/m.exec(frame);
        if (match) ids.push(Number(match[1]));
        if (ids.at(-1) === through) break;
      }
    }
    return ids;
  } finally { abort.abort(); }
}

it.each(["workflow-alone", "direct-main", "queued-main-chat"] as const)("runs the same v3 Workflow with %s", async scenario => {
  const chat = scenario !== "workflow-alone";
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "main-chat-v3-"));
  const hub = new EventHub();
  const storage = new ProjectStorage(root, hub);
  const skills = new SkillCatalog([]);
  const firstActivation = Promise.withResolvers<void>();
  const mainGate = Promise.withResolvers<void>();
  const workerGate = Promise.withResolvers<void>();
  const answerGate = Promise.withResolvers<void>();
  const session = { schemaVersion: 1 as const, harnessId: "codex", adapterVersion: "experiment",
    nativeId: "experiment-main", generation: 0, durable: true, createdAt: new Date().toISOString() };
  const calls: { agent: string; invocationId: string; kind: string }[] = [];
  const receipts: { id: string; status: string; message: string }[] = [];
  const events: TimelineEvent[] = [];
  const replySnapshots: { id: string; agent: string; invocationId: string }[] = [];
  let resident: AgentRunRequest | undefined;
  let worker: CollaborationResidentOpenInput | undefined;
  let firstReplyStarted = false;
  let workerSteps = 0;
  let projectId: string | undefined;
  const data = async () => (await orchestrator.getProject(projectId!))!;
  const coordinator = new CollaborationRuntimeCoordinator({ storage, residentLauncher: {
    async decideRoute(input) {
      const request = input.open.request;
      calls.push({ agent: request.agent, invocationId: request.invocationId, kind: "workflow-main" });
      await input.open.onOpened?.();
      await request.onDurableSessionStarted!(session, session.nativeId);
      if (!resident) {
        resident = request;
        await mainGate.promise;
      }
      const target = worker ? "finish" : "worker";
      return agentFixtureMainDecision(input, { targetNodeId: target, decisionRequestId: "route-" + request.invocationId,
        output: target === "worker" ? "Collect five observations" : "Verified the observations" });
    },
    async open(input) {
      await input.onOpened?.();
      const request = input.request;
      return { pause: async () => {}, resume: async () => {}, close: async () => {},
        async submit(turn) {
          calls.push({ agent: request.agent, invocationId: turn.invocationId, kind: request.agent === "main" ? "chat-turn" : "worker" });
          if (request.agent === "worker") {
            worker = input;
            await workerGate.promise;
            const result = await agentFixtureRequests(input, turn, [{ tool: "finish_task", summary: "Collected five observations" }]);
            return { handoff: "Collected five observations", controlActions: result.envelopes };
          }
          expect(request.resumeThreadId).toBe(session.nativeId);
          await request.onDurableSessionStarted!(session, session.nativeId);
          const id = turn.prompt.match(/User message (chat_\w+)/)![1];
          await request.onNativeUserInput!({ kind: "user.message", eventId: "in-" + id, invocationId: turn.invocationId,
            harnessId: "codex", message: turn.prompt }, session);
          firstReplyStarted = true;
          await answerGate.promise;
          const view = await request.onProjectStateRequest!({ operation: "get", object: { kind: "project", id: request.project.id } }) as
            { core: { runtimeActivities: { agentId: string; invocationId: string }[] } };
          const activity = view.core.runtimeActivities.find(item => item.agentId === "worker")!;
          replySnapshots.push({ id, agent: activity.agentId, invocationId: activity.invocationId });
          const usage = { usageId: "mock-" + id, model: "fixture", protocol: "responses" as const,
            inputTokens: 3, cachedInputTokens: 0, outputTokens: 2, totalTokens: 5 };
          await request.onTokenUsage!(usage);
          await request.onTokenUsage!(usage);
          return { handoff: turn.prompt.includes("对照组") ? "对照组用来比较处理条件的影响。" :
            `调度器记录 ${activity.agentId} 正在执行 ${activity.invocationId}。` };
        } };
    }
  } });
  const orchestrator = new Orchestrator(storage, skills, {
    harnessCatalog: async () => harnessCatalogRegistry.list().map(x => toPublicHarnessDescriptor(x, { available: true })),
    run: async () => { throw new Error("v3 must dispatch through the resident launcher"); }
  }, {}, undefined, coordinator);
  const server = createApp({ storage, orchestrator, skills, eventHub: hub, config: { modelSuggestions: [], maxEventHistory: 100 } }).listen(0, "127.0.0.1");
  const unlisten = hub.subscribeAll(event => { if (event.projectId === projectId) events.push(event); });
  try {
    await once(server, "listening");
    await orchestrator.initialize();
    if (scenario === "queued-main-chat") {
      const database = coordinator.database();
      const activate = database.activateNode.bind(database);
      vi.spyOn(database, "activateNode").mockImplementationOnce(async input => {
        await firstActivation.promise;
        return activate(input);
      });
    }
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Experiment HTTP address unavailable");
    const base = `http://127.0.0.1:${address.port}/api/projects`;
    const project = await orchestrator.createProject({ title: "Main chat experiment", requirement: "Collect five observations",
      git: { enabled: false }, agents: { main: { model: "fixture", skills: [], autoSkills: [] }, worker: { model: "fixture", skills: [], autoSkills: [] } },
      orchestration: { schemaVersion: 3, scopedWorkflow: { schemaVersion: 1, rootAgentIds: ["main","worker"], groups: [] },
        collaborations: [], agents: [{ name: "main", template: "main" }, { name: "worker", template: "general" }],
        input: { source: "input", target: "main" }, routes: { main: [{ kind: "weak", target: "worker" }], worker: [{ kind: "strong", target: "finish" }] },
        decisionPlans: {}, termination: { agent: "worker", decisionBy: "main", condition: "Five observations saved", automatic: false },
        resultFormat: { presets: [], custom: "" } } });
    projectId = project.id;
    async function send(message: string, requestId: string) {
      const response = await fetch(`${base}/${project.id}/user-inputs`, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ mode: "chat", requestId, message }) });
      const body = await response.json();
      expect(response.status, JSON.stringify(body.error)).toBe(202);
      const record = (body.project as ProjectView).mainConversation!.find(item => item.message === message)!;
      receipts.push({ id: record.id, status: record.status, message });
      return record;
    }
    const firstQuestion = "Main 收到第一条消息了吗？";
    let beforeRoute: NonNullable<ProjectView["mainConversation"]>[number] | undefined;
    if (scenario === "queued-main-chat") {
      expect(project.status).toBe("queued");
      beforeRoute = await send(firstQuestion, "busy-0");
      expect(beforeRoute.status).toBe("queued");
      expect((await data()).userInputs).toEqual([]);
      expect(calls).toEqual([]);
    }
    firstActivation.resolve();
    await expect.poll(() => Boolean(resident), { timeout: 4000 }).toBe(true);
    if (chat) {
      const queued = [beforeRoute ?? await send(firstQuestion, "busy-0"),
        await send("这是第二条需求，请记在本轮对话里。", "busy-1")];
      const request = resident!;
      for (const record of queued) {
        const text = await request.onPendingMainAssistance!("offer-" + record.id, session);
        expect(text).toContain(record.message);
        await request.onOfficialHarnessEvent!({ kind: "tool.completed", eventId: "seen-" + record.id, invocationId: request.invocationId,
          harnessId: "codex", tool: { outputPreview: JSON.stringify({ content: [{ type: "text", text }] }) } }, session);
        await request.onReplyToUser!(record.id, "已收到 " + record.message, "reply-" + record.id);
      }
    }
    mainGate.resolve();
    await expect.poll(async () => worker ? "started" : (await data()).lastError, { timeout: 5000 }).toBe("started");
    const before = await data();
    const eventsUrl = `${base}/${project.id}/events`;
    const firstStream = await readSse(eventsUrl, 0, before.eventSeq);
    const cursor = firstStream.at(-1)!;
    const questions = ["Worker 进展如何？", "科研中为什么设置对照组？", "现在是哪次调用？", "Worker 还在运行吗？", "请读最新运行状态。"];
    for (const [i, question] of questions.entries()) {
      if (chat) await send(question, "worker-" + i);
      if (chat && i === 0) await expect.poll(async () => firstReplyStarted || (await data()).mainConversation?.at(-1)?.error).toBe(true);
      await worker!.onTrace("output", "experiment-observation-" + ++workerSteps);
    }
    expect((await data()).runtime!.activities.some(item => item.invocationId === worker!.request.invocationId)).toBe(true);
    answerGate.resolve();
    if (chat) {
      await expect.poll(async () => (await data()).mainConversation?.map(m => m.error ?? m.status), { timeout: 8000 }).toEqual(Array(7).fill("replied"));
      await send(questions[0], "worker-0");
      expect(replySnapshots.map(s => s.invocationId)).toEqual(Array(5).fill(worker!.request.invocationId));
    }
    workerGate.resolve();
    await expect.poll(async () => { const p = await data(); return p.lastError ?? p.status; }, { timeout: 7000 }).toBe("completed");
    await orchestrator.waitForIdle(project.id);
    const final = await data();
    expect(final.workflowRevision).toBe(before.workflowRevision);
    expect(calls.filter(call => call.kind === "worker")).toHaveLength(1);
    const steps = events.filter(e => e.message?.includes("experiment-observation-"));
    expect(steps.map(e => e.message)).toEqual(questions.map((_, i) => "experiment-observation-" + (i + 1)));
    const history = final.mainConversation ?? [];
    expect(history.map(m => m.message).slice(2)).toEqual(chat ? questions : []);
    expect(final.tokenUsage.totalTokens).toBe(chat ? 25 : 0);
    const replay = await readSse(eventsUrl, cursor, final.eventSeq);
    expect(replay).toEqual(Array.from({length: final.eventSeq - cursor}, (_, i) => cursor + i + 1));
    const usageRows = (await coordinator.database().projectState(project.id)).usage;
    expect(usageRows).toHaveLength(chat ? 5 : 0);
    expect(usageRows.every(row => row.agentId === "main" && !row.nodeRunId)).toBe(true);
    if (process.env.MAIN_CHAT_EVIDENCE_DIR) {
      const directory = process.env.MAIN_CHAT_EVIDENCE_DIR;
      await fs.mkdir(directory, { recursive: true });
      await fs.writeFile(path.join(directory, scenario + ".json"), JSON.stringify({
        projectId, sessionId: session.nativeId, workflowRevision: final.workflowRevision, status: final.status, calls, receipts,
        ...(beforeRoute ? { beforeFirstActivation: { projectStatus: project.status, messageId: beforeRoute.id, messageStatus: beforeRoute.status } } : {}),
        turns: history, replySnapshots, workerEvents: steps.map(({seq, ts, message}) => ({seq, ts, message})),
        usage: final.tokenUsage, usageRows, replay: { after: cursor, ids: replay }, executions: final.executions?.map(({id, agentId, status}) => ({id, agentId, status}))
      }, null, 2) + "\n");
    }
  } catch (error) {
    if (process.env.MAIN_CHAT_EVIDENCE_DIR && projectId) {
      const view = await data();
      await fs.mkdir(process.env.MAIN_CHAT_EVIDENCE_DIR, { recursive: true });
      await fs.writeFile(path.join(process.env.MAIN_CHAT_EVIDENCE_DIR, scenario + "-failure.json"),
        JSON.stringify({ projectId, sessionId: session.nativeId, status: view.status, workflowRevision: view.workflowRevision,
          calls, receipts, turns: view.mainConversation, replySnapshots, usage: view.tokenUsage,
          workerEvents: events.filter(e => e.message?.includes("experiment-observation-")).map(({seq, message}) => ({seq, message})) }, null, 2) + "\n");
    }
    throw error;
  } finally {
    firstActivation.resolve(); mainGate.resolve(); answerGate.resolve(); workerGate.resolve();
    unlisten(); server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    await orchestrator.shutdown();
    await fs.rm(root, { recursive: true, force: true });
  }
}, 25000);
