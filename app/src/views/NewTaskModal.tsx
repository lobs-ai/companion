import { useAppStore } from "../store/appStore";
import { Modal } from "../components/primitives";
import { TaskPromptInput } from "../components/home/TaskPromptInput";

export function NewTaskModal() {
  const show = useAppStore((s) => s.ui.showNewTaskModal);
  const setShow = useAppStore((s) => s.setShowNewTaskModal);

  if (!show) return null;

  return (
    <Modal onClose={() => setShow(false)} width={720} align="top">
      <div className="p-6">
        <div className="text-[11px] uppercase tracking-[0.18em] text-[#475569] mb-3">New task</div>
        <TaskPromptInput onSubmitted={() => setShow(false)} />
      </div>
    </Modal>
  );
}
