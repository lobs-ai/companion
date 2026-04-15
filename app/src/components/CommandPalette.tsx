import { useMemo, useState } from "react";
import { useAppStore } from "../store/appStore";
import { Modal } from "./primitives";

interface Props {
  onClose: () => void;
}

interface Command {
  id: string;
  label: string;
  hint?: string;
  group: string;
  run: () => void;
}

export function CommandPalette({ onClose }: Props) {
  const store = useAppStore();
  const {
    projects,
    tasks,
    openHome,
    openProject,
    openTask,
    setShowSettings,
    setShowAbout,
    setShowRoutineEditor,
    setShowNewTaskModal,
    toggleLeftRail,
    toggleArtifactsSidebar,
  } = store;

  const [q, setQ] = useState("");
  const [selected, setSelected] = useState(0);

  const commands = useMemo<Command[]>(() => {
    const close = onClose;
    const base: Command[] = [
      {
        id: "new-task",
        label: "New task",
        hint: "⌘N",
        group: "Actions",
        run: () => {
          setShowNewTaskModal(true);
          close();
        },
      },
      {
        id: "new-routine",
        label: "New routine",
        group: "Actions",
        run: () => {
          setShowRoutineEditor(true);
          close();
        },
      },
      {
        id: "home",
        label: "Go to Home",
        group: "Navigate",
        run: () => {
          openHome();
          close();
        },
      },
      {
        id: "settings",
        label: "Open settings",
        hint: "⌘,",
        group: "Actions",
        run: () => {
          setShowSettings(true);
          close();
        },
      },
      {
        id: "about",
        label: "About Lobs Companion",
        group: "Actions",
        run: () => {
          setShowAbout(true);
          close();
        },
      },
      {
        id: "toggle-rail",
        label: "Toggle project rail",
        hint: "⌘B",
        group: "View",
        run: () => {
          toggleLeftRail();
          close();
        },
      },
      {
        id: "toggle-artifacts",
        label: "Toggle artifacts sidebar",
        hint: "⌘J",
        group: "View",
        run: () => {
          toggleArtifactsSidebar();
          close();
        },
      },
    ];
    const projectCmds: Command[] = Object.values(projects).map((p) => ({
      id: `project-${p.id}`,
      label: `Switch to ${p.name}`,
      group: "Projects",
      run: () => {
        openProject(p.id);
        close();
      },
    }));
    const taskCmds: Command[] = Object.values(tasks)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 8)
      .map((t) => ({
        id: `task-${t.id}`,
        label: `Open task · ${t.title}`,
        group: "Tasks",
        run: () => {
          openTask(t.id);
          close();
        },
      }));
    return [...base, ...projectCmds, ...taskCmds];
  }, [projects, tasks, openHome, openProject, openTask, setShowSettings, setShowAbout, setShowRoutineEditor, setShowNewTaskModal, toggleLeftRail, toggleArtifactsSidebar, onClose]);

  const filtered = q
    ? commands.filter((c) => c.label.toLowerCase().includes(q.toLowerCase()))
    : commands;

  const grouped = filtered.reduce<Record<string, Command[]>>((acc, c) => {
    (acc[c.group] ||= []).push(c);
    return acc;
  }, {});

  const flat = Object.values(grouped).flat();
  const safeSelected = Math.min(selected, Math.max(0, flat.length - 1));

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((i) => Math.min(i + 1, flat.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      flat[safeSelected]?.run();
    }
  };

  return (
    <Modal onClose={onClose} width={560} align="top">
      <div className="border-b border-white/[0.08]">
        <input
          type="text"
          autoFocus
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSelected(0);
          }}
          onKeyDown={onKey}
          placeholder="Search commands, projects, tasks..."
          className="w-full px-5 py-4 bg-transparent text-[14px] text-[#F1F5F9] placeholder-[#475569] outline-none"
        />
      </div>
      <div className="max-h-[440px] overflow-y-auto py-2">
        {Object.entries(grouped).map(([group, items]) => (
          <div key={group} className="pb-1">
            <div className="px-4 py-1.5 text-[10px] uppercase tracking-wider text-[#475569]">
              {group}
            </div>
            {items.map((c) => {
              const idx = flat.indexOf(c);
              const active = idx === safeSelected;
              return (
                <div
                  key={c.id}
                  onClick={c.run}
                  onMouseEnter={() => setSelected(idx)}
                  className={`flex items-center justify-between px-4 py-2 cursor-pointer ${
                    active ? "bg-[#6366F1]/15" : "hover:bg-white/5"
                  }`}
                >
                  <span className="text-[13px] text-[#F1F5F9]">{c.label}</span>
                  {c.hint && (
                    <span className="text-[11px] text-[#475569] font-code">{c.hint}</span>
                  )}
                </div>
              );
            })}
          </div>
        ))}
        {flat.length === 0 && (
          <div className="px-4 py-8 text-center text-[12px] text-[#64748B]">No matches.</div>
        )}
      </div>
    </Modal>
  );
}
