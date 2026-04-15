import type { Project } from "../../types";

export function FilesTab({ project }: { project: Project }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="text-[12px] text-[#64748B]">
        Files Claude reads automatically for context. Edit <span className="font-code text-[#A5B4FC]">AGENTS.md</span> in
        Instructions to steer the defaults.
      </div>
      <div className="rounded-[12px] border border-white/[0.08] overflow-hidden">
        <div className="px-5 py-3 text-[11px] uppercase tracking-wide text-[#475569] border-b border-white/[0.06] bg-white/[0.02]">
          Watched files
        </div>
        {project.filesWatched.length === 0 ? (
          <div className="px-5 py-8 text-[13px] text-[#64748B]">
            No watched files configured.
          </div>
        ) : (
          project.filesWatched.map((f) => (
            <div
              key={f}
              className="flex items-center gap-3 px-5 py-3 border-b border-white/[0.04] last:border-0 hover:bg-white/[0.02]"
            >
              <FileIcon />
              <span className="font-code text-[12px] text-[#94A3B8] flex-1 truncate">{f}</span>
              <span className="text-[10px] text-[#475569] font-code">{project.rootPath}/{f}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function FileIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-[#64748B]">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
    </svg>
  );
}
