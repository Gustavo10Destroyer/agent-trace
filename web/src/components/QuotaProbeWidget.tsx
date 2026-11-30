import { useEffect, useRef, useState } from "react";
import type { QuotaProbeReport } from "../types";
import { api } from "../lib/api";
import { duration, relativeTime } from "../lib/time";
import { Icon } from "./Icon";

const STORAGE_KEY = "agent-trace-quota-probe";

type Tone = "available" | "exhausted" | "unknown";

const TONES: Record<Tone, { dot: string; text: string; border: string; surface: string; label: string }> = {
  available: {
    dot: "bg-emerald-400",
    text: "text-emerald-200",
    border: "border-emerald-400/30",
    surface: "bg-emerald-400/10",
    label: "com cota",
  },
  exhausted: {
    dot: "bg-amber-400",
    text: "text-amber-200",
    border: "border-amber-300/30",
    surface: "bg-amber-300/10",
    label: "sem cota",
  },
  unknown: {
    dot: "bg-slate-500",
    text: "text-slate-400",
    border: "border-white/10",
    surface: "bg-white/[0.03]",
    label: "indefinido",
  },
};

function loadStored(): QuotaProbeReport | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<QuotaProbeReport>;
    if (typeof value.checked_at !== "number") return null;
    if (value.source !== "probe" && value.source !== "database") return null;
    return value as QuotaProbeReport;
  } catch {
    return null;
  }
}

function toneOf(report: QuotaProbeReport | null): Tone {
  if (!report) return "unknown";
  if (report.source === "database") {
    if (report.limited === true) return "exhausted";
    if (report.limited === false) return "available";
    return "unknown";
  }
  if (report.available) return "available";
  if (report.transient) return "unknown";
  return "exhausted";
}

function statusLabel(report: QuotaProbeReport): string {
  if (report.source === "database") {
    if (!report.known) return "não está no banco";
    if (report.limited === true) return "banco: esgotado";
    if (report.limited === false) return "banco: disponível";
    return "banco: indefinido";
  }
  if (report.available) return "cota disponível";
  if (report.transient) return "não confirmado";
  return "cota esgotada";
}

/**
 * Fixed quick check for the free quota of an IP. The collapsed pill is always
 * available while the host is on the panel, even when no quota warning is
 * showing; the last result survives reloads. An address typed by the human is
 * answered from `quota_ips` unless it matches the current public IP, in which
 * case the daemon runs the real probe.
 */
