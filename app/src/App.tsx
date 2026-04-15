import { useEffect } from "react";
import { useAppStore } from "./store/appStore";
import { HomeView } from "./views/HomeView";
import { ProjectView } from "./views/ProjectView";
import { TaskView } from "./views/TaskView";
import { RoutineEditor } from "./views/RoutineEditor";
import { NewTaskModal } from "./views/NewTaskModal";
import { NewProjectModal } from "./views/NewProjectModal";
import { CommandPalette } from "./components/CommandPalette";
import { SettingsView } from "./components/SettingsView";
import { AboutView } from "./components/AboutView";
import { TopBar } from "./components/TopBar";

export default function App() {
  const view = useAppStore((s) => s.ui.view);
  const showCommandPalette = useAppStore((s) => s.ui.showCommandPalette);
  const showSettings = useAppStore((s) => s.ui.showSettings);
  const showAbout = useAppStore((s) => s.ui.showAbout);
  const setShowCommandPalette = useAppStore((s) => s.setShowCommandPalette);
  const setShowSettings = useAppStore((s) => s.setShowSettings);
  const setShowAbout = useAppStore((s) => s.setShowAbout);
  const setShowNewTaskModal = useAppStore((s) => s.setShowNewTaskModal);
  const setShowNewProjectModal = useAppStore((s) => s.setShowNewProjectModal);
  const setShowRoutineEditor = useAppStore((s) => s.setShowRoutineEditor);
  const toggleArtifactsSidebar = useAppStore((s) => s.toggleArtifactsSidebar);
  const openHome = useAppStore((s) => s.openHome);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const inField =
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable;

      if (e.metaKey || e.ctrlKey) {
        switch (e.key.toLowerCase()) {
          case "k":
            e.preventDefault();
            setShowCommandPalette(true);
            return;
          case ",":
            e.preventDefault();
            setShowSettings(true);
            return;
          case "n":
            e.preventDefault();
            setShowNewTaskModal(true);
            return;
          case "j":
            // Only toggle artifacts sidebar when a task is open.
            if (useAppStore.getState().ui.view === "task") {
              e.preventDefault();
              toggleArtifactsSidebar();
            }
            return;
          case "h":
            e.preventDefault();
            openHome();
            return;
        }
      }

      if (e.key === "Escape" && !inField) {
        setShowCommandPalette(false);
        setShowSettings(false);
        setShowAbout(false);
        setShowRoutineEditor(false);
        setShowNewTaskModal(false);
        setShowNewProjectModal(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    setShowCommandPalette,
    setShowSettings,
    setShowAbout,
    setShowNewTaskModal,
    setShowNewProjectModal,
    setShowRoutineEditor,
    toggleArtifactsSidebar,
    openHome,
  ]);

  return (
    <div className="flex flex-col flex-1 min-w-0 min-h-0 bg-[#0A0A0F] text-[#F1F5F9] relative">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute -top-40 -left-40 w-[520px] h-[520px] rounded-full bg-[#6366F1] opacity-[0.08] blur-[120px]" />
        <div className="absolute bottom-[-200px] right-[-120px] w-[460px] h-[460px] rounded-full bg-[#10B981] opacity-[0.05] blur-[140px]" />
      </div>

      <TopBar />

      <div className="relative flex-1 flex flex-col overflow-hidden min-w-0 min-h-0">
        {view === "home" && <HomeView />}
        {view === "project" && <ProjectView />}
        {view === "task" && <TaskView />}
      </div>

      {showCommandPalette && (
        <CommandPalette onClose={() => setShowCommandPalette(false)} />
      )}
      {showSettings && <SettingsView onClose={() => setShowSettings(false)} />}
      {showAbout && <AboutView onClose={() => setShowAbout(false)} />}
      <RoutineEditor />
      <NewTaskModal />
      <NewProjectModal />
    </div>
  );
}
