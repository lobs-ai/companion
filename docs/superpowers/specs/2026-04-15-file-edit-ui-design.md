# File-Edit UI Design Spec

**Date:** 2026-04-15
**Status:** Draft
**Scope:** Frontend diff viewer, changed-files panel, per-edit approve/reject flow inside the task view.

## 1. Current UI State

The app shell (`app/src/App.tsx`) is a single dark-glass surface with a `TopBar` plus three view modes (`home`, `project`, `task`) rendered by `HomeView`, `ProjectView`, `TaskView`. The task view is the relevant surface here.

Task-view sub-components live in `app/src/components/task/`:
- `ActivityStream.tsx` — linear feed of `ActivityEvent`s, including `file_edit` kind.
- `ApprovalCard.tsx` — generic approve/reject card driven by the task's `approvals[]`.
- `ArtifactsSidebar.tsx` / `ArtifactViewer.tsx` — right-side panel; `Artifact` already has a `kind: "diff"` branch but only renders a string `preview`.
- `PlanBlock.tsx`, `ChatThread.tsx` — plan and chat.

State lives in `app/src/store/appStore.ts` (Zustand). Tasks carry `activity`, `approvals`, `artifacts`, `toolCalls`. `requestToolApproval` and `resolveApproval` already exist and route through the bridge (`bridge.resolveApproval`). There is no first-class notion of a "file edit" distinct from a generic tool-call approval, and diff payloads are never transmitted — only a preview string.

The runtime (`packages/app-runtime/src/bridge-protocol.ts`) classifies `write`/`edit`/`delete` as requiring confirmation but the payload shape for file edits is not currently surfaced to the UI. File-mutating tools are `packages/tools/src/edit.ts` and `write.ts`.

## 2. Feature Scope

1. **Changed-files panel.** A new task-scoped left-of-artifacts panel (or tab within the artifacts sidebar) listing every pending or applied file change in the current task: path, status chip (`pending | applied | rejected | reverted`), +/- line counts, op kind (`write` | `edit` | `delete`).
2. **Diff viewer.** Clicking a row opens a full-width diff surface. Side-by-side by default on ≥1280 px, inline on narrower widths, toggleable via a segmented control. For `write` on a new file, show "new file" with the full buffer as additions; for `delete`, show the full buffer as deletions.
3. **Per-edit approve / reject.** Each pending edit gets inline "Approve" and "Reject" buttons in both the list row and the diff header. A batch "Approve all pending" button sits at the panel header; confirms via a lightweight modal when count > 5.
4. **Undo (revert applied).** Applied edits show a "Revert" action that sends a revert request to the runtime (uses the stored `before` snapshot). Out-of-scope: conflict resolution if the file changed on disk — for v1 we warn and block revert.
5. **Op kinds.** `write` vs `edit` vs `delete` share the same data model but render differently (header label, empty-before for new files, empty-after for deletes).

## 3. Data Model (appStore.ts additions)

```ts
type FileEditStatus = "pending" | "applied" | "rejected" | "reverted";
type FileEditKind = "write" | "edit" | "delete";

interface FileEdit {
  id: string;                // stable; equals toolUseId from runtime
  taskId: string;
  path: string;              // project-relative
  kind: FileEditKind;
  before: string | null;     // null for new-file writes
  after: string | null;      // null for deletes
  status: FileEditStatus;
  approvalId?: string;       // link to Approval if gated
  createdAt: string;
  resolvedAt?: string;
  error?: string;
}
```

Stored as `Task.fileEdits: Record<string, FileEdit>` keyed by id, plus `Task.fileEditOrder: string[]` for deterministic panel ordering. Selector `selectPendingEdits(taskId)` feeds the panel badge count.

New actions: `upsertFileEdit`, `setFileEditStatus`, `approveFileEdit(id)`, `rejectFileEdit(id)`, `approveAllFileEdits(taskId)`, `revertFileEdit(id)`. Each dispatches the corresponding bridge call, then optimistically updates status.

