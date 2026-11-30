import { useState } from "react";
import type { Agent, BoardList, Card } from "../types";
import { parseLabels } from "../lib/kanban";
import { Avatar } from "./Bits";
import { Icon } from "./Icon";
import { Markdown } from "./Markdown";
import { Modal } from "./Modal";

const FIELD =
  "w-full rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-[13px] text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-blue-400/60 focus:bg-black/35";

function person(agentsById: Map<string, Agent>, id: string | null): Agent | null {
  return id ? (agentsById.get(id) ?? null) : null;
}

function dateLabel(value: number): string {
  return new Date(value).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function CardDialog({
  card,
  lists,
  agentsById,
  onClose,
  onSave,
  onDelete,
  onArchive,
  canEdit = true,
  canDelete = true,
  canArchive = false,
}: {
  card: Card;
  lists: BoardList[];
  agentsById: Map<string, Agent>;
  onClose: () => void;
  onSave: (patch: {
    title: string;
    description: string | null;
    labels: string[];
    assignee: string | null;
    done: boolean;
    list_id?: string;
    position?: number;
  }) => Promise<void>;
  onDelete: () => Promise<void>;
  onArchive?: () => Promise<void>;
  canEdit?: boolean;
  canDelete?: boolean;
  canArchive?: boolean;
}) {
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description ?? "");
  const [labels, setLabels] = useState(card.labels.join(", "));
  const [assignee, setAssignee] = useState(card.assignee ?? "");
  const [done, setDone] = useState(card.done);
  const [listId, setListId] = useState(card.list_id);
  const [position, setPosition] = useState("");
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const creator = person(agentsById, card.created_by);
  const updater = person(agentsById, card.updated_by);

  const submit = async () => {
    if (!canEdit || !title.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const listChanged = listId !== card.list_id;
      const positionValue = position.trim() === "" ? undefined : Math.max(0, Math.trunc(Number(position)));
      await onSave({
        title: title.trim(),
        description: description.trim() ? description.trim() : null,
        labels: parseLabels(labels),
        assignee: assignee.trim() ? assignee.trim() : null,
        done,
        ...(listChanged ? { list_id: listId } : {}),
        ...(positionValue !== undefined && !Number.isNaN(positionValue) ? { position: positionValue } : {}),
      });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "falha ao salvar card");
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!canDelete) return;
    if (!window.confirm(`Apagar o card "${card.title}"?`)) return;
    setSaving(true);
    try {
      await onDelete();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "falha ao apagar card");
      setSaving(false);
    }
  };

  const archive = async () => {
    if (!canArchive || !onArchive) return;
    if (
      !window.confirm(
        `Arquivar o card "${card.title}"?\n\nEle sai do quadro e vai para Arquivados; dá para restaurar depois.`,
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      await onArchive();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "falha ao arquivar card");
      setSaving(false);
    }
  };

  return (
    <Modal
      title={canEdit ? "Editar card" : "Ver card"}
      subtitle={`criado em ${dateLabel(card.created_at)}`}
      onClose={onClose}
      wide
      footer={
        <>
          {canArchive && onArchive && (
            <button
              type="button"
              onClick={() => void archive()}
              className="mr-auto inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-white/20 hover:bg-white/[0.07]"
            >
              <Icon name="archive" size={13} /> Arquivar
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={() => void remove()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-400/20 bg-red-400/5 px-3 py-2 text-xs font-medium text-red-300 transition hover:border-red-400/40 hover:bg-red-400/10"
            >
              <Icon name="trash" size={13} /> Apagar
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-2 text-xs font-medium text-slate-400 transition hover:bg-white/5 hover:text-slate-200"
          >
            {canEdit ? "Cancelar" : "Fechar"}
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => void submit()}
              disabled={!title.trim() || saving}
              className="rounded-lg bg-blue-500 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-blue-500/20 transition hover:bg-blue-400 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {saving ? "Salvando…" : "Salvar"}
            </button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500">Título</span>
          <input
            autoFocus
            disabled={!canEdit}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={240}
            className={FIELD}
          />
        </label>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Descrição</span>
            <button
              type="button"
              onClick={() => setPreview((value) => !value)}
              className={`rounded-md px-2 py-1 text-[10px] font-medium transition ${
                preview ? "bg-white/[0.08] text-slate-200" : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {preview ? "editar" : "prévia markdown"}
            </button>
          </div>
          {preview ? (
            <div className="min-h-28 rounded-lg border border-white/10 bg-black/20 px-3 py-2">
              {description.trim() ? (
                <Markdown>{description}</Markdown>
              ) : (
                <p className="text-[12px] text-slate-600">Sem descrição.</p>
              )}
            </div>
          ) : (
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={!canEdit}
              rows={7}
              maxLength={5000}
              placeholder="Contexto, critérios de aceite, links… Markdown é suportado."
              className={`${FIELD} resize-y font-mono text-[12px] leading-relaxed`}
            />
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
              Etiquetas
            </span>
            <input
              value={labels}
              onChange={(event) => setLabels(event.target.value)}
              disabled={!canEdit}
              placeholder="bug, urgente"
              className={FIELD}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500">
              Responsável
            </span>
            <input
              value={assignee}
              onChange={(event) => setAssignee(event.target.value)}
              disabled={!canEdit}
              maxLength={80}
              placeholder="quem está tocando"
              className={FIELD}
            />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500">Lista</span>
            <select
              value={listId}
              onChange={(event) => setListId(event.target.value)}
              disabled={!canEdit}
              className={`${FIELD} appearance-none`}
            >
              {lists.map((list) => (
                <option key={list.id} value={list.id} className="bg-[#0b111c]">
                  {list.title}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-slate-500">Posição</span>
            <input
              value={position}
              onChange={(event) => setPosition(event.target.value.replace(/[^\d]/g, ""))}
              disabled={!canEdit}
              inputMode="numeric"
              placeholder="fim"
              className={FIELD}
            />
          </label>
        </div>
        <p className="-mt-2 text-[11px] text-slate-600">Posição 0 é o topo da lista. Vazio coloca no fim.</p>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2.5">
          <input
            type="checkbox"
            checked={done}
            onChange={(event) => setDone(event.target.checked)}
            disabled={!canEdit}
            className="h-4 w-4 accent-emerald-500"
          />
          <span className="text-[12px] text-slate-300">Card concluído</span>
        </label>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/[0.06] pt-3 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            {creator ? (
              <Avatar agent={creator} size={18} />
            ) : (
              <span className="grid h-[18px] w-[18px] place-items-center rounded-full bg-white/10 text-[9px] text-slate-400">
                EU
              </span>
            )}
            criado por {creator?.name ?? "você"}
          </span>
          {updater && updater.id !== creator?.id && (
            <span className="inline-flex items-center gap-1.5">
              <Avatar agent={updater} size={18} /> atualizado por {updater.name}
            </span>
          )}
          <span className="ml-auto">atualizado em {dateLabel(card.updated_at)}</span>
        </div>

        {error && (
          <p className="rounded-lg border border-red-400/20 bg-red-400/5 px-3 py-2 text-xs text-red-300">{error}</p>
        )}
      </div>
    </Modal>
  );
}
