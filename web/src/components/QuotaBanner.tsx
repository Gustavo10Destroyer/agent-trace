import { useMemo, useState } from "react";
import type { QuotaStatus } from "../types";
import { Icon } from "./Icon";

const TITLES: Record<string, string> = {
  free: "Cota grátis esgotada",
  quota: "Cota do provedor esgotada",
  budget: "Limite de gastos atingido",
  "model-budget": "Limite de gastos do modelo atingido",
  go: "Limite do OpenCode Go atingido",
  chatgpt: "Limite do ChatGPT atingido",
  "chatgpt-workspace": "Limite do workspace ChatGPT atingido",
};

const PHASE_TITLES: Record<string, string> = {
  probing: "Testando a cota no endereço atual",
  reconnecting: "Trocando o endereço de IP",
  resuming: "Cota disponível: retomando a sessão",
  resumed: "Cota renovada",
  "resume-failed": "A cota voltou, mas a sessão não retomou",
  "human-required": "Intervenção humana necessária",
  "probe-failed": "Não consegui testar a cota",
  "ip-failed": "Não consegui trocar o endereço",
  exhausted: "Nenhum endereço com cota",
};

function humanDuration(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 24) return rest ? `${hours} h ${rest} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  const leftover = hours % 24;
  return leftover ? `${days} d ${leftover} h` : `${days} d`;
}

/**
 * Warns that the provider refused the model because a usage window ran out.
 * For the free window it also hosts the two host actions: cycle the public
 * address now, or open the settings that turn the automatic mode on.
 */
export function QuotaBanner({
  quota,
  now,
  canCycle,
  cycling,
  onCycle,
  onOpenSettings,
}: {
  quota: QuotaStatus[];
  now: number;
  canCycle?: boolean;
  cycling?: boolean;
  onCycle?: () => void;
  onOpenSettings?: () => void;
}) {
  const [dismissed, setDismissed] = useState<string[]>([]);

  const active = useMemo(
    () =>
      quota
        .filter((item) => item.limited)
        .filter((item) => (item.reset_at !== null ? item.reset_at > now : now - item.reported_at < 24 * 3_600_000))
        .filter((item) => !dismissed.includes(`${item.scope}:${item.reported_at}`))
        .sort((a, b) => b.reported_at - a.reported_at),
    [quota, now, dismissed],
  );

  const current = active[0];
  if (!current) return null;

  const title =
    (current.phase ? PHASE_TITLES[current.phase] : null) ??
    TITLES[current.scope] ??
    "Limite de uso atingido";
  const reset =
    current.reset_at && current.reset_at > now
      ? `renova em ${humanDuration(current.reset_at - now)}`
      : null;
  const detail =
    current.message?.trim() ||
    "O provedor recusou novas chamadas até a cota renovar. Troque de modelo ou aguarde para continuar.";
  const cycleAvailable = current.scope === "free" && canCycle && Boolean(onCycle);
  const busy = current.phase === "resuming" || current.phase === "reconnecting" || current.phase === "probing";

  return (
    <div
      role="status"
      className="flex shrink-0 items-start gap-2 border-b border-amber-300/20 bg-amber-300/[0.07] px-3 py-2 text-amber-100 sm:items-center sm:px-5"
    >
      <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border border-amber-300/30 bg-amber-300/10 text-amber-200 sm:mt-0">
        <Icon name="warning" size={13} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-[12px] font-semibold leading-snug">
          <span>{title}</span>
          {current.provider && (
            <span className="rounded-full border border-amber-300/25 bg-amber-300/10 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-amber-200/90">
              {current.provider}
            </span>
          )}
          {current.model && (
            <span className="max-w-[12rem] truncate rounded-full border border-amber-300/15 px-1.5 py-0.5 text-[9px] font-medium text-amber-200/70">
              {current.model}
            </span>
          )}
          {current.attempts > 0 && (
            <span className="text-[10px] font-normal text-amber-200/70">
              tentativa {current.attempts}
            </span>
          )}
          {reset && !busy && <span className="text-[10px] font-normal text-amber-200/70">{reset}</span>}
        </p>
        <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-amber-100/70 sm:line-clamp-1">{detail}</p>
        {active.length > 1 && (
          <p className="mt-0.5 text-[10px] text-amber-200/60">
            +{active.length - 1} outro{active.length > 2 ? "s" : ""} limite{active.length > 2 ? "s" : ""} ativo
            {active.length > 2 ? "s" : ""}
          </p>
        )}
      </div>
      {cycleAvailable && (
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onCycle}
            disabled={cycling || busy}
            className="flex items-center gap-1.5 rounded-lg border border-amber-300/30 bg-amber-300/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-100 transition hover:bg-amber-300/20 disabled:cursor-not-allowed disabled:opacity-50"
            title="Reconecta o PPPoE, testa a cota no novo IP e retoma a sessão"
          >
            <Icon name="refresh" size={12} />
            {cycling || busy ? "Ciclando…" : "Trocar IP agora"}
          </button>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="rounded-lg border border-amber-300/20 p-1.5 text-amber-200/70 transition hover:bg-amber-300/10 hover:text-amber-100"
              title="Configurar o ciclo automático"
            >
              <Icon name="gear" size={13} />
            </button>
          )}
        </div>
      )}
      <button
        type="button"
        onClick={() => setDismissed((list) => [...list, `${current.scope}:${current.reported_at}`])}
        className="shrink-0 rounded-lg p-1.5 text-amber-200/60 transition hover:bg-amber-300/10 hover:text-amber-100"
        title="Ocultar aviso"
        aria-label="Ocultar aviso de cota"
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}
