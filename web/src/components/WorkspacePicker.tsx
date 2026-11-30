import { useEffect, useMemo, useState } from "react";
import type { WorkspacePath, WorkspaceSummary } from "../types";
import type { WorkspaceInput } from "../hooks/useTrace";
import { api } from "../lib/api";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

/** Sentinel used by the picker for rows without a workspace. */
export const NO_WORKSPACE = "__none__";

const FIELD =
  "w-full rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-[13px] text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-blue-400/60 focus:bg-black/35";

/**
 * Workspace selector. Timeline, agents, questions and boards are scoped to the
 * chosen workspace; the empty value means "all workspaces".
 */
export function WorkspacePicker({
  workspaces,
  value,
  hasUnassigned,
  canCreate,
  canUpdate,
  onSelect,
  onCreate,
  onUpdate,
  onSetPath,
}: {
  workspaces: WorkspaceSummary[];
  value: string | null;
  hasUnassigned: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  onSelect: (value: string | null) => void;
  onCreate: (input: WorkspaceInput) => Promise<WorkspaceSummary>;
  onUpdate: (workspaceId: string, patch: { name?: string; description?: string | null }) => Promise<WorkspaceSummary>;
  onSetPath: (workspaceId: string, path: string) => Promise<WorkspaceSummary>;
}) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState(false);

  const sorted = useMemo(() => workspaces.slice().sort((a, b) => a.name.localeCompare(b.name, "pt-BR")), [workspaces]);

  const active = useMemo(
    () =>
      value && value !== NO_WORKSPACE
        ? (workspaces.find((workspace) => workspace.name.toLowerCase() === value.toLowerCase()) ?? null)
        : null,
    [value, workspaces],
  );

  const close = () => {
    setDialogOpen(false);
    setEditing(false);
  };

  return (
    <div className="flex min-w-0 items-center gap-1">
      <label
        className="flex min-w-0 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[11px] text-slate-300"
        title="Timeline e quadros deste workspace"
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" />
        <span className="hidden text-slate-600 xl:inline">workspace</span>
        <select
          value={value ?? ""}
          onChange={(event) => onSelect(event.target.value || null)}
          className="max-w-[7.5rem] cursor-pointer appearance-none truncate bg-transparent pr-3 text-[11px] font-medium text-slate-300 outline-none sm:max-w-[11rem]"
          aria-label="Workspace"
        >
          <option value="" className="bg-[#0b111c] text-slate-200">
            Todos
          </option>
          {hasUnassigned && (
            <option value={NO_WORKSPACE} className="bg-[#0b111c] text-slate-200">
              Sem workspace
            </option>
          )}
          {sorted.map((workspace) => (
            <option key={workspace.id} value={workspace.name} className="bg-[#0b111c] text-slate-200">
              {workspace.name}
            </option>
          ))}
        </select>
        <Icon name="chevron" size={9} className="-ml-4 shrink-0 text-slate-500" />
      </label>

      {active && canUpdate && (
        <button
          type="button"
          onClick={() => {
            setEditing(true);
            setDialogOpen(true);
          }}
          className="rounded-lg p-1.5 text-slate-500 transition hover:bg-white/5 hover:text-slate-200"
          title="Editar workspace"
        >
          <Icon name="pencil" size={13} />
        </button>
      )}

      {canCreate && (
        <button
          type="button"
          onClick={() => {
            setEditing(false);
            setDialogOpen(true);
          }}
          className="rounded-lg p-1.5 text-slate-500 transition hover:bg-white/5 hover:text-slate-200"
          title="Novo workspace"
        >
          <Icon name="plus" size={14} />
        </button>
      )}

      {dialogOpen && (
        <WorkspaceDialog
          workspace={editing ? active : null}
          onClose={close}
          onSubmit={async (input) => {
            if (editing && active) {
              const updated = await onUpdate(active.id, {
                name: input.name,
                description: input.description,
              });
              if (input.path) await onSetPath(active.id, input.path);
              if (updated.name !== active.name) onSelect(updated.name);
              return;
            }
            const workspace = await onCreate(input);
            onSelect(workspace.name);
          }}
        />
      )}
    </div>
  );
}

function WorkspaceDialog({
  workspace,
  onClose,
  onSubmit,
}: {
  workspace: WorkspaceSummary | null;
  onClose: () => void;
  onSubmit: (input: WorkspaceInput) => Promise<void>;
}) {
  const editing = workspace !== null;
  const [name, setName] = useState(workspace?.name ?? "");
  const [description, setDescription] = useState(workspace?.description ?? "");
  const [path, setPath] = useState("");
  const [paths, setPaths] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!workspace) return;
    let cancelled = false;
    void api<{ paths: WorkspacePath[] }>(`/api/workspaces/${encodeURIComponent(workspace.id)}`)
      .then((data) => {
        if (!cancelled) setPaths(data.paths.map((item) => item.path));
      })
      .catch(() => {
        if (!cancelled) setPaths([]);
      });
    return () => {
      cancelled = true;
    };
  }, [workspace]);

  const submit = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim() ? description.trim() : null,
        path: path.trim() ? path.trim() : null,
      });
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : editing ? "falha ao editar workspace" : "falha ao criar workspace",
      );
      setSaving(false);
    }
  };

  return (
    <Modal
      title={editing ? "Editar workspace" : "Novo workspace"}
      subtitle={
        editing
          ? "Renomear move as sessões e os quadros; uma nova pasta passa a apontar para este workspace."
          : "Separa sessões, timeline e quadros. A pasta abaixo passa a apontar para ele."
      }
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-2 text-xs font-medium text-slate-400 transition hover:bg-white/5 hover:text-slate-200"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!name.trim() || saving}
            className="rounded-lg bg-blue-500 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-blue-500/20 transition hover:bg-blue-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? "Salvando…" : editing ? "Salvar" : "Criar workspace"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500">Nome</span>
          <input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void submit();
            }}
            maxLength={120}
            placeholder="Ex.: meu-projeto"
            className={FIELD}
          />
        </label>

        <label className="block">
          <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
            Descrição <span className="normal-case tracking-normal text-slate-600">(opcional)</span>
          </span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Do que trata este workspace."
            className={`${FIELD} resize-y leading-relaxed`}
          />
        </label>

        <label className="block">
          <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
            {editing ? "Nova pasta" : "Pasta"}{" "}
            <span className="normal-case tracking-normal text-slate-600">(opcional)</span>
          </span>
          <input
            value={path}
            onChange={(event) => setPath(event.target.value)}
            maxLength={1000}
            placeholder="/caminho/para/seu-projeto"
            className={FIELD}
          />
          <span className="mt-1.5 block text-[11px] text-slate-600">
            O agente que rodar nessa pasta entra neste workspace automaticamente.
          </span>
        </label>

        {editing && paths.length > 0 && (
          <div>
            <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
              Pastas associadas
            </span>
            <ul className="space-y-1">
              {paths.map((item) => (
                <li
                  key={item}
                  className="truncate rounded-md border border-white/[0.06] bg-black/20 px-2 py-1.5 font-mono text-[11px] text-slate-400"
                  title={item}
                >
                  {item}
                </li>
              ))}
            </ul>
          </div>
        )}

        {error && (
          <p className="rounded-lg border border-red-400/20 bg-red-400/5 px-3 py-2 text-xs text-red-300">{error}</p>
        )}
      </div>
    </Modal>
  );
}
