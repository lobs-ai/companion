import { useEffect, useMemo, useState } from "react";
import { useAppStore } from "../store/appStore";
import { bridge } from "../bridge";

type Tab = "general" | "models" | "keys" | "projects" | "about";

interface Props {
  onClose: () => void;
}

interface KeysJson {
  anthropic?: string;
  openai?: string;
  openrouter?: string;
}

const MODELS: Record<string, { value: string; label: string }[]> = {
  anthropic: [
    { value: "claude-sonnet-4-6", label: "Claude Sonnet 4.6" },
    { value: "claude-opus-4-6", label: "Claude Opus 4.6" },
    { value: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5" },
    { value: "claude-sonnet-4-20250514", label: "Claude Sonnet 4 (legacy)" },
  ],
  openai: [
    { value: "gpt-4o", label: "GPT-4o" },
    { value: "gpt-4o-mini", label: "GPT-4o Mini" },
  ],
};

async function tauriInvoke<T = unknown>(cmd: string, args?: Record<string, unknown>): Promise<T | null> {
  try {
    const { invoke } = await import("@tauri-apps/api/core");
    return (await invoke(cmd, args)) as T;
  } catch {
    return null;
  }
}

export function SettingsView({ onClose }: Props) {
  const store = useAppStore();
  const {
    selectedProvider,
    selectedModel,
    temperature,
    setProvider,
    setModel,
    setTemperature,
    projects,
    updateProject,
    bridgeConnected,
  } = store;

  const [tab, setTab] = useState<Tab>("general");
  const [keys, setKeys] = useState<KeysJson>({});
  const [keysLoaded, setKeysLoaded] = useState(false);
  const [defaultProjectPath, setDefaultProjectPath] = useState("");
  const [savedPulse, setSavedPulse] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const keysRaw = await tauriInvoke<string>("load_keys");
      const cfgRaw = await tauriInvoke<string>("load_config");
      try {
        if (keysRaw) setKeys(JSON.parse(keysRaw));
      } catch {}
      try {
        if (cfgRaw) {
          const cfg = JSON.parse(cfgRaw);
          if (cfg.provider) setProvider(cfg.provider);
          if (cfg.model) setModel(cfg.model);
          if (typeof cfg.temperature === "number") setTemperature(cfg.temperature);
          if (typeof cfg.defaultProjectPath === "string") setDefaultProjectPath(cfg.defaultProjectPath);
        }
      } catch {}
      setKeysLoaded(true);
    })();
  }, [setProvider, setModel, setTemperature]);

  const pulse = (label: string) => {
    setSavedPulse(label);
    setTimeout(() => setSavedPulse(null), 1400);
  };

  const saveKeys = async () => {
    await tauriInvoke("save_keys", { keys: JSON.stringify(keys) });
    pulse("Keys saved");
  };

  const saveConfig = async (patch: Record<string, unknown>) => {
    const merged = {
      provider: selectedProvider,
      model: selectedModel,
      temperature,
      defaultProjectPath,
      ...patch,
    };
    await tauriInvoke("save_config", { config: JSON.stringify(merged) });
    pulse("Saved");
  };

  const reveal = async (path: string) => {
    await tauriInvoke("reveal_path", { path });
  };

  const models = MODELS[selectedProvider] ?? MODELS.anthropic;
  const projectList = useMemo(() => Object.values(projects), [projects]);

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="glass rounded-2xl w-[640px] max-h-[80vh] flex flex-col overflow-hidden shadow-2xl border border-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-6 py-4 border-b border-white/10 flex justify-between items-center shrink-0">
          <h2 className="text-[14px] font-semibold text-[#F1F5F9]">Settings</h2>
          <div className="flex items-center gap-3">
            {savedPulse && (
              <span className="text-[11px] text-[#10B981]">{savedPulse}</span>
            )}
            <button
              onClick={onClose}
              className="text-[#64748B] hover:text-[#F1F5F9] text-sm"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
        </header>

        <div className="flex flex-1 min-h-0">
          <nav className="w-[140px] shrink-0 border-r border-white/10 py-3">
            {(
              [
                ["general", "General"],
                ["models", "Models"],
                ["keys", "API Keys"],
                ["projects", "Projects"],
                ["about", "About"],
              ] as [Tab, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`w-full text-left px-4 py-2 text-[12.5px] transition-colors ${
                  tab === k
                    ? "bg-white/5 text-[#F1F5F9] border-l-2 border-[#6366F1]"
                    : "text-[#64748B] hover:text-[#F1F5F9] border-l-2 border-transparent"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex-1 overflow-y-auto p-6 min-w-0">
            {tab === "general" && (
              <Section title="General">
                <Field label="Default project path">
                  <input
                    value={defaultProjectPath}
                    onChange={(e) => setDefaultProjectPath(e.target.value)}
                    placeholder="/Users/you/code"
                    className="input"
                  />
                </Field>
                <Field label="Theme">
                  <div className="text-[12.5px] text-[#64748B]">
                    Dark (only theme available right now)
                  </div>
                </Field>
                <div className="pt-2">
                  <SaveButton onClick={() => saveConfig({})} />
                </div>
              </Section>
            )}

            {tab === "models" && (
              <Section title="Model">
                <Field label="Provider">
                  <div className="flex gap-2">
                    {Object.keys(MODELS).map((p) => (
                      <button
                        key={p}
                        onClick={() => {
                          setProvider(p);
                          const first = MODELS[p][0]?.value;
                          if (first) setModel(first);
                        }}
                        className={`px-3 py-1.5 rounded-[7px] text-[12.5px] ${
                          selectedProvider === p
                            ? "bg-[#6366F1] text-white"
                            : "bg-white/5 text-[#94A3B8] hover:bg-white/10"
                        }`}
                      >
                        {p === "anthropic" ? "Anthropic" : "OpenAI"}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label="Model">
                  <select
                    value={selectedModel}
                    onChange={(e) => setModel(e.target.value)}
                    className="input"
                  >
                    {models.map((m) => (
                      <option key={m.value} value={m.value} className="bg-[#0F0F17]">
                        {m.label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={`Temperature: ${temperature.toFixed(2)}`}>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={temperature}
                    onChange={(e) => setTemperature(parseFloat(e.target.value))}
                    className="w-full accent-[#6366F1]"
                  />
                </Field>
                <div className="pt-2">
                  <SaveButton onClick={() => saveConfig({})} />
                  {!bridgeConnected && (
                    <div className="text-[11px] text-[#F59E0B] mt-2">
                      Runtime disconnected — settings will apply when it connects.
                    </div>
                  )}
                </div>
              </Section>
            )}

            {tab === "keys" && (
              <Section title="API Keys">
                {!keysLoaded && (
                  <div className="text-[12px] text-[#64748B]">Loading…</div>
                )}
                {keysLoaded && (
                  <>
                    <Field label="Anthropic">
                      <input
                        type="password"
                        value={keys.anthropic ?? ""}
                        onChange={(e) => setKeys({ ...keys, anthropic: e.target.value })}
                        placeholder="sk-ant-..."
                        className="input font-mono"
                      />
                    </Field>
                    <Field label="OpenAI">
                      <input
                        type="password"
                        value={keys.openai ?? ""}
                        onChange={(e) => setKeys({ ...keys, openai: e.target.value })}
                        placeholder="sk-..."
                        className="input font-mono"
                      />
                    </Field>
                    <Field label="OpenRouter">
                      <input
                        type="password"
                        value={keys.openrouter ?? ""}
                        onChange={(e) => setKeys({ ...keys, openrouter: e.target.value })}
                        placeholder="sk-or-..."
                        className="input font-mono"
                      />
                    </Field>
                    <div className="pt-2">
                      <SaveButton onClick={saveKeys} />
                      <div className="text-[11px] text-[#475569] mt-2">
                        Stored in ~/.lobs-companion/keys.json (chmod 600).
                      </div>
                    </div>
                  </>
                )}
              </Section>
            )}

            {tab === "projects" && (
              <Section title="Projects">
                {projectList.length === 0 && (
                  <div className="text-[12.5px] text-[#64748B]">
                    No projects yet. Create one from the Home screen.
                  </div>
                )}
                <div className="flex flex-col gap-2">
                  {projectList.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center gap-3 p-3 rounded-[10px] border border-white/10 bg-white/[0.02]"
                    >
                      <div
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ background: p.color ?? "#6366F1" }}
                      />
                      <div className="flex-1 min-w-0">
                        <input
                          defaultValue={p.name}
                          onBlur={(e) => {
                            const name = e.target.value.trim();
                            if (name && name !== p.name) {
                              updateProject(p.id, { name });
                              if (bridgeConnected) void bridge.updateProject(p.id, { name });
                            }
                          }}
                          className="bg-transparent text-[13px] text-[#F1F5F9] w-full outline-none"
                        />
                        <div className="text-[11px] text-[#64748B] font-code truncate">
                          {p.rootPath}
                        </div>
                      </div>
                      <button
                        onClick={() => reveal(p.rootPath)}
                        className="text-[11px] text-[#64748B] hover:text-[#F1F5F9] px-2"
                      >
                        Reveal
                      </button>
                    </div>
                  ))}
                </div>
              </Section>
            )}

            {tab === "about" && (
              <Section title="About">
                <div className="space-y-3 text-[12.5px] text-[#94A3B8]">
                  <div>
                    <span className="text-[#64748B]">App:</span> Lobs Companion
                  </div>
                  <div>
                    <span className="text-[#64748B]">Runtime:</span>{" "}
                    {bridgeConnected ? (
                      <span className="text-[#10B981]">Connected</span>
                    ) : (
                      <span className="text-[#F59E0B]">Disconnected (demo mode)</span>
                    )}
                  </div>
                  <div className="pt-2 flex flex-col gap-2">
                    <FolderButton
                      label="Memory folder"
                      path="~/.lobs-companion/memory"
                      onReveal={reveal}
                    />
                    <FolderButton
                      label="Sessions folder"
                      path="~/.lobs-companion/sessions"
                      onReveal={reveal}
                    />
                    <FolderButton
                      label="Config folder"
                      path="~/.lobs-companion"
                      onReveal={reveal}
                    />
                  </div>
                </div>
              </Section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="text-[15px] font-semibold text-[#F1F5F9]">{title}</div>
      {children}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-2">
      <span className="text-[11.5px] uppercase tracking-[0.14em] text-[#64748B] font-medium">
        {label}
      </span>
      {children}
    </label>
  );
}

function SaveButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="px-4 py-1.5 bg-[#6366F1] hover:bg-[#5457d4] text-white rounded-[8px] text-[12.5px] font-medium transition-colors"
    >
      Save
    </button>
  );
}

function FolderButton({
  label,
  path,
  onReveal,
}: {
  label: string;
  path: string;
  onReveal: (p: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 p-2.5 rounded-[8px] bg-white/[0.03] border border-white/5">
      <div>
        <div className="text-[12.5px] text-[#F1F5F9]">{label}</div>
        <div className="text-[11px] text-[#64748B] font-code">{path}</div>
      </div>
      <button
        onClick={() => onReveal(path)}
        className="text-[11px] text-[#94A3B8] hover:text-[#F1F5F9] px-2"
      >
        Reveal
      </button>
    </div>
  );
}
