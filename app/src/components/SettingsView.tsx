import { useEffect, useMemo, useState } from "react";
import { useAppStore } from "../store/appStore";
import { bridge } from "../bridge";

type Tab = "general" | "models" | "keys" | "projects" | "about";

interface Props {
  onClose: () => void;
}

type KeysJson = Partial<Record<ProviderId, string>>;

type ProviderId =
  | "anthropic"
  | "openai"
  | "openrouter"
  | "lmstudio"
  | "opencode-zen"
  | "opencode-go"
  | "z-ai"
  | "minimax"
  | "kimi"
  | "openai-compatible";

interface ProviderDef {
  id: ProviderId;
  label: string;
  keyLabel: string;
  keyPlaceholder: string;
  requiresKey: boolean;
  description: string;
  models: { value: string; label: string }[];
}

const PROVIDERS: ProviderDef[] = [
  {
    id: "anthropic",
    label: "Anthropic",
    keyLabel: "Anthropic API Key",
    keyPlaceholder: "sk-ant-...",
    requiresKey: true,
    description: "Claude models directly from Anthropic.",
    models: [
      { value: "claude-sonnet-4-6", label: "Claude Sonnet 4.6" },
      { value: "claude-opus-4-6", label: "Claude Opus 4.6" },
      { value: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5" },
      { value: "claude-sonnet-4-20250514", label: "Claude Sonnet 4 (legacy)" },
    ],
  },
  {
    id: "openai",
    label: "OpenAI",
    keyLabel: "OpenAI API Key",
    keyPlaceholder: "sk-...",
    requiresKey: true,
    description: "GPT models from OpenAI.",
    models: [
      { value: "gpt-4o", label: "GPT-4o" },
      { value: "gpt-4o-mini", label: "GPT-4o Mini" },
      { value: "gpt-4-turbo", label: "GPT-4 Turbo" },
      { value: "o1", label: "o1" },
      { value: "o1-mini", label: "o1 Mini" },
    ],
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    keyLabel: "OpenRouter API Key",
    keyPlaceholder: "sk-or-...",
    requiresKey: true,
    description: "Unified gateway to Claude, GPT, Gemini, Llama, and more.",
    models: [
      { value: "anthropic/claude-sonnet-4", label: "Claude Sonnet 4 (OR)" },
      { value: "openai/gpt-4o", label: "GPT-4o (OR)" },
      { value: "google/gemini-2.0-flash-exp", label: "Gemini 2.0 Flash" },
      { value: "meta-llama/llama-3.3-70b-instruct", label: "Llama 3.3 70B" },
      { value: "deepseek/deepseek-chat", label: "DeepSeek Chat" },
    ],
  },
  {
    id: "lmstudio",
    label: "LM Studio",
    keyLabel: "Endpoint (optional)",
    keyPlaceholder: "http://localhost:1234/v1",
    requiresKey: false,
    description: "Local models via LM Studio's OpenAI-compatible server.",
    models: [
      { value: "local-model", label: "Local model (auto)" },
    ],
  },
  {
    id: "openai-compatible",
    label: "OpenAI-Compatible",
    keyLabel: "API Key",
    keyPlaceholder: "sk-... or empty",
    requiresKey: false,
    description: "Any OpenAI-compatible endpoint: Ollama, vLLM, Together, Groq, DeepInfra, etc.",
    models: [
      { value: "custom", label: "Custom (set in config)" },
    ],
  },
  {
    id: "z-ai",
    label: "Z.ai",
    keyLabel: "Z.ai API Key",
    keyPlaceholder: "...",
    requiresKey: true,
    description: "GLM models from Z.ai.",
    models: [
      { value: "glm-4-plus", label: "GLM-4 Plus" },
      { value: "glm-4", label: "GLM-4" },
    ],
  },
  {
    id: "minimax",
    label: "MiniMax",
    keyLabel: "MiniMax API Key",
    keyPlaceholder: "...",
    requiresKey: true,
    description: "MiniMax abab / M1 models.",
    models: [
      { value: "abab6.5s-chat", label: "abab6.5s" },
      { value: "MiniMax-M1", label: "MiniMax M1" },
    ],
  },
  {
    id: "kimi",
    label: "Kimi",
    keyLabel: "Moonshot / Kimi API Key",
    keyPlaceholder: "sk-...",
    requiresKey: true,
    description: "Kimi (Moonshot) long-context models.",
    models: [
      { value: "moonshot-v1-128k", label: "Moonshot v1 128K" },
      { value: "moonshot-v1-32k", label: "Moonshot v1 32K" },
    ],
  },
  {
    id: "opencode-zen",
    label: "OpenCode Zen",
    keyLabel: "OpenCode API Key",
    keyPlaceholder: "sk-...",
    requiresKey: true,
    description: "Premium frontier models via opencode.ai/zen.",
    models: [
      { value: "claude-sonnet-4", label: "Claude Sonnet 4" },
      { value: "gpt-5.1-codex", label: "GPT-5.1 Codex" },
    ],
  },
  {
    id: "opencode-go",
    label: "OpenCode Go",
    keyLabel: "OpenCode API Key",
    keyPlaceholder: "sk-...",
    requiresKey: true,
    description: "Budget-friendly code models via opencode.ai/zen/go.",
    models: [
      { value: "kimi-k2.5", label: "Kimi K2.5" },
      { value: "minimax-m2.7", label: "MiniMax M2.7" },
      { value: "minimax-m2.5", label: "MiniMax M2.5" },
      { value: "glm-5.1", label: "GLM 5.1" },
      { value: "mimo-v2-pro", label: "MiMo v2 Pro" },
    ],
  },
];

const PROVIDER_BY_ID: Record<ProviderId, ProviderDef> = Object.fromEntries(
  PROVIDERS.map((p) => [p.id, p]),
) as Record<ProviderId, ProviderDef>;

const SUPPORTS_DISCOVERY = new Set<ProviderId>([
  "anthropic",
  "openai",
  "openrouter",
  "lmstudio",
  "openai-compatible",
  "kimi",
  "minimax",
  "z-ai",
  "opencode-zen",
  "opencode-go",
]);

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
  const [discovered, setDiscovered] = useState<Partial<Record<ProviderId, { value: string; label: string }[]>>>({});
  const [discovering, setDiscovering] = useState<ProviderId | null>(null);
  const [discoverError, setDiscoverError] = useState<string | null>(null);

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

  const refreshModels = async (providerId: ProviderId) => {
    setDiscovering(providerId);
    setDiscoverError(null);
    const keyOrUrl = keys[providerId] ?? "";
    const isUrlLikeField = providerId === "lmstudio" || providerId === "openai-compatible";
    const result = await tauriInvoke<{ id: string; label?: string }[]>(
      "list_provider_models",
      {
        args: {
          provider: providerId,
          api_key: isUrlLikeField ? undefined : keyOrUrl,
          base_url: isUrlLikeField ? keyOrUrl : undefined,
        },
      },
    );
    setDiscovering(null);
    if (!result) {
      setDiscoverError("Discovery failed. Check the key/endpoint and try again.");
      return;
    }
    const models = result.map((m) => ({
      value: m.id,
      label: m.label ?? m.id,
    }));
    setDiscovered((prev) => ({ ...prev, [providerId]: models }));
    pulse(`${PROVIDER_BY_ID[providerId].label}: ${models.length} models`);
  };

  const activeProvider =
    PROVIDER_BY_ID[selectedProvider as ProviderId] ?? PROVIDER_BY_ID.anthropic;
  const projectList = useMemo(() => Object.values(projects), [projects]);

  return (
    <div
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 backdrop-blur-sm p-8"
      onClick={onClose}
    >
      <div
        className="glass rounded-2xl w-[820px] max-w-full max-h-[86vh] flex flex-col overflow-hidden shadow-2xl border border-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-8 py-5 border-b border-white/10 flex justify-between items-center shrink-0">
          <h2 className="text-[15px] font-semibold text-[#F1F5F9] tracking-tight">Settings</h2>
          <div className="flex items-center gap-4">
            {savedPulse && (
              <span className="text-[11.5px] text-[#10B981] font-medium">{savedPulse}</span>
            )}
            <button
              onClick={onClose}
              className="text-[#64748B] hover:text-[#F1F5F9] text-base transition-colors w-7 h-7 flex items-center justify-center rounded-md hover:bg-white/5"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
        </header>

        <div className="flex flex-1 min-h-0">
          <nav className="w-[180px] shrink-0 border-r border-white/10 py-4 px-2">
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
                className={`w-full text-left px-4 py-2.5 text-[12.5px] rounded-lg transition-all mb-0.5 ${
                  tab === k
                    ? "bg-white/[0.06] text-[#F1F5F9] font-medium"
                    : "text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/[0.03]"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex-1 overflow-y-auto min-w-0">
            <div className="px-8 py-7">
              {tab === "general" && (
                <Section title="General" subtitle="Workspace preferences.">
                  <Field label="Default project path">
                    <input
                      value={defaultProjectPath}
                      onChange={(e) => setDefaultProjectPath(e.target.value)}
                      placeholder="/Users/you/code"
                      className="input"
                    />
                  </Field>
                  <Field label="Theme">
                    <div className="text-[12.5px] text-[#64748B] py-1">
                      Dark (only theme available right now)
                    </div>
                  </Field>
                  <ActionRow>
                    <SaveButton onClick={() => saveConfig({})} />
                  </ActionRow>
                </Section>
              )}

              {tab === "models" && (
                <Section title="Model" subtitle="Pick the provider and model that will power your tasks.">
                  <Field label="Provider">
                    <div className="grid grid-cols-2 gap-2">
                      {PROVIDERS.map((p) => {
                        const active = selectedProvider === p.id;
                        return (
                          <button
                            key={p.id}
                            onClick={() => {
                              setProvider(p.id);
                              const first = p.models[0]?.value;
                              if (first) setModel(first);
                            }}
                            className={`text-left px-4 py-3 rounded-[10px] border transition-all ${
                              active
                                ? "bg-[#6366F1]/15 border-[#6366F1]/60 text-[#F1F5F9]"
                                : "bg-white/[0.02] border-white/5 text-[#CBD5E1] hover:border-white/15 hover:bg-white/[0.04]"
                            }`}
                          >
                            <div className="text-[12.5px] font-medium">{p.label}</div>
                            <div className="text-[11px] text-[#64748B] mt-0.5 leading-snug">
                              {p.description}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </Field>

                  <Field
                    label="Model"
                    hint={
                      SUPPORTS_DISCOVERY.has(activeProvider.id)
                        ? "Click Refresh to list live models from the provider."
                        : undefined
                    }
                  >
                    <div className="flex gap-2">
                      <select
                        value={selectedModel}
                        onChange={(e) => setModel(e.target.value)}
                        className="input flex-1"
                      >
                        {(discovered[activeProvider.id] ?? activeProvider.models).map((m) => (
                          <option key={m.value} value={m.value} className="bg-[#0F0F17]">
                            {m.label}
                          </option>
                        ))}
                      </select>
                      {SUPPORTS_DISCOVERY.has(activeProvider.id) && (
                        <button
                          onClick={() => refreshModels(activeProvider.id)}
                          disabled={discovering === activeProvider.id}
                          className="px-4 py-2 rounded-[9px] text-[12px] font-medium border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] text-[#CBD5E1] hover:text-[#F1F5F9] transition-colors disabled:opacity-50 disabled:cursor-wait shrink-0"
                        >
                          {discovering === activeProvider.id ? "Loading…" : "Refresh"}
                        </button>
                      )}
                    </div>
                    {discoverError && discovering === null && (
                      <span className="text-[11px] text-[#F87171] mt-1">{discoverError}</span>
                    )}
                    {discovered[activeProvider.id] && (
                      <span className="text-[11px] text-[#10B981] mt-1">
                        {discovered[activeProvider.id]!.length} live models loaded.
                      </span>
                    )}
                  </Field>

                  <Field label={`Temperature — ${temperature.toFixed(2)}`}>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={temperature}
                      onChange={(e) => setTemperature(parseFloat(e.target.value))}
                      className="w-full accent-[#6366F1]"
                    />
                    <div className="flex justify-between text-[10.5px] text-[#64748B] mt-1">
                      <span>Deterministic</span>
                      <span>Creative</span>
                    </div>
                  </Field>

                  <ActionRow>
                    <SaveButton onClick={() => saveConfig({})} />
                    {!bridgeConnected && (
                      <span className="text-[11.5px] text-[#F59E0B]">
                        Runtime disconnected — settings will apply when it connects.
                      </span>
                    )}
                  </ActionRow>
                </Section>
              )}

              {tab === "keys" && (
                <Section title="API Keys" subtitle="Keys are stored in ~/.lobs-companion/keys.json (chmod 600).">
                  {!keysLoaded && (
                    <div className="text-[12px] text-[#64748B]">Loading…</div>
                  )}
                  {keysLoaded && (
                    <>
                      {PROVIDERS.map((p) => (
                        <Field key={p.id} label={p.keyLabel} hint={p.description}>
                          <input
                            type={p.requiresKey ? "password" : "text"}
                            value={keys[p.id] ?? ""}
                            onChange={(e) => setKeys({ ...keys, [p.id]: e.target.value })}
                            placeholder={p.keyPlaceholder}
                            className="input font-code text-[12px]"
                          />
                        </Field>
                      ))}
                      <ActionRow>
                        <SaveButton onClick={saveKeys} />
                      </ActionRow>
                    </>
                  )}
                </Section>
              )}

              {tab === "projects" && (
                <Section title="Projects" subtitle="Rename projects or open their folders.">
                  {projectList.length === 0 && (
                    <div className="text-[12.5px] text-[#64748B] py-6 text-center bg-white/[0.02] rounded-xl border border-dashed border-white/10">
                      No projects yet. Create one from the Home screen.
                    </div>
                  )}
                  {projectList.length > 0 && (
                    <div className="flex flex-col gap-2">
                      {projectList.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center gap-4 px-4 py-3 rounded-[11px] border border-white/10 bg-white/[0.02] hover:bg-white/[0.04] transition-colors"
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
                              className="bg-transparent text-[13px] text-[#F1F5F9] w-full outline-none focus:bg-white/5 rounded px-1 -mx-1 py-0.5"
                            />
                            <div className="text-[11px] text-[#64748B] font-code truncate mt-0.5">
                              {p.rootPath}
                            </div>
                          </div>
                          <button
                            onClick={() => reveal(p.rootPath)}
                            className="text-[11px] text-[#94A3B8] hover:text-[#F1F5F9] px-3 py-1.5 rounded-md hover:bg-white/5 transition-colors"
                          >
                            Reveal
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </Section>
              )}

              {tab === "about" && (
                <Section title="About" subtitle="Lobs Companion — a personal AI collaborator that lives on your Mac.">
                  <div className="grid grid-cols-2 gap-3">
                    <InfoTile label="Runtime">
                      {bridgeConnected ? (
                        <span className="text-[#10B981]">Connected</span>
                      ) : (
                        <span className="text-[#F59E0B]">Disconnected (demo mode)</span>
                      )}
                    </InfoTile>
                    <InfoTile label="Version">0.1.0</InfoTile>
                  </div>

                  <Field label="Folders">
                    <div className="flex flex-col gap-2">
                      <FolderButton
                        label="Memory"
                        path="~/.lobs-companion/memory"
                        onReveal={reveal}
                      />
                      <FolderButton
                        label="Sessions"
                        path="~/.lobs-companion/sessions"
                        onReveal={reveal}
                      />
                      <FolderButton
                        label="Config root"
                        path="~/.lobs-companion"
                        onReveal={reveal}
                      />
                    </div>
                  </Field>
                </Section>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Section({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <div className="text-[16px] font-semibold text-[#F1F5F9] tracking-tight">
          {title}
        </div>
        {subtitle && (
          <div className="text-[12.5px] text-[#64748B] leading-relaxed">{subtitle}</div>
        )}
      </div>
      <div className="flex flex-col gap-5">{children}</div>
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-2">
      <span className="text-[11px] uppercase tracking-[0.14em] text-[#64748B] font-semibold">
        {label}
      </span>
      {children}
      {hint && <span className="text-[11px] text-[#475569] leading-relaxed">{hint}</span>}
    </label>
  );
}

function ActionRow({ children }: { children: React.ReactNode }) {
  return <div className="pt-2 flex items-center gap-4 flex-wrap">{children}</div>;
}

function SaveButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="px-5 py-2 bg-[#6366F1] hover:bg-[#5457d4] active:bg-[#4e52c7] text-white rounded-[9px] text-[12.5px] font-medium transition-colors shadow-sm"
    >
      Save changes
    </button>
  );
}

function InfoTile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 px-4 py-3 rounded-[10px] bg-white/[0.02] border border-white/5">
      <span className="text-[10.5px] uppercase tracking-[0.14em] text-[#64748B] font-semibold">
        {label}
      </span>
      <span className="text-[13px] text-[#F1F5F9]">{children}</span>
    </div>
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
    <div className="flex items-center justify-between gap-4 px-4 py-3 rounded-[10px] bg-white/[0.02] border border-white/5 hover:bg-white/[0.04] transition-colors">
      <div className="min-w-0">
        <div className="text-[12.5px] text-[#F1F5F9] font-medium">{label}</div>
        <div className="text-[11px] text-[#64748B] font-code truncate mt-0.5">{path}</div>
      </div>
      <button
        onClick={() => onReveal(path)}
        className="text-[11px] text-[#94A3B8] hover:text-[#F1F5F9] px-3 py-1.5 rounded-md hover:bg-white/5 transition-colors shrink-0"
      >
        Reveal
      </button>
    </div>
  );
}
