import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import { DatabaseSync } from "node:sqlite";
import { afterEach, expect, it } from "vitest";
import { EventHub } from "../src/event-hub.js";
import { ProjectStorage } from "../src/storage.js";
import { CollaborationStateDatabase } from "../src/collaboration-state/store.js";
import { readOnlyProjectStateDocuments } from "../src/project-state-documents.js";
import { projectStateDigest } from "../src/project-state.js";
import { Orchestrator } from "../src/orchestrator.js";
import { CollaborationRuntimeCoordinator } from "../src/collaboration-runtime.js";
import { agentFixtureMainDecision } from "./helpers/agent-git-native-fixture.js";
import { SkillCatalog } from "../src/skill-catalog.js";
import { harnessCatalogRegistry, toPublicHarnessDescriptor } from "../src/harness-runtime/registry.js";
import { SavedResearchTaskStore } from "../src/saved-research-tasks.js";
import { AgentConfigPresetStore } from "../src/agent-config-presets.js";
import { createBlankWorkflow } from "../../web/src/lib.js";
import { migrateDirectory } from "../scripts/migrate-workflow-v3.mjs";

const roots: string[] = [];
afterEach(async () => { for (const root of roots.splice(0)) await fs.rm(root, { recursive: true, force: true }); });

it("dispatches the built-in research preset to resident Main with its configured routes", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "workflow-v3-research-")); roots.push(root);
  const storage = new ProjectStorage(root, new EventHub());
  const preset = (await new AgentConfigPresetStore(root).list())[0];
  const decisions: string[][] = [];
  const coordinator = new CollaborationRuntimeCoordinator({storage, residentLauncher: {
    async open() { throw new Error("Fixture Main selected finish"); },
    async decideRoute(input) {
      decisions.push(input.candidates);
      return agentFixtureMainDecision(input, {targetNodeId:"finish",decisionRequestId:"research-finish",output:"Fixture Main verified the task"});
    }
  }});
  const orchestrator = new Orchestrator(storage, new SkillCatalog([]), {
    run: async () => { throw new Error("Unexpected serial dispatch"); },
    harnessCatalog: async () => harnessCatalogRegistry.list().map(item => toPublicHarnessDescriptor(item, {available:true}))
  }, {retryBaseMs:1,retryMaxMs:1}, undefined, coordinator);
  try {
    await orchestrator.initialize();
    const project = await orchestrator.createProject({title:"Research",requirement:"Inspect the original research workflow",
      orchestration:preset.orchestration,git:{enabled:false},agents:Object.fromEntries(preset.orchestration.agents.map(a =>
        [a.name,{model:"fixture",harness:"codex",skills:[],autoSkills:[]}]))});
    await orchestrator.waitForIdle(project.id);
    expect((await storage.loadState(project.id)).status).toBe("completed");
    expect(decisions).toEqual([[...preset.orchestration.routes.main.map(edge => edge.target), "finish"]]);
  } finally { await orchestrator.shutdown(); }
});

it("reads a registered v3 workspace checkpoint while the storage mutation barrier is held", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "workflow-v3-read-")); roots.push(root);
  const storage = new ProjectStorage(root, new EventHub());
  const preset = (await new AgentConfigPresetStore(root).list())[0];
  const coordinator = new CollaborationRuntimeCoordinator({ storage, residentLauncher: {
    async open() { throw new Error("Unexpected fixture Agent launch"); },
    async decideRoute(input) {
      return agentFixtureMainDecision(input, { targetNodeId: "finish", decisionRequestId: "read-finish", output: "Done" });
    }
  } });
  const orchestrator = new Orchestrator(storage, new SkillCatalog([]), {
    run: async () => { throw new Error("Unexpected fixture dispatch"); },
    harnessCatalog: async () => harnessCatalogRegistry.list().map(item => toPublicHarnessDescriptor(item, { available: true }))
  }, { retryBaseMs: 1, retryMaxMs: 1 }, undefined, coordinator);
  try {
    await orchestrator.initialize();
    const project = await orchestrator.createProject({ title: "Workspace read", requirement: "Check snapshot access",
      orchestration: preset.orchestration, git: { enabled: false }, agents: Object.fromEntries(preset.orchestration.agents.map(
        agent => [agent.name, { model: "fixture", harness: "codex", skills: [], autoSkills: [] }])) });
    const unlock = storage.reserveProjectMutation(project.id);
    try {
      const signal = AbortSignal.timeout(2_000);
      expect((await orchestrator.getProject(project.id, false, signal))?.id).toBe(project.id);
      expect((await orchestrator.getProjectSummary(project.id, signal))?.id).toBe(project.id);
      await expect(orchestrator.getProject(project.id, false, AbortSignal.abort())).rejects.toMatchObject({ name: "AbortError" });
    } finally { unlock(); }
  } finally { await orchestrator.shutdown(); }
});

