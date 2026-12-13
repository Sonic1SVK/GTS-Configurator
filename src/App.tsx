import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { AlertTriangle, FolderOpen, Monitor, Play, Save } from "lucide-react";
import "./index.css";

type Step = {
  id: string; title: string; description: string; type: string; conflicts_with?: string;
  allow_none?: boolean; none_label?: string; enabled_label?: string; disabled_label?: string;
  options?: Record<string, { label: string; sublabel: string }>;
};
type State = {
  rules: { app_title: string; steps: Step[] }; root: string | null; profile: string;
  selections: Record<string, string | null>; options: Record<string, string[]>; missing: string[];
};

function Choice(p: { on: boolean; label: string; sub?: string; big?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={p.on} onClick={p.onClick}
      className={`text-left border rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400 ${p.big ? "p-5" : "px-3 py-2"} ${p.on ? "border-amber-500 bg-amber-500/10 text-amber-200" : "border-slate-700 hover:border-sky-400"}`}>
      {p.big && <Monitor className={p.sub?.includes("21:9") ? "mb-3 w-14 h-8 scale-x-125" : "mb-3 w-10 h-8"} />}
      <span className="block">{p.label}</span>
      {p.sub && <span className="block mt-1 text-sm text-slate-400">{p.sub}</span>}
    </button>
  );
}

export default function App() {
  const [state, setState] = useState<State | null>(null);
  const [picked, setPicked] = useState<State["selections"]>({});
  const [busy, setBusy] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [working, setWorking] = useState(false);

  const load = useCallback(async () => {
    try {
      const s = await invoke<State>("load");
      setState(s); setPicked(s.selections);
    } catch (e) { setMessage(String(e)); }
  }, []);

  useEffect(() => {
    load();
    const check = () => invoke<string[]>("running").then(setBusy).catch(() => {});
    check();
    const timer = setInterval(check, 3000);
    return () => clearInterval(timer);
  }, [load]);

  const choose = (step: Step, value: string) => {
    setMessage("");
    setPicked((old) => ({
      ...old, [step.id]: value,
      ...(value === "on" && step.conflicts_with ? { [step.conflicts_with]: "off" } : {}),
    }));
  };

  const browse = async () => {
    const path = await open({ directory: true, title: "Select the modpack folder (contains ModOrganizer.exe)" });
    if (!path) return;
    try { await invoke("set_root", { path }); setMessage(""); await load(); }
    catch (e) { setMessage(String(e)); }
  };

  const save = async (launch: boolean) => {
    setWorking(true);
    try {
      await invoke("save", { selections: picked, launch });
      await load();
      setMessage(launch ? "Configuration saved. Starting Starfield…" : "Configuration saved.");
    } catch (e) { setMessage(String(e)); }
    setWorking(false);
  };

  if (!state) return <main className="p-8">{message || "Loading…"}</main>;

  if (!state.root) return (
    <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-2xl">Find your Gate to Stars folder</h1>
      <p className="text-slate-400">Select the folder that contains ModOrganizer.exe.</p>
      <button onClick={browse} className="flex gap-2 rounded-md bg-amber-500 px-5 py-3 text-slate-950"><FolderOpen />Select folder</button>
      {message && <p role="alert" className="text-amber-300">{message}</p>}
    </main>
  );

  return (
    <div className="min-h-screen pb-28">
      <main className="max-w-4xl mx-auto p-6 space-y-5">
        <header className="border-b border-sky-400/40 pb-4">
          <h1 className="text-3xl">{state.rules.app_title}</h1>
          <p className="text-sm text-slate-400 break-all">Profile {state.profile} in {state.root}</p>
          <button onClick={browse} className="text-sm text-sky-400 underline">Change folder</button>
        </header>
        {busy.length > 0 && (
          <div role="alert" className="flex gap-3 rounded-md border border-amber-500 bg-amber-500/15 p-4">
            <AlertTriangle className="shrink-0 text-amber-500" />Close {busy.join(" and ")} before saving.
          </div>
        )}
        {state.rules.steps.map((step) => {
          const value = picked[step.id];
          const aspect = step.type === "aspect_ratio_switch";
          const items: [string, string, string?][] = aspect
            ? ["16_9", "21_9"].map((k) => [k, step.options![k].label, step.options![k].sublabel])
            : step.type === "separator_single_radio"
              ? [...(step.allow_none ? [["", step.none_label ?? "None"] as [string, string]] : []),
                 ...(state.options[step.id] ?? []).map((m): [string, string] => [m, m])]
              : [["on", step.enabled_label ?? "Enabled"], ["off", step.disabled_label ?? "Disabled"]];
          return (
            <section key={step.id} className={aspect ? "" : "rounded-lg border border-slate-800 bg-slate-900/50 p-5"}>
              <h2 className="text-xl">{step.title}</h2>
              <p className="mt-1 mb-3 text-sm text-slate-400">{step.description}</p>
              {state.missing.includes(step.id) ? (
                <p className="text-amber-300">Separator not found in this profile. Nothing will change here.</p>
              ) : (
                <>
                  {value == null && <p className="mb-2 text-sm text-sky-400">Custom mix detected. It stays as it is unless you pick an option.</p>}
                  <div className="grid gap-3 sm:grid-cols-2">
                    {items.map(([k, label, sub]) => <Choice key={k} on={value === k} label={label} sub={sub} big={aspect} onClick={() => choose(step, k)} />)}
                  </div>
                </>
              )}
            </section>
          );
        })}
      </main>
      <footer className="fixed bottom-0 inset-x-0 flex flex-wrap items-center justify-end gap-3 border-t border-slate-700 bg-[#0b0f19] p-4">
        <p role="status" className="mr-auto text-sm text-amber-300">{message}</p>
        <button disabled={working || busy.length > 0} onClick={() => save(false)} className="flex gap-2 rounded-md border border-sky-400 px-4 py-2 text-sky-300 disabled:opacity-40"><Save />Save Configuration</button>
        <button disabled={working || busy.length > 0} onClick={() => save(true)} className="flex gap-2 rounded-md bg-amber-500 px-4 py-2 text-slate-950 disabled:opacity-40"><Play />Save &amp; Launch Starfield</button>
      </footer>
    </div>
  );
}