export function QuotaProbeWidget({
  offsetForPanel = false,
  onOpenSettings,
}: {
  offsetForPanel?: boolean;
  onOpenSettings?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<QuotaProbeReport | null>(loadStored);
  const [ip, setIp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const tone = toneOf(report);
  const meta = TONES[tone];

  useEffect(() => {
    if (!open) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  const runCheck = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await api<QuotaProbeReport>("/api/quota/probe", {
        method: "POST",
        body: JSON.stringify(ip.trim() ? { ip: ip.trim() } : {}),
      });
      setReport(data);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      setNow(Date.now());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "falha ao testar a cota");
    } finally {
      setBusy(false);
    }
  };

  const resetLabel =
    report?.reset_at != null
      ? report.reset_at > now
        ? `renova em ${duration(report.reset_at - now)}`
        : "renovação já venceu"
      : null;
  const details = [
    resetLabel,
    report?.last_seen_at ? `visto ${relativeTime(report.last_seen_at, now)}` : null,
    report?.attempts ? `${report.attempts} tentativa${report.attempts === 1 ? "" : "s"}` : null,
  ].filter((item): item is string => Boolean(item));
  const currentDiffers = Boolean(report?.current_ip && report.ip && report.current_ip !== report.ip);

  return (
    <div
      ref={wrapRef}
      className={`fixed bottom-4 z-30 flex flex-col items-end gap-2 ${
        offsetForPanel ? "right-4 xl:right-[352px]" : "right-4"
      }`}
    >
      {open && (
        <div
          role="dialog"
          aria-label="Teste de cota por IP"
          className="w-[min(92vw,320px)] rounded-xl border border-white/10 bg-[#0b111c]/95 p-3 shadow-2xl shadow-black/60 backdrop-blur-xl"
        >
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-semibold text-slate-100">Cota do IP</p>
              <p className="mt-0.5 text-[10px] leading-snug text-slate-500">
                Um IP fora do atual é consultado no banco; o IP atual é testado de verdade.
              </p>
            </div>
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="rounded-lg p-1 text-slate-500 transition hover:bg-white/5 hover:text-slate-200"
                title="Configurar o ciclo de cota"
              >
                <Icon name="gear" size={13} />
              </button>
            )}
          </div>

          <form
            className="mt-2.5 flex items-center gap-1.5"
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy) void runCheck();
            }}
          >
            <input
              ref={inputRef}
              value={ip}
              onChange={(event) => setIp(event.target.value)}
              disabled={busy}
              spellCheck={false}
              placeholder="IP (vazio = atual)"
              aria-label="Endereço IP para consultar"
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/35 px-2 py-1.5 font-mono text-[11px] text-slate-200 outline-none transition placeholder:font-sans placeholder:text-slate-600 focus:border-blue-400/60 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={busy}
              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-blue-400/30 bg-blue-400/10 px-2.5 py-1.5 text-[11px] font-semibold text-blue-100 transition hover:bg-blue-400/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Icon name="refresh" size={12} className={busy ? "animate-spin" : undefined} />
              {busy ? "Testando…" : ip.trim() ? "Consultar" : "Testar IP atual"}
            </button>
          </form>

          {error && (
            <p className="mt-2 rounded-lg border border-rose-400/25 bg-rose-400/[0.07] px-2.5 py-1.5 text-[11px] leading-snug text-rose-100/80">
              {error}
            </p>
          )}

          {report ? (
            <div className={`mt-2 rounded-lg border px-2.5 py-2 ${meta.border} ${meta.surface}`}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className={`flex items-center gap-1.5 text-[11px] font-semibold ${meta.text}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                  {statusLabel(report)}
                </span>
                <span className="rounded-full border border-white/10 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-slate-400">
                  {report.source === "probe" ? "sonda real" : "banco"}
                </span>
                <span className="ml-auto text-[10px] text-slate-500">{relativeTime(report.checked_at, now)}</span>
              </div>
              <p className="mt-1 break-all font-mono text-[11px] text-slate-300">
                {report.ip ?? "IP não descoberto"}
                {report.current_ip && (report.source === "database" || currentDiffers) && (
                  <span className="ml-1.5 font-sans text-[10px] text-slate-500">(atual: {report.current_ip})</span>
                )}
              </p>
              <p className="mt-1 text-[11px] leading-snug text-slate-400">{report.message}</p>
              {details.length > 0 && (
                <p className="mt-1 text-[10px] text-slate-500">{details.join(" · ")}</p>
              )}
              {report.source === "database" && !report.current_ip && (
                <p className="mt-1 text-[10px] leading-snug text-amber-200/70">
                  Não consegui descobrir o IP público atual; só consultei o banco.
                </p>
              )}
              {report.source === "database" && report.limited === true && report.reset_at != null && report.reset_at <= now && (
                <p className="mt-1 text-[10px] leading-snug text-amber-200/70">
                  A janela do banco já venceu; limpe o campo para testar o IP atual de verdade.
                </p>
              )}
            </div>
          ) : (
            <p className="mt-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-2.5 py-2 text-[11px] leading-snug text-slate-500">
              Nenhum teste ainda. Clique em “Testar IP atual” ou informe um endereço para consultar o banco.
            </p>
          )}

          <p className="mt-2 text-[10px] leading-snug text-slate-600">
            A sonda real usa uma chamada mínima ao modelo e não troca o IP nem altera o aviso de cota.
          </p>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        title={
          report
            ? `Último teste: ${report.ip ?? "IP não descoberto"} — ${statusLabel(report)} (${relativeTime(report.checked_at, now)})`
            : "Verificar a cota do IP atual ou de um IP do banco"
        }
        className={`flex items-center gap-2 rounded-full border bg-[#0b111c]/95 py-1.5 pl-2.5 pr-2 shadow-xl shadow-black/40 backdrop-blur-xl transition hover:bg-[#121a28] ${
          report ? meta.border : "border-white/10"
        }`}
      >
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`} />
        <Icon name="wifi" size={13} className="text-slate-400" />
        <span className="text-[11px] font-semibold text-slate-200">Cota do IP</span>
        <span className={`text-[10px] font-medium ${report ? meta.text : "text-slate-500"}`}>
          {report ? statusLabel(report) : "testar"}
        </span>
        <Icon
          name="chevron"
          size={12}
          className={`text-slate-500 transition ${open ? "rotate-180" : ""}`}
        />
      </button>
    </div>
  );
}
