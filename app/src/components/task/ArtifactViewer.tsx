import { useEffect, useState } from "react";
import { useAppStore } from "../../store/appStore";
import { Button, Markdown, Modal, Pill } from "../primitives";

export function ArtifactViewer() {
  const artifactId = useAppStore((s) => s.ui.activeArtifactId);
  const taskId = useAppStore((s) => s.ui.activeTaskId);
  const task = useAppStore((s) => (taskId ? s.tasks[taskId] : undefined));
  const setActiveArtifact = useAppStore((s) => s.setActiveArtifact);
  const updateArtifact = useAppStore((s) => s.updateArtifact);

  const artifact = artifactId && task ? task.artifacts.find((a) => a.id === artifactId) : undefined;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  useEffect(() => {
    if (artifact) {
      setDraft(artifact.content ?? artifact.preview ?? "");
      setEditing(false);
    }
  }, [artifact?.id]); // eslint-disable-line

  if (!artifact || !taskId) return null;

  const close = () => setActiveArtifact(undefined);
  const save = () => {
    updateArtifact(taskId, artifact.id, { content: draft });
    setEditing(false);
  };

  const isMarkdown =
    artifact.kind === "markdown" ||
    artifact.name.endsWith(".md") ||
    artifact.name.endsWith(".mdx");
  const body = editing ? draft : artifact.content ?? artifact.preview ?? "";

  return (
    <Modal onClose={close} width={920}>
      <div className="px-6 py-4 border-b border-white/[0.06] flex items-center justify-between gap-3">
        <div className="min-w-0 flex items-center gap-3">
          <div className="text-[14px] font-semibold text-[#F1F5F9] truncate">{artifact.name}</div>
          <Pill tone="violet">{artifact.kind}</Pill>
          {artifact.path && (
            <span className="text-[11px] text-[#64748B] font-code truncate">{artifact.path}</span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {editing ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button size="sm" variant="primary" onClick={save}>
                Save
              </Button>
            </>
          ) : (
            <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
              Edit
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={close}>
            Close
          </Button>
        </div>
      </div>
      <div className="max-h-[72vh] overflow-y-auto">
        {editing ? (
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            spellCheck={false}
            className="w-full min-h-[60vh] font-code text-[13px] leading-[1.65] text-[#E2E8F0] bg-[#05050A] outline-none resize-none px-6 py-5"
          />
        ) : isMarkdown ? (
          <div className="px-8 py-6">
            <Markdown source={body} />
          </div>
        ) : artifact.kind === "diff" ? (
          <DiffView text={body} />
        ) : (
          <pre className="font-code text-[12.5px] leading-[1.6] text-[#CBD5E1] whitespace-pre-wrap px-6 py-5 bg-[#05050A]">
            {body}
          </pre>
        )}
      </div>
    </Modal>
  );
}

function DiffView({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <pre className="font-code text-[12.5px] leading-[1.6] bg-[#05050A] px-4 py-4 whitespace-pre">
      {lines.map((l, i) => {
        const color = l.startsWith("+")
          ? "text-emerald-300 bg-emerald-500/[0.06]"
          : l.startsWith("-")
            ? "text-rose-300 bg-rose-500/[0.06]"
            : "text-[#94A3B8]";
        return (
          <div key={i} className={`px-2 ${color}`}>
            {l || " "}
          </div>
        );
      })}
    </pre>
  );
}
