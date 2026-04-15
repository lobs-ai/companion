interface Props {
  onClose: () => void;
}

export function AboutView({ onClose }: Props) {
  return (
    <div 
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50"
      onClick={onClose}
    >
      <div 
        className="glass rounded-2xl w-[300px] h-[350px] flex flex-col items-center justify-center p-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-6xl mb-4">🐾</div>
        <h2 className="text-xl font-bold text-[#F1F5F9] mb-2">Companion</h2>
        <p className="text-sm text-[#64748B] mb-4">Version 0.1.0</p>
        <p className="text-sm text-[#334155] text-center mb-6">
          A personal AI collaborator for macOS
        </p>
        <button 
          onClick={onClose}
          className="px-6 py-2 bg-[#6366F1] text-white rounded-lg text-sm"
        >
          Close
        </button>
      </div>
    </div>
  );
}