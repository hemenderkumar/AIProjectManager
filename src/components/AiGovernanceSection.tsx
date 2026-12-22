"use client";
import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";

type Mode = "ON" | "AUTO_PAUSED" | "ALL_PAUSED";
type Row = { id: string; action: string; actorName: string | null; entityId: string | null; detail: string | null; createdAt: string };

const OPTIONS: { value: Mode; label: string; help: string }[] = [
  { value: "ON", label: "Normal", help: "All AI features run." },
  { value: "AUTO_PAUSED", label: "Pause automatic AI", help: "Nothing runs on its own (auto-drafts, auto-triage). AI still works when someone clicks it." },
  { value: "ALL_PAUSED", label: "Pause all AI", help: "Every AI feature is switched off for your organization until you turn it back on." },
];

const ACTION_LABEL: Record<string, string> = {
  "ai.used": "AI used",
  "ai.blocked": "AI blocked (paused)",
  "ai.auto_ran": "Automatic AI ran",
  "ai.auto_skipped": "Automatic AI skipped (paused)",
  "ai_governance.mode_changed": "Switch changed",
};

export default function AiGovernanceSection() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function loadActivity() {
    const r = await fetch("/api/organization/ai-activity");
    if (r.ok) setRows(await r.json());
  }

  useEffect(() => {
    fetch("/api/organization").then((r) => (r.ok ? r.json() : null)).then((o) => o && setMode((o.aiMode as Mode) ?? "ON"));
    fetch("/api/organization/ai-activity").then((r) => (r.ok ? r.json() : [])).then(setRows);
  }, []);

  async function choose(next: Mode) {
    if (next === mode) return;
    setSaving(true);
    setMsg(null);
    const res = await fetch("/api/organization", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ aiMode: next }) });
    setSaving(false);
    if (!res.ok) {
      setMsg({ ok: false, text: (await res.json().catch(() => ({}))).error ?? "Could not change the setting." });
      return;
    }
    setMode(next);
    setMsg({ ok: true, text: "Saved." });
    loadActivity();
  }

  if (!mode) return null;

  return (
    <div className="bg-white rounded-xl border border-slate-200/70 shadow-sm shadow-slate-200/60 p-5">
      <p className="text-sm font-semibold text-slate-900 mb-1 flex items-center gap-1.5">
        <ShieldCheck size={15} className="text-accent-600" /> AI governance
      </p>
      <p className="text-xs text-slate-500 mb-4">
        You decide how much AI runs in your organization. Every use, block and change is logged below.
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            disabled={saving}
            onClick={() => choose(o.value)}
            className={`text-left rounded-lg border p-3 transition ${mode === o.value ? "border-accent-500 bg-accent-50 ring-1 ring-accent-500" : "border-slate-200 hover:border-slate-300"}`}
          >
            <p className="text-sm font-medium text-slate-900">{o.label}</p>
            <p className="text-xs text-slate-500 mt-1">{o.help}</p>
          </button>
        ))}
      </div>
      {mode !== "ON" && (
        <p className="mt-3 text-xs rounded-lg bg-amber-50 text-amber-800 border border-amber-200 px-3 py-2">
          {mode === "ALL_PAUSED" ? "All AI is paused. People will see a notice when they try to use an AI feature." : "Automatic AI is paused. Clicked AI features still work."}
        </p>
      )}
      {msg && <p className={`mt-2 text-xs ${msg.ok ? "text-emerald-600" : "text-red-600"}`}>{msg.text}</p>}

      <p className="text-xs font-semibold text-slate-700 mt-5 mb-2">AI activity (latest 50)</p>
      {rows.length === 0 ? (
        <p className="text-xs text-slate-400">No AI activity recorded yet.</p>
      ) : (
        <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-100 rounded-lg">
          {rows.map((r) => (
            <div key={r.id} className="px-3 py-2 text-xs flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="font-medium text-slate-800">{ACTION_LABEL[r.action] ?? r.action}</span>
                <span className="text-slate-500"> · {r.detail ?? r.entityId ?? ""}</span>
                <span className="text-slate-400"> · {r.actorName ?? "automatic"}</span>
              </div>
              <span className="text-slate-400 whitespace-nowrap">{new Date(r.createdAt).toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
