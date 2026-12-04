import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { globalSystemPrompt } from "../api";
import { Button } from "../components/Common";

export function GlobalSettings() {
  const [saved, setSaved] = useState<string>();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setNotice("");
    globalSystemPrompt().then(({ text }) => {
      if (active) { setSaved(text); setDraft(text); }
    }).catch(error => { if (active) setNotice(String(error)); });
    return () => { active = false; };
  }, [attempt]);
  async function save() {
    setBusy(true);
    try {
      const { text } = await globalSystemPrompt(draft);
      setSaved(text); setDraft(text); setNotice("已保存");
    } catch (error) { setNotice(String(error)); }
    finally { setBusy(false); }
  }
  return <main className="global-prompt-settings"><h1>全局设置</h1>
    <label className="field"><strong>全局 System Prompt</strong>
      <span>适用于所有项目的所有 Agent，从下一次调用起生效。</span>
      <textarea rows={12} maxLength={16000} value={draft} disabled={saved === undefined || busy}
        onChange={event => { setDraft(event.target.value); setNotice(""); }} />
    </label>
    <div><Button variant="primary" icon={<Save size={16} />} loading={busy}
      disabled={saved === undefined || saved === draft.trim()} onClick={save}>保存修改</Button>
      {saved === undefined && notice && <Button onClick={() => setAttempt(value => value + 1)}>重新加载</Button>}
      <span role="status">{notice}</span></div>
  </main>;
}
