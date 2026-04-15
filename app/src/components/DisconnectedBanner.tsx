import { useAppStore } from "../store/appStore";

export function DisconnectedBanner() {
  const { isConnected } = useAppStore();

  if (isConnected) return null;

  return (
    <div className="fixed bottom-20 left-1/2 -translate-x-1/2 glass rounded-xl px-6 py-3 flex items-center gap-4 shadow-xl">
      <span className="text-[#F59E0B]">⚡</span>
      <span className="text-sm text-[#F1F5F9]">Disconnected from runtime</span>
      <button className="px-4 py-1 bg-[#6366F1] text-white rounded-lg text-sm">
        Reconnect
      </button>
    </div>
  );
}