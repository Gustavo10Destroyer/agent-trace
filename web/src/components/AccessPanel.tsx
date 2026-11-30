import { useState } from "react";
import type { AccessState, Permission, RemoteUser } from "../types";
import { PERMISSION_META, REMOTE_PERMISSION_OPTIONS } from "../lib/permissions";
import { relativeTime } from "../lib/time";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

function statusLabel(user: RemoteUser): string {
  if (user.status === "approved") return "acesso ativo";
  if (user.status === "rejected") return "recusado";
  if (user.status === "revoked") return "revogado";
  return "aguardando";
}

function PermissionSelect({
  value,
  onChange,
  disabled,
}: {
  value: Permission;
  onChange: (permission: Permission) => void;
  disabled?: boolean;
}) {
  return (
    <select
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value as Permission)}
      className="rounded-md border border-white/10 bg-black/35 px-2 py-1.5 text-[11px] text-slate-200 outline-none transition focus:border-blue-400/60 disabled:opacity-50"
    >
      {REMOTE_PERMISSION_OPTIONS.map((permission) => (
        <option key={permission} value={permission} className="bg-[#0b111c]">
          {PERMISSION_META[permission].label}
        </option>
      ))}
    </select>
  );
}

export function AccessPanel({
  access,
  onClose,
  onRefresh,
  onApprove,
  onReject,
  onSetPermission,
  onRevoke,
}: {
  access: AccessState;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onApprove: (userId: string, permission: Permission) => Promise<void>;
  onReject: (userId: string) => Promise<void>;
  onSetPermission: (userId: string, permission: Permission) => Promise<void>;
  onRevoke: (userId: string) => Promise<void>;
}) {
  const [pendingChoice, setPendingChoice] = useState<Record<string, Permission>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const run = async (id: string, action: () => Promise<void>) => {
    setBusy(id);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "falha na operação");
    } finally {
      setBusy(null);
    }
  };

  const active = access.users.filter((user) => user.status === "approved");
  const history = access.users.filter((user) => user.status !== "approved");

  return (
    <Modal
      title="Acessos remotos"
      subtitle="Aprove quem pode entrar, ajuste permissões ao vivo e revogue quando quiser."
      onClose={onClose}
      wide
      footer={
        <>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => {
              setRefreshing(true);
              void onRefresh().finally(() => setRefreshing(false));
            }}
            className="mr-auto inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/5 disabled:opacity-50"
          >
            <Icon name="refresh" size={13} className={refreshing ? "animate-spin" : undefined} /> Atualizar
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-2 text-xs font-medium text-slate-400 transition hover:bg-white/5 hover:text-slate-200"
          >
            Fechar
          </button>
        </>
      }
    >
      <div className="space-y-5">
        <section>
          <div className="mb-2 flex items-center gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Pedidos</h3>
            {access.pending.length > 0 && (
              <span className="rounded-full bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                {access.pending.length}
              </span>
            )}
          </div>
          {access.pending.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 px-3 py-4 text-center text-[11px] text-slate-600">
              Nenhum pedido esperando. Quando alguém abrir o app pela rede local, aparece aqui.
            </p>
          ) : (
            <div className="space-y-2">
              {access.pending.map((user) => {
                const choice = pendingChoice[user.id] ?? "read";
                return (
                  <div
                    key={user.id}
                    className="rounded-xl border border-amber-300/20 bg-amber-300/[0.04] p-3"
                  >
                    <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-semibold text-slate-100">{user.display_name}</p>
                        <p className="mt-0.5 text-[10px] text-slate-500">
                          {user.ip ?? "IP desconhecido"} · pediu {relativeTime(user.requested_at)}
                        </p>
                      </div>
                      <span className="rounded-full border border-amber-300/25 bg-amber-300/10 px-2 py-0.5 text-[9px] font-medium text-amber-200">
                        {statusLabel(user)}
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <PermissionSelect
                        value={choice}
                        onChange={(permission) =>
                          setPendingChoice((current) => ({ ...current, [user.id]: permission }))
                        }
                        disabled={busy === user.id}
                      />
                      <button
                        type="button"
                        disabled={busy === user.id}
                        onClick={() => void run(user.id, () => onApprove(user.id, choice))}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-500/90 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-950 transition hover:bg-emerald-400 disabled:opacity-50"
                      >
                        <Icon name="check" size={12} /> Aprovar
                      </button>
                      <button
                        type="button"
                        disabled={busy === user.id}
                        onClick={() => void run(user.id, () => onReject(user.id))}
                        className="rounded-md border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-400 transition hover:bg-white/5 hover:text-red-300 disabled:opacity-50"
                      >
                        Recusar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Com acesso</h3>
          {active.length === 0 ? (
            <p className="rounded-xl border border-dashed border-white/10 px-3 py-4 text-center text-[11px] text-slate-600">
              Ninguém de fora tem acesso agora.
            </p>
          ) : (
            <div className="space-y-2">
              {active.map((user) => (
                <div key={user.id} className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3">
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-slate-100">{user.display_name}</p>
                      <p className="mt-0.5 text-[10px] text-slate-500">
                        {user.ip ?? "IP desconhecido"} ·{" "}
                        {user.last_seen_at ? `visto ${relativeTime(user.last_seen_at)}` : "ainda não entrou"}
                      </p>
                    </div>
                    <span
                      className="rounded-full px-2 py-0.5 text-[9px] font-semibold"
                      style={{
                        color: PERMISSION_META[user.permission].color,
                        backgroundColor: `${PERMISSION_META[user.permission].color}18`,
                      }}
                    >
                      {PERMISSION_META[user.permission].label}
                    </span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <PermissionSelect
                      value={user.permission}
                      disabled={busy === user.id}
                      onChange={(permission) =>
                        void run(user.id, () => onSetPermission(user.id, permission))
                      }
                    />
                    <button
                      type="button"
                      disabled={busy === user.id}
                      onClick={() => {
                        if (!window.confirm(`Revogar o acesso de "${user.display_name}"?`)) return;
                        void run(user.id, () => onRevoke(user.id));
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-red-400/20 bg-red-400/5 px-2.5 py-1.5 text-[11px] font-medium text-red-300 transition hover:border-red-400/40 hover:bg-red-400/10 disabled:opacity-50"
                    >
                      <Icon name="logout" size={12} /> Revogar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {history.length > 0 && (
          <section>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Histórico</h3>
            <div className="space-y-1">
              {history.map((user) => (
                <div
                  key={user.id}
                  className="flex items-center gap-2 rounded-lg border border-white/[0.05] px-2.5 py-2 text-[11px]"
                >
                  <span className="min-w-0 flex-1 truncate text-slate-400">{user.display_name}</span>
                  <span className="text-[10px] text-slate-600">{user.ip ?? "—"}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[9px] ${
                      user.status === "rejected"
                        ? "bg-red-400/10 text-red-300"
                        : "bg-white/[0.06] text-slate-400"
                    }`}
                  >
                    {statusLabel(user)}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {error && (
          <p className="rounded-lg border border-red-400/20 bg-red-400/5 px-3 py-2 text-[11px] text-red-300">{error}</p>
        )}

        <p className="border-t border-white/[0.06] pt-3 text-[10px] leading-relaxed text-slate-600">
          {PERMISSION_META.read.label}: {PERMISSION_META.read.description}
          <br />
          {PERMISSION_META.moderate.label}: {PERMISSION_META.moderate.description}
          <br />
          {PERMISSION_META.full.label}: {PERMISSION_META.full.description}
          <br />
          Mudanças de permissão e revogação valem na hora, inclusive para quem já está com o app aberto.
        </p>
      </div>
    </Modal>
  );
}
