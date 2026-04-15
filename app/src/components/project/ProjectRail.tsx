import { useAppStore } from "../../store/appStore";

export function ProjectRail() {
  const projects = useAppStore((s) => s.projects);
  const activeId = useAppStore((s) => s.ui.activeProjectId);
  const collapsed = useAppStore((s) => s.ui.leftRailCollapsed);
  const toggle = useAppStore((s) => s.toggleLeftRail);
  const openProject = useAppStore((s) => s.openProject);
  const openHome = useAppStore((s) => s.openHome);
  const tasks = useAppStore((s) => s.tasks);

  const list = Object.values(projects).sort(
    (a, b) => new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime()
  );

  if (collapsed) {
    return (
      <div className="w-11 shrink-0 border-r border-white/[0.06] bg-[#07070C] flex flex-col items-center py-3 gap-2">
        <button
          onClick={toggle}
          className="w-7 h-7 rounded-[6px] hover:bg-white/5 text-[#64748B] hover:text-[#F1F5F9] flex items-center justify-center"
          title="Expand"
        >
          ›
        </button>
        <div className="flex-1 flex flex-col gap-1.5 mt-2">
          {list.map((p) => (
            <button
              key={p.id}
              onClick={() => openProject(p.id)}
              title={p.name}
              className={`w-7 h-7 rounded-[6px] flex items-center justify-center text-[11px] font-semibold ${
                activeId === p.id ? "ring-2 ring-[#6366F1]" : ""
              }`}
              style={{
                background: `${p.color ?? "#6366F1"}22`,
                color: p.color ?? "#6366F1",
                border: `1px solid ${p.color ?? "#6366F1"}55`,
              }}
            >
              {p.name.slice(0, 1).toUpperCase()}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="w-[240px] shrink-0 border-r border-white/[0.06] bg-[#07070C] flex flex-col">
      <div className="px-4 py-3.5 flex items-center justify-between border-b border-white/[0.06]">
        <button
          onClick={openHome}
          className="text-[12px] text-[#64748B] hover:text-[#F1F5F9] transition-colors"
        >
          ← Home
        </button>
        <button
          onClick={toggle}
          className="w-6 h-6 rounded hover:bg-white/5 text-[#64748B] hover:text-[#F1F5F9] flex items-center justify-center text-[11px]"
          title="Collapse"
        >
          ‹
        </button>
      </div>
      <div className="px-4 py-3 text-[10.5px] uppercase tracking-wider text-[#475569] font-medium">Projects</div>
      <div className="flex-1 overflow-y-auto px-2.5 pb-3 flex flex-col gap-1">
        {list.map((p) => {
          const activeTasks = Object.values(tasks).filter(
            (t) =>
              t.projectId === p.id &&
              (t.status === "running" || t.status === "awaiting_approval" || t.status === "planning")
          ).length;
          const isActive = activeId === p.id;
          return (
            <button
              key={p.id}
              onClick={() => openProject(p.id)}
              className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-[8px] text-left transition-colors ${
                isActive ? "bg-white/[0.07]" : "hover:bg-white/[0.04]"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ background: p.color ?? "#6366F1" }}
                />
                <span
                  className={`text-[12.5px] truncate ${
                    isActive ? "text-[#F1F5F9]" : "text-[#94A3B8]"
                  }`}
                >
                  {p.name}
                </span>
              </div>
              {activeTasks > 0 && (
                <span className="text-[10px] text-[#A5B4FC] bg-[#6366F1]/15 border border-[#6366F1]/25 rounded-full px-1.5 shrink-0">
                  {activeTasks}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