it.each(["unique", "ambiguous", "queued"])("migrates an offline project and draft with %s session ownership", async mode => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "workflow-v3-")); roots.push(root);
  const storage = new ProjectStorage(root, new EventHub());
  const calls: string[] = [];
  const lifecycle = { initialize: async () => {}, shutdown: async () => {}, createProject: async state => { calls.push(state.id); } };
  const runner = { run: async () => { throw new Error("serial dispatch"); }, harnessCatalog: async () =>
    harnessCatalogRegistry.list().map(item => toPublicHarnessDescriptor(item, { available: true })) };
  const blank = createBlankWorkflow();
  const draftStore = new SavedResearchTaskStore(root);
  const input = { title: "Blank", requirement: "Preserve the original work", orchestration: blank.orchestration,
    agents: { main: { model: "fixture", harness: "codex", skills: [], autoSkills: [] } }, git: { enabled: false } };
  const saved = await draftStore.create(input);
  const reopened = await new SavedResearchTaskStore(root).get(saved.id);
  const orchestrator = new Orchestrator(storage, new SkillCatalog([]), runner, {retryBaseMs: 1, retryMaxMs: 1}, undefined, lifecycle);
  await orchestrator.initialize();
  const { id } = await orchestrator.createProject({ ...input, orchestration: reopened!.orchestration });
  const builtin = (await new AgentConfigPresetStore(root).list())[0];
  const research = await orchestrator.createProject({ ...input, orchestration: builtin.orchestration,
    agents: Object.fromEntries(builtin.orchestration.agents.map(a => [a.name, input.agents.main])) });
  expect(calls).toEqual([id, research.id]);
  await orchestrator.shutdown();

  const state = await storage.loadState(id);
  state.orchestration.schemaVersion = 2; delete state.orchestration.scopedWorkflow;
  const draftFile = path.join(root, "saved-research-tasks.json"), library = JSON.parse(await fs.readFile(draftFile, "utf8"));
  library.tasks[0].orchestration = state.orchestration; await fs.writeFile(draftFile, JSON.stringify(library));
  const databasePath = path.join(root, "collaboration-state.sqlite");
  const original = CollaborationStateDatabase.open({databasePath, serviceId:"fixture", hostId:"fixture", topology:"single-host"});
  original.createProject({projectId:id, git:state.git, workflowRevision:1, workflowSnapshot:state.orchestration, formalState:{checkpoint:state}});
  original.close();
  const file = path.join(storage.projectDir(id), "state.json");
  const db = new DatabaseSync(databasePath);
  const key = "main::collaboration:leader:route";
  const session = {schemaVersion:1, harnessId:"codex", adapterVersion:"fixture", nativeId:"original", generation:1, durable:true, createdAt:state.createdAt};
  state.agentSessions = {[key]:session}; state.agentSessionIds = {[key]:"original"}; state.status = "completed";
  if (mode === "queued") { state.status = "queued"; state.agentSessions = {}; state.agentSessionIds = {}; }
  if (mode === "ambiguous") state.agentSessions["main::collaboration:worker:task"] = {...session,nativeId:"other"};
  const version = projectStateDigest({projectId:id,name:"project.checkpoint",revision:2,value:state});
  db.prepare("UPDATE project_state_documents SET revision=2,version=?,value_json=? WHERE project_id=? AND document_name='project.checkpoint'").run(version,JSON.stringify(state),id);
  db.close();
  await fs.writeFile(path.join(storage.projectDir(id), "paper.txt"), "original result");
  const before = await fs.readFile(file);
  const preview = migrateDirectory(root, false).find(row => row.id === id);
  expect(await fs.readFile(file)).toEqual(before);
  const result = migrateDirectory(root, true).find(row => row.id === id);
  expect(result).toEqual(preview);
  const reader = new ProjectStorage(root,new EventHub());
  await reader.configureProjectStateStore(readOnlyProjectStateDocuments({protocol:"project-state-v1",kind:"sqlite",databasePath}));
  if (mode !== "ambiguous") {
    expect(result).toEqual({id,changed:1});
    const migrated = await reader.loadState(id);
    expect(migrated).toMatchObject({status:mode === "queued" ? "queued" : "completed",workflowRevision:2});
    if (mode === "unique") expect(migrated).toMatchObject({agentSessionIds:{main:"original"},agentSessions:{main:session}});
    expect(migrateDirectory(root,true).find(row => row.id === id)).toEqual({id,changed:0});
    const reopenedStorage = new ProjectStorage(root, new EventHub());
    let decisions = 0;
    const runtime = new CollaborationRuntimeCoordinator({storage: reopenedStorage, hostId: "fixture", serviceId: "fixture", residentLauncher: {
      async open() { throw new Error("Unexpected worker in Main-only workflow"); },
      async decideRoute(input) {
        decisions++;
        return agentFixtureMainDecision(input, {targetNodeId:"finish",decisionRequestId:"migrated-finish",output:"Verified original task"});
      }
    }});
    try {
      await runtime.initialize();
      await runtime.recoverProject(await reopenedStorage.loadState(id));
      await expect.poll(async () => (await reopenedStorage.loadState(id)).status, {timeout: 8000}).toBe("completed");
      expect(decisions).toBe(mode === "queued" ? 1 : 0);
    } finally { await runtime.shutdown(); }
  } else {
    expect(result.error).toContain("main has 2 native sessions");
    expect(await fs.readFile(file)).toEqual(before);
    await expect(reader.loadState(id)).rejects.toThrow(/offline Workflow v3 migration/);
  }
  expect(await fs.readFile(path.join(storage.projectDir(id),"paper.txt"),"utf8")).toBe("original result");
  expect((await new SavedResearchTaskStore(root).get(saved.id))!.orchestration).toEqual(reopened!.orchestration);
  expect(migrateDirectory(root,true).find(row => row.id === "saved-research-tasks.json").changed).toBe(0);
});
