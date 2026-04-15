import { useAppStore } from "../../store/appStore";
import type { Artifact, Task } from "../../types";
import { relativeTime } from "../../lib/format";
import { Pill } from "../primitives";

export function ArtifactsSidebar({ task }: { task: Task }) {
  const artifacts = task.artifacts;

  return (
    <aside className="w-[360px] shrink-0 h-full border-l border-white/[0.06] bg-[#0A0A0F] flex flex-col">
      <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
        <div className="text-[12px] font-semibold text-[#F1F5F9] uppercase tracking-wide">Artifacts</div>
        <span className="text-[11px] text-[#475569]">{artifacts.length}</span>
      </div>
      <div className="flex-1 overflow-y-auto">
        {artifacts.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <div className="text-[12px] text-[#64748B]">No artifacts yet.</div>
            <div className="text-[11px] text-[#475569] mt-1">
              Files, diffs, and deliverables produced by this task will appear here.
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 p-4">
            {artifacts.map((a) => (
              <ArtifactCard key={a.id} artifact={a} />
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}

function ArtifactCard({ artifact }: { artifact: Artifact }) {
  const setActiveArtifact = useAppStore((s) => s.setActiveArtifact);
  const toneMap: Record<Artifact["kind"], "indigo" | "violet" | "emerald" | "amber" | "neutral"> = {
    diff: "violet",
    file: "indigo",
    markdown: "emerald",
    image: "amber",
    link: "neutral",
  };

  return (
    <div
      onClick={() => setActiveArtifact(artifact.id)}
      className="rounded-[10px] border border-white/[0.08] bg-white/[0.03] p-4 hover:bg-white/[0.05] transition-colors cursor-pointer">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="text-[12px] font-medium text-[#F1F5F9] truncate">{artifact.name}</div>
        <Pill tone={toneMap[artifact.kind]}>{artifact.kind}</Pill>
      </div>
      {artifact.preview && (
        <pre className="text-[10.5px] text-[#94A3B8] font-code bg-black/30 border border-white/[0.04] rounded-[6px] px-2 py-1.5 overflow-hidden line-clamp-5 whitespace-pre">
          {artifact.preview}
        </pre>
      )}
      <div className="text-[10px] text-[#475569] mt-1.5">{relativeTime(artifact.createdAt)}</div>
    </div>
  );
}
