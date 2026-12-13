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
    <button
      type="button"
      aria-pressed={p.on}
      onClick={p.onClick}
      className={`text-left border rounded transition flex items-center justify-between gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400 ${
        p.big ? "px-3.5 py-2.5" : "px-2.5 py-1.5 text-xs"
      } ${
        p.on
          ? "border-amber-500 bg-amber-500/15 text-amber-200 font-medium"
          : "border-slate-800 bg-[#0b0f19]/80 hover:border-slate-600 text-slate-300"
      }`}
    >
      <div className="min-w-0">
        <span className={`block truncate ${p.big ? "text-xs font-semibold" : "text-xs"}`}>{p.label}</span>
        {p.sub && <span className="block mt-0.5 text-[11px] text-slate-400 leading-tight">{p.sub}</span>}
      </div>
      {p.big && (
        <Monitor
          className={`shrink-0 ${p.on ? "text-amber-400" : "text-slate-500"} ${
            p.sub?.includes("21:9") ? "w-8 h-5 scale-x-125" : "w-6 h-5"
          }`}
        />
      )}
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
      setState(s);
      setPicked(s.selections);
    } catch (e) {
      setMessage(String(e));
    }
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
      ...old,
      [step.id]: value,
      ...(value === "on" && step.conflicts_with ? { [step.conflicts_with]: "off" } : {}),
    }));
  };

  const browse = async () => {
    const path = await open({ directory: true, title: "Select the modpack folder (contains ModOrganizer.exe)" });
    if (!path) return;
    try {
      await invoke("set_root", { path });
      setMessage("");
      await load();
    } catch (e) {
      setMessage(String(e));
    }
  };

  const save = async (launch: boolean) => {
    setWorking(true);
    try {
      await invoke("save", { selections: picked, launch });
      await load();
      setMessage(launch ? "Configuration saved. Starting Starfield…" : "Configuration saved.");
    } catch (e) {
      setMessage(String(e));
    }
    setWorking(false);
  };

  if (!state) return <main className="p-6 text-sm text-slate-400">{message || "Loading…"}</main>;

  if (!state.root) {
    return (
      <main className="h-screen flex flex-col items-center justify-center gap-3 p-6 text-center">
        <h1 className="text-xl font-bold">Find your Gate to Stars folder</h1>
        <p className="text-sm text-slate-400">Select the folder that contains ModOrganizer.exe.</p>
        <button onClick={browse} className="flex items-center gap-2 rounded bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950">
          <FolderOpen className="w-4 h-4" /> Select folder
        </button>
        {message && <p role="alert" className="text-xs text-amber-300">{message}</p>}
      </main>
    );
  }

  const monitorStep = state.rules.steps.find((s) => s.type === "aspect_ratio_switch");
  const otherSteps = state.rules.steps.filter((s) => s.type !== "aspect_ratio_switch");

  return (
    <div className="h-screen flex flex-col bg-[#0b0f19] text-slate-100 select-none overflow-hidden text-sm">
      <header className="px-4 py-2.5 border-b border-slate-800 bg-[#0e1320] flex items-center justify-between gap-3 shrink-0">
        <div className="min-w-0">
          <h1 className="text-base font-bold tracking-wide text-slate-100 leading-tight">{state.rules.app_title}</h1>
          <p className="text-[11px] text-slate-400 truncate">
            Profile: <span className="text-sky-400 font-medium">{state.profile}</span> • {state.root}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {busy.length > 0 && (
            <div role="alert" className="flex items-center gap-1.5 rounded border border-amber-500/50 bg-amber-500/15 px-2.5 py-1 text-xs text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" /> Close {busy.join(" & ")}
            </div>
          )}
          <button onClick={browse} className="flex items-center gap-1.5 rounded border border-slate-700 bg-slate-800/80 hover:bg-slate-700 px-2.5 py-1 text-xs text-slate-300">
            <FolderOpen className="w-3.5 h-3.5" /> Folder
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
        {monitorStep && (
          <section className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
              <h2 className="text-sm font-semibold text-slate-100">{monitorStep.title}</h2>
              <span className="text-[11px] text-slate-400">{monitorStep.description}</span>
            </div>
            <div className="grid gap-2.5 grid-cols-1 sm:grid-cols-2">
              {(["16_9", "21_9"] as const).map((k) => (
                <Choice
                  key={k}
                  on={picked[monitorStep.id] === k}
                  label={monitorStep.options![k].label}
                  sub={monitorStep.options![k].sublabel}
                  big
                  onClick={() => choose(monitorStep, k)}
                />
              ))}
            </div>
          </section>
        )}

        <div className="grid gap-2.5 grid-cols-1 md:grid-cols-2">
          {otherSteps.map((step) => {
            const value = picked[step.id];
            const isRadio = step.type === "separator_single_radio";
            const items: [string, string][] = isRadio
              ? [
                  ...(step.allow_none ? [["", step.none_label ?? "None"] as [string, string]] : []),
                  ...(state.options[step.id] ?? []).map((m): [string, string] => [m, m]),
                ]
              : [
                  ["on", step.enabled_label ?? "Enabled"],
                  ["off", step.disabled_label ?? "Disabled"],
                ];

            return (
              <section key={step.id} className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 flex flex-col justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">{step.title}</h2>
                  <p className="mt-0.5 mb-2 text-[11px] text-slate-400 leading-snug">{step.description}</p>
                </div>

                {state.missing.includes(step.id) ? (
                  <p className="text-xs text-amber-300">Separator not found in this profile.</p>
                ) : (
                  <div>
                    {value == null && <p className="mb-1.5 text-[11px] text-sky-400">Custom mix detected (untouched unless changed).</p>}
                    <div className={`grid gap-1.5 ${isRadio ? "grid-cols-1" : "grid-cols-2"}`}>
                      {items.map(([k, label]) => (
                        <Choice key={k} on={value === k} label={label} onClick={() => choose(step, k)} />
                      ))}
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </main>

      <footer className="px-4 py-2 border-t border-slate-800 bg-[#0e1320] flex items-center justify-end gap-2.5 shrink-0">
        <p role="status" className="mr-auto text-xs text-amber-300">{message}</p>
        <button
          disabled={working || busy.length > 0}
          onClick={() => save(false)}
          className="flex items-center gap-1.5 rounded border border-sky-400/80 hover:bg-sky-400/10 px-3 py-1.5 text-xs font-medium text-sky-300 disabled:opacity-40"
        >
          <Save className="w-3.5 h-3.5" /> Save Configuration
        </button>
        <button
          disabled={working || busy.length > 0}
          onClick={() => save(true)}
          className="flex items-center gap-1.5 rounded bg-amber-500 hover:bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-40"
        >
          <Play className="w-3.5 h-3.5" /> Save &amp; Launch Starfield
        </button>
      </footer>
    </div>
  );
}
