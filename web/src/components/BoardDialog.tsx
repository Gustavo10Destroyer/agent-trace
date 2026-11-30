import { useState } from "react";
import type { BoardSummary } from "../types";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

const FIELD =
  "w-full rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-[13px] text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-blue-400/60 focus:bg-black/35";

export function BoardDialog({
  mode,
  board,
  onClose,
  onSubmit,
  onDelete,
}: {
  mode: "create" | "edit";
  board?: BoardSummary;
  onClose: () => void;
  onSubmit: (input: { name: string; description: string | null; lists?: string[] }) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [name, setName] = useState(board?.name ?? "");
  const [description, setDescription] = useState(board?.description ?? "");
  const [lists, setLists] = useState("A fazer, Em andamento, Concluído");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim() ? description.trim() : null,
        lists:
          mode === "create"
            ? lists
                .split(",")
                .map((item) => item.trim())
                .filter(Boolean)
            : undefined,
      });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "falha ao salvar quadro");
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!onDelete) return;
    if (!window.confirm(`Apagar o quadro "${board?.name}"? Os cards e listas serão removidos.`)) return;
    setSaving(true);
    try {
      await onDelete();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "falha ao apagar quadro");
      setSaving(false);
    }
  };

  return (
    <Modal
      title={mode === "create" ? "Novo quadro" : "Editar quadro"}
      subtitle={
        mode === "create"
          ? "O quadro fica disponível para você e para os agentes via MCP."
          : "Renomeie, descreva ou apague este quadro."
      }
      onClose={onClose}
      footer={
        <>
          {mode === "edit" && onDelete && (
            <button
              type="button"
              onClick={() => void remove()}
              className="mr-auto inline-flex items-center gap-1.5 rounded-lg border border-red-400/20 bg-red-400/5 px-3 py-2 text-xs font-medium text-red-300 transition hover:border-red-400/40 hover:bg-red-400/10"
            >
              <Icon name="trash" size={13} /> Apagar
            </button>
          )}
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
            {saving ? "Salvando…" : mode === "create" ? "Criar quadro" : "Salvar"}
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
            placeholder="Ex.: Planejamento do checkout"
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
            rows={3}
            maxLength={5000}
            placeholder="Objetivo do quadro, contexto ou critérios de conclusão."
            className={`${FIELD} resize-y leading-relaxed`}
          />
        </label>

        {mode === "create" && (
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
              Listas iniciais
            </span>
            <input
              value={lists}
              onChange={(event) => setLists(event.target.value)}
              className={FIELD}
            />
            <span className="mt-1.5 block text-[11px] text-slate-600">
              Separe por vírgulas. Você pode adicionar, renomear e mover listas depois.
            </span>
          </label>
        )}

        {error && <p className="rounded-lg border border-red-400/20 bg-red-400/5 px-3 py-2 text-xs text-red-300">{error}</p>}
      </div>
    </Modal>
  );
}
