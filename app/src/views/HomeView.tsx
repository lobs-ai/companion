import { useAppStore } from "../store/appStore";
import { TaskPromptInput } from "../components/home/TaskPromptInput";
import { TaskCard } from "../components/home/TaskCard";
import { ProjectCard } from "../components/home/ProjectCard";
import { RoutineRow } from "../components/home/RoutineRow";
import { Button } from "../components/primitives";

export function HomeView() {
  const projects = useAppStore((s) => s.projects);
  const tasks = useAppStore((s) => s.tasks);
  const routines = useAppStore((s) => s.routines);
  const setShowRoutineEditor = useAppStore((s) => s.setShowRoutineEditor);

  const taskList = Object.values(tasks).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
  const active = taskList.filter(
    (t) => t.status === "running" || t.status === "awaiting_approval" || t.status === "planning" || t.status === "paused"
  );
  const recent = taskList.filter((t) => !active.includes(t)).slice(0, 6);
  const projectList = Object.values(projects).sort(
    (a, b) => new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime()
  );
  const routineList = Object.values(routines)
    .filter((r) => r.enabled)
    .sort((a, b) => {
      const an = a.nextRunAt ? new Date(a.nextRunAt).getTime() : Infinity;
      const bn = b.nextRunAt ? new Date(b.nextRunAt).getTime() : Infinity;
      return an - bn;
    });

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden w-full flex justify-center">
      <div className="w-full max-w-[960px] px-12 py-16 flex flex-col gap-16">
        {/* Hero — centered block */}
        <section className="flex flex-col items-center gap-6 pt-10 pb-6 text-center">
          <div className="text-[11px] uppercase tracking-[0.22em] text-[#475569] font-medium">
            Lobs Companion
          </div>
          <h1 className="text-[36px] font-semibold text-[#F1F5F9] leading-tight tracking-tight">
            What should we work on?
          </h1>
          <p className="text-[14px] text-[#64748B] max-w-md">
            Describe a deliverable. Claude plans, you approve, it runs.
          </p>
          <div className="w-full max-w-[680px] mt-4">
            <TaskPromptInput />
          </div>
        </section>

        {active.length > 0 && (
          <Section title="Active" subtitle={`${active.length} in progress`}>
            <Grid>
              {active.map((t) => (
                <TaskCard key={t.id} task={t} />
              ))}
            </Grid>
          </Section>
        )}

        {recent.length > 0 && (
          <Section title="Recent">
            <Grid>
              {recent.map((t) => (
                <TaskCard key={t.id} task={t} />
              ))}
            </Grid>
          </Section>
        )}

        <Section title="Projects">
          <Grid cols={3}>
            {projectList.map((p) => (
              <ProjectCard key={p.id} project={p} />
            ))}
          </Grid>
        </Section>

        <Section
          title="Routines"
          action={
            <Button size="md" variant="secondary" onClick={() => setShowRoutineEditor(true)}>
              + New routine
            </Button>
          }
        >
          <div className="flex flex-col gap-2">
            {routineList.length === 0 && (
              <div className="text-[13px] text-[#64748B] px-4 py-8 border border-dashed border-white/10 rounded-[12px] text-center">
                No routines yet. Schedule a recurring task for Claude to work on automatically.
              </div>
            )}
            {routineList.map((r) => (
              <RoutineRow key={r.id} routine={r} />
            ))}
          </div>
        </Section>

        <div className="h-16" />
      </div>
    </div>
  );
}

function Section({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <div className="text-[15px] font-semibold text-[#F1F5F9]">{title}</div>
          {subtitle && <div className="text-[12px] text-[#64748B] mt-1">{subtitle}</div>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Grid({ children, cols = 2 }: { children: React.ReactNode; cols?: 2 | 3 }) {
  return (
    <div
      className="grid gap-4"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {children}
    </div>
  );
}
