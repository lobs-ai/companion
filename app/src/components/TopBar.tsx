import { useAppStore } from "../store/appStore";

export function TopBar() {
  const bridgeConnected = useAppStore((s) => s.bridgeConnected);
  const setShowSettings = useAppStore((s) => s.setShowSettings);
  const setShowAbout = useAppStore((s) => s.setShowAbout);
  const setShowCommandPalette = useAppStore((s) => s.setShowCommandPalette);
  const openHome = useAppStore((s) => s.openHome);
  const view = useAppStore((s) => s.ui.view);

  return (
    <div
      className="relative z-10 h-10 shrink-0 flex items-center justify-between px-4 border-b border-white/[0.06] bg-[#0A0A0F]/70 backdrop-blur-xl"
      style={{
        // Leave room for macOS traffic lights when running in a Tauri window
        paddingLeft: 80,
      }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={openHome}
          className={`text-[12.5px] font-medium tracking-tight transition-colors ${
            view === "home" ? "text-[#F1F5F9]" : "text-[#94A3B8] hover:text-[#F1F5F9]"
          }`}
        >
          Lobs Companion
        </button>
        <ConnectionPill connected={bridgeConnected} />
      </div>
      <div className="flex items-center gap-1.5">
        <IconButton title="Command palette (⌘K)" onClick={() => setShowCommandPalette(true)}>
          ⌘K
        </IconButton>
        <IconButton title="Settings (⌘,)" onClick={() => setShowSettings(true)}>
          Settings
        </IconButton>
        <IconButton title="About" onClick={() => setShowAbout(true)}>
          About
        </IconButton>
      </div>
    </div>
  );
}

function ConnectionPill({ connected }: { connected: boolean }) {
  return (
    <div
      className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-medium border ${
        connected
          ? "text-[#10B981] border-[#10B981]/25 bg-[#10B981]/10"
          : "text-[#F59E0B] border-[#F59E0B]/25 bg-[#F59E0B]/10"
      }`}
      title={connected ? "Runtime connected" : "Runtime disconnected — demo mode"}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${connected ? "bg-[#10B981]" : "bg-[#F59E0B]"}`}
      />
      {connected ? "Connected" : "Demo mode"}
    </div>
  );
}

function IconButton({
  children,
  onClick,
  title,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title?: string;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="px-2.5 py-1 text-[11.5px] text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/5 rounded-[6px] transition-colors"
    >
      {children}
    </button>
  );
}
