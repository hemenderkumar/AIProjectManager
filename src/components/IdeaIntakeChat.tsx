"use client";
import { useRef, useState } from "react";
import { Loader2, Send, Sparkles, Check } from "lucide-react";
import type { IntakeFields } from "@/lib/ideaEvaluation";

type Msg = { role: "user" | "assistant"; content: string; fields?: IntakeFields; assumptions?: string[]; applied?: boolean };

const LABELS: Record<string, string> = {
  name: "Name", description: "Description", problemStatement: "Problem", proposedSolution: "Solution",
  expectedBenefits: "Benefits", ideationNotes: "Notes", ideaCategory: "Category", priority: "Priority",
};

// Chat for the New Idea screen: describe the idea roughly, answer a couple of questions, refine
// the draft, then apply it to the form below (which stays fully editable).
export default function IdeaIntakeChat({ onApply }: { onApply: (fields: IntakeFields) => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    const next: Msg[] = [...msgs, { role: "user", content }];
    setMsgs(next);
    setInput("");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/idea-intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next.map(({ role, content }) => ({ role, content })) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setError(data?.error ?? "The AI helper didn't respond. Please try again.");
      else {
        const fields = data.fields && Object.keys(data.fields).length ? (data.fields as IntakeFields) : undefined;
        setMsgs([...next, { role: "assistant", content: data.reply, fields, assumptions: data.assumptions ?? [] }]);
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
    }
  }

  function apply(i: number) {
    const m = msgs[i];
    if (!m.fields) return;
    onApply(m.fields);
    setMsgs((cur) => cur.map((x, j) => (j === i ? { ...x, applied: true } : x)));
  }

  return (
    <div className="bg-accent-50 border border-accent-200 rounded-xl p-5 mb-6 space-y-3">
      <p className="text-sm font-semibold text-accent-900 flex items-center gap-1.5"><Sparkles size={15} /> Describe your idea — AI helps you draft it</p>
      {msgs.length === 0 && (
        <p className="text-xs text-accent-700">
          Type a rough sentence or two. The AI may ask a couple of quick questions, then drafts the name, problem, solution and benefits for you to review. You can keep chatting to refine it.
        </p>
      )}
      {msgs.length > 0 && (
        <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
          {msgs.map((m, i) => (
            <div key={i} className={m.role === "user" ? "text-right" : ""}>
              <div className={`inline-block max-w-[92%] text-left text-sm rounded-xl px-3 py-2 whitespace-pre-wrap ${m.role === "user" ? "bg-accent-600 text-white" : "bg-white text-slate-800 border border-accent-100"}`}>{m.content}</div>
              {m.fields && (
                <div className="mt-2 text-left bg-white border border-accent-200 rounded-lg p-3 max-w-[92%]">
                  <p className="text-xs font-semibold text-slate-700 mb-1.5">Draft</p>
                  <ul className="space-y-1 mb-2">
                    {Object.entries(m.fields).map(([k, v]) => (
                      <li key={k} className="text-xs text-slate-700"><span className="font-medium">{LABELS[k] ?? k}:</span> {String(v)}</li>
                    ))}
                  </ul>
                  {m.assumptions && m.assumptions.length > 0 && (
                    <p className="text-xs text-amber-700 bg-amber-50 rounded px-2 py-1.5 mb-2">Assumed — please confirm: {m.assumptions.join("; ")}</p>
                  )}
                  {m.applied ? (
                    <span className="text-xs text-emerald-700 flex items-center gap-1"><Check size={13} /> Applied to the form below</span>
                  ) : (
                    <button type="button" onClick={() => apply(i)} className="text-xs px-2.5 py-1.5 rounded-lg bg-accent-600 text-white hover:bg-accent-700">Apply to form</button>
                  )}
                </div>
              )}
            </div>
          ))}
          {busy && <p className="text-xs text-accent-700 flex items-center gap-1.5"><Loader2 size={12} className="animate-spin" /> Thinking…</p>}
          <div ref={endRef} />
        </div>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
      <form onSubmit={(e) => { e.preventDefault(); void send(input); }} className="flex gap-2">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(input); } }}
          rows={msgs.length === 0 ? 3 : 2}
          maxLength={3000}
          placeholder={msgs.length === 0 ? "e.g. A cloud-based music studio so producers don't need an expensive computer…" : "Answer the question, or ask for changes (“make the problem sharper”)…"}
          className="flex-1 text-sm border border-accent-200 rounded-lg px-3 py-2 bg-white focus:outline-none focus:ring-2 focus:ring-accent-500"
        />
        <button type="submit" disabled={busy || !input.trim()} className="px-3 rounded-lg bg-accent-600 text-white disabled:opacity-50 self-end h-10" aria-label="Send"><Send size={15} /></button>
      </form>
    </div>
  );
}
