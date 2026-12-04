import { useEffect, useState } from "react";
import { RotateCcw, Save } from "lucide-react";
import { getSystemPrompts, saveSystemPrompt, type SystemPromptRole } from "../api";
import { Button, PageLoader } from "../components/Common";

type Role = SystemPromptRole | "legacy";
const labels: Record<Role, string> = {
  main: "Main · 主控", workspace: "workspace · 工作区", compute: "compute · 计算", yolo: "yolo", legacy: "旧版附加规则"
};

export function GlobalSettings() {
  const [role, setRole] = useState<Role>("main");
  const [saved, setSaved] = useState<Record<Role, string>>();
  const [defaults, setDefaults] = useState<Record<Role, string>>();
  const [draft, setDraft] = useState<Record<Role, string>>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setNotice("");
    getSystemPrompts().then(data => {
      if (!active) return;
      const values = { ...data.prompts, legacy: data.text };
      setSaved(values); setDraft(values); setDefaults({ ...data.defaults, legacy: "" });
    }).catch(error => { if (active) setNotice(String(error)); });
    return () => { active = false; };
  }, [attempt]);
  if (!saved || !draft || !defaults) return notice
    ? <main className="global-prompt-settings"><p role="alert">{notice}</p><Button onClick={() => setAttempt(v => v + 1)}>重新加载</Button></main>
    : <PageLoader label="正在读取系统提示词…" />;
  const text = draft[role];
  async function save() {
    setBusy(true);
    try {
      const result = await saveSystemPrompt(role, text);
      setSaved(prev => prev && ({ ...prev, [role]: result.text }));
      setDraft(prev => prev && ({ ...prev, [role]: result.text }));
      if (role === "legacy" && !result.text) setRole("main");
      setNotice("已保存");
    } catch (error) { setNotice(String(error)); }
    finally { setBusy(false); }
  }
  return <main className="global-prompt-settings"><h1>全局设置</h1>
    <h2>ScienceEvolve System Prompt</h2>
    <label className="field">规则类型
      <select value={role} disabled={busy} onChange={e => { setRole(e.target.value as Role); setNotice(""); }}>
        {(Object.keys(labels) as Role[]).filter(k => k !== "legacy" || saved.legacy).map(k =>
          <option key={k} value={k}>{labels[k]}{draft[k] !== saved[k] ? " · 未保存" : ""}</option>)}
      </select>
    </label>
    <label className="field">{labels[role]} 提示词
      <textarea rows={16} maxLength={role === "legacy" ? 16000 : 64000} value={text} disabled={busy}
        onChange={e => { setDraft({ ...draft, [role]: e.target.value }); setNotice(""); }} />
    </label>
    <div><Button variant="primary" icon={<Save size={16} />} loading={busy}
      disabled={saved[role] === text.trim() || (!text.trim() && role !== "legacy")} onClick={save}>保存修改</Button>
      <Button icon={<RotateCcw size={16} />} disabled={busy || text === defaults[role]}
        onClick={() => { setDraft({ ...draft, [role]: defaults[role] }); setNotice(""); }}>恢复默认</Button>
      <span role="status">{notice}</span></div>
  </main>;
}