## 4. Bridge Events Consumed

Extends `NodeToSwiftMessage` in `packages/app-runtime/src/bridge-protocol.ts`:
- `tool-call-pending-approval` — when `edit` / `write` / `delete` is classified as gated. Params include `toolUseId`, `path`, `kind`, `before`, `after`. The bootstrap handler calls `upsertFileEdit({ status: "pending" })` and creates the linked `Approval`.
- `tool-applied` — params `{ toolUseId, path, before, after }`. Sets status `applied`. Also fired for auto-approved (non-gated) writes so the panel still shows them.
- `tool-rejected` — params `{ toolUseId, reason? }`. Sets status `rejected`.
- `tool-reverted` — params `{ toolUseId }`. Sets status `reverted`.

Outbound: reuse `bridge.resolveApproval(taskId, approvalId, approved)` for gated edits; add `bridge.revertFileEdit(taskId, editId)` for revert.

Spec #1 (tool wiring) owns the runtime side of emitting these events; this spec only defines the shape consumed.

## 5. Interaction Flow

1. Runtime classifies a `write`/`edit`/`delete` tool call. If gated, emits `tool-call-pending-approval` with diff payload.
2. Store creates a `FileEdit` (pending) and an `Approval`. Task status transitions to `awaiting_approval`. A badge appears on the Changed Files tab; the activity stream gets a `file_edit` event linking to the edit id.
3. User opens the Changed Files panel, clicks the row. Diff viewer opens in the main task pane (replacing or overlaying chat). Header shows path, op kind, +/- counts, and Approve / Reject buttons.
4. On Approve: optimistic status `applied`, bridge call fires. Runtime applies file write, then emits `tool-applied` confirming. On failure, status reverts and an inline error surfaces in the row.
5. On Reject: status `rejected`, bridge call fires, runtime drops the pending write. The panel row is struck-through but remains visible for history.
6. On Approve-all: iterate pending edits, dispatch individually (so runtime can fail granularly). Show a progress toast.
7. Applied edits gain a "Revert" action. Revert re-emits as a new inverse edit for audit (`before`/`after` swapped), so history is append-only.

## 6. Aesthetic & Library Choice

**Aesthetic.** Match existing dark glass: background `#0A0A0F`, panels `bg-white/[0.03]` with `border-white/10`, accents `#6366F1` (indigo) for primary actions and `#10B981` (emerald) for applied/success, `#F43F5E` for rejected/destructive, `#F59E0B` for pending. Row typography 12.5 px, monospace for paths. Diff gutters use `bg-emerald-500/8` and `bg-rose-500/8` for add/remove lines, matching the existing blurred ambient color palette.

**Library choice: custom renderer built on `diff` (jsdiff) for patch computation, with bespoke React components for display.**

Considered:
- **Monaco diff editor** — highest-fidelity, but 2+ MB bundle, heavy theming work to match dark glass, overkill for read-only per-edit review.
- **diff2html** — renders fine but ships its own CSS that fights our Tailwind/utility system and is awkward to restyle.
- **react-diff-viewer-continued** — lightweight, but last release has stale deps and limited theming hooks.
- **Custom on top of `diff`** (chosen) — `diff.diffLines` gives us hunks; we render them with Tailwind classes already in the design system. Bundle cost ~15 KB, full visual control, trivially supports inline/side-by-side toggle, and the same primitive powers the activity-stream inline diff preview.

Syntax highlighting is optional v1; if added, use Shiki with a pre-bundled dark theme (loaded lazily) so cold-path cost stays near zero.

## 7. Out of Scope

- Approval policy / auto-approve rules (owned by spec #4).
- Runtime tool wiring, diff-payload capture in `edit.ts` / `write.ts`, and revert execution (owned by spec #1).
- Conflict detection when the on-disk file has drifted since `before` was captured.
- Multi-file atomic transactions ("approve these 3 as one unit").
- Binary file diffs and images.
