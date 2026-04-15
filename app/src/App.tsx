import { useEffect } from "react";
import { useAppStore } from "./store/appStore";
import { ContextPanel } from "./components/ContextPanel";
import { ConversationPanel } from "./components/ConversationPanel";
import { ToolOutputPanel } from "./components/ToolOutputPanel";
import { InputBar } from "./components/InputBar";
import { CommandPalette } from "./components/CommandPalette";
import { SettingsView } from "./components/SettingsView";
import { AboutView } from "./components/AboutView";
import { DisconnectedBanner } from "./components/DisconnectedBanner";

export default function App() {
  const { visiblePanels, showCommandPalette, showSettings, showAbout, setShowCommandPalette, setShowSettings, setShowAbout, togglePanel, addMessage } = useAppStore();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) {
        switch (e.key.toLowerCase()) {
          case "k":
            e.preventDefault();
            setShowCommandPalette(true);
            break;
          case ",":
            e.preventDefault();
            setShowSettings(true);
            break;
          case "b":
            e.preventDefault();
            togglePanel("context");
            break;
          case "j":
            e.preventDefault();
            togglePanel("toolOutput");
            break;
          case "n":
            e.preventDefault();
            addMessage({
              id: crypto.randomUUID(),
              role: "user",
              content: "New session",
              timestamp: new Date(),
            });
            break;
        }
      }
      if (e.key === "Escape") {
        setShowCommandPalette(false);
        setShowSettings(false);
        setShowAbout(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [togglePanel, setShowCommandPalette, setShowSettings, setShowAbout, addMessage]);

  return (
    <div className="flex flex-col h-full bg-[#0A0A0F]">
      <div className="flex flex-1 overflow-hidden">
        {visiblePanels.has("context") && (
          <ContextPanel />
        )}
        
        <ConversationPanel />
        
        {visiblePanels.has("toolOutput") && (
          <ToolOutputPanel />
        )}
      </div>

      <InputBar />

      {showCommandPalette && (
        <CommandPalette onClose={() => setShowCommandPalette(false)} />
      )}

      {showSettings && (
        <SettingsView onClose={() => setShowSettings(false)} />
      )}

      {showAbout && (
        <AboutView onClose={() => setShowAbout(false)} />
      )}

      <DisconnectedBanner />
    </div>
  );
}