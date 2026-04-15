import { useState } from "react";
import { useAppStore } from "../store/appStore";

interface Props {
  onClose: () => void;
}

export function SettingsView({ onClose }: Props) {
  const { selectedProvider, selectedModel, temperature, setProvider, setModel, setTemperature } = useAppStore();
  const [anthropicKey, setAnthropicKey] = useState("");
  const [openaiKey, setOpenaiKey] = useState("");
  const [saved, setSaved] = useState(false);

  const handleSaveKeys = async () => {
    const keys = { anthropic: anthropicKey, openai: openaiKey, openrouter: "" };
    // Use Tauri fs API to write keys.json
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("save_keys", { keys: JSON.stringify(keys) });
      setSaved(true);
    } catch (e) {
      console.error("Failed to save keys:", e);
    }
  };

  return (
    <div 
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50"
      onClick={onClose}
    >
      <div 
        className="glass rounded-2xl w-[350px] max-h-[550px] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 border-b border-white/10 flex justify-between items-center">
          <h2 className="text-sm font-semibold text-[#F1F5F9]">Settings</h2>
          <button onClick={onClose} className="text-[#64748B] hover:text-[#F1F5F9]">✕</button>
        </div>
        
        <div className="p-4 overflow-auto">
          <div className="space-y-4">
            <div>
              <label className="text-xs text-[#64748B] block mb-1">API Keys</label>
              <input
                type="password"
                value={anthropicKey}
                onChange={(e) => setAnthropicKey(e.target.value)}
                placeholder="Anthropic API Key"
                className="w-full p-2 bg-white/5 rounded-lg text-sm text-[#F1F5F9] placeholder-[#334155] outline-none font-mono"
              />
              <input
                type="password"
                value={openaiKey}
                onChange={(e) => setOpenaiKey(e.target.value)}
                placeholder="OpenAI API Key"
                className="w-full p-2 bg-white/5 rounded-lg text-sm text-[#F1F5F9] placeholder-[#334155] outline-none font-mono mt-2"
              />
              {saved && <span className="text-xs text-[#10B981] mt-1 block">Saved!</span>}
              <button 
                onClick={handleSaveKeys}
                className="mt-2 px-4 py-2 bg-[#6366F1] text-white rounded-lg text-sm"
              >
                Save Keys
              </button>
            </div>

            <div>
              <label className="text-xs text-[#64748B] block mb-1">Provider</label>
              <div className="flex gap-2">
                {["anthropic", "openai"].map((p) => (
                  <button
                    key={p}
                    onClick={() => setProvider(p)}
                    className={`px-4 py-2 rounded-lg text-sm ${
                      selectedProvider === p 
                        ? "bg-[#6366F1] text-white" 
                        : "bg-white/5 text-[#64748B]"
                    }`}
                  >
                    {p === "anthropic" ? "Anthropic" : "OpenAI"}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs text-[#64748B] block mb-1">
                Model: {selectedModel}
              </label>
              <select
                value={selectedModel}
                onChange={(e) => setModel(e.target.value)}
                className="w-full p-2 bg-white/5 rounded-lg text-sm text-[#F1F5F9] outline-none"
              >
                {selectedProvider === "anthropic" ? (
                  <>
                    <option value="claude-sonnet-4-20250514">Claude Sonnet 4</option>
                    <option value="claude-opus-4-20250514">Claude Opus 4</option>
                    <option value="claude-haiku-4-20250514">Claude Haiku</option>
                  </>
                ) : (
                  <>
                    <option value="gpt-4o">GPT-4o</option>
                    <option value="gpt-4o-mini">GPT-4o Mini</option>
                  </>
                )}
              </select>
            </div>

            <div>
              <label className="text-xs text-[#64748B] block mb-1">
                Temperature: {temperature.toFixed(1)}
              </label>
              <input
                type="range"
                min="0"
                max="1"
                step="0.1"
                value={temperature}
                onChange={(e) => setTemperature(parseFloat(e.target.value))}
                className="w-full accent-[#6366F1]"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}