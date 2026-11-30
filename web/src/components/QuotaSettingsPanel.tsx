import { useState } from "react";
import type { QuotaSettings } from "../types";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

function Toggle({
  checked,
  onChange,
  disabled,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  label: string;
  hint: string;
}) {
  return (
    <div
      className={`flex items-start gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3 ${
        disabled ? "opacity-60" : ""
      }`}
    >
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`mt-0.5 flex h-5 w-9 shrink-0 items-center rounded-full border p-0.5 transition ${
          checked
            ? "border-emerald-400/40 bg-emerald-400/30"
            : "border-white/10 bg-black/40"
        } disabled:cursor-not-allowed`}
      >
        <span
          className={`h-3.5 w-3.5 rounded-full bg-white shadow transition ${
            checked ? "translate-x-4" : "translate-x-0"
          }`}
        />
      </button>
      <span className="min-w-0">
        <span className="block text-[12px] font-medium text-slate-200">{label}</span>
        <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{hint}</span>
      </span>
    </div>
  );
}

export function QuotaSettingsPanel({
  settings,
  running,
  canControl,
  error,
  onClose,
  onSave,
  onDryRun,
  onCycle,
}: {
  settings: QuotaSettings | null;
  running: boolean;
  canControl: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (patch: Partial<QuotaSettings>) => Promise<void>;
  onDryRun: () => Promise<{ ip: string; available: boolean; message: string }>;
  onCycle: () => Promise<void>;
}) {
  const [attempts, setAttempts] = useState(settings?.max_attempts ?? 5);
  const [busy, setBusy] = useState<"save" | "dry" | "cycle" | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [probe, setProbe] = useState<{ ip: string; available: boolean; message: string } | null>(null);

  if (!settings) {
    return (
      <Modal title="Ciclo de cota" subtitle="Carregando configuração…" onClose={onClose}>
        <p className="text-[12px] text-slate-400">Lendo as preferências do daemon…</p>
      </Modal>
    );
  }

  const run = async (kind: "save" | "dry" | "cycle", action: () => Promise<void>) => {
    setBusy(kind);
    setLocalError(null);
    try {
      await action();
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : "falha na operação");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      title="Ciclo de cota"
      subtitle="Quando a cota grátis acabar, o Agent Trace pode trocar o IP do PPPoE e retomar a sessão."
      onClose={onClose}
      footer={
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-white/10 px-3 py-1.5 text-[11px] font-medium text-slate-300 transition hover:bg-white/5"
        >
          Fechar
        </button>
      }
    >
      <div className="space-y-3">
        {!settings.router_configured && (
          <p className="rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-3 py-2 text-[11px] leading-snug text-amber-100/80">
            Defina <code className="text-amber-200">AGENT_TRACE_ROUTER_PASSWORD</code> no ambiente do daemon para
            habilitar a troca de IP.
          </p>
        )}

        <Toggle
          checked={settings.auto_cycle}
          disabled={!canControl || !settings.router_configured || busy !== null}
          onChange={(value) => {
            void run("save", () => onSave({ auto_cycle: value }));
          }}
          label="Modo automático"
          hint="Quando a cota esgotar, troca o IP sozinho até achar um endereço com cota."
        />

        <Toggle
          checked={settings.auto_restart}
          disabled={!canControl || !settings.router_configured || busy !== null}
          onChange={(value) => {
            void run("save", () => onSave({ auto_restart: value }));
          }}
          label="Parar e relançar o OpenCode na troca"
          hint="Ligado, o serviço é parado antes do PPPoE e só volta depois que a sonda confirma cota no novo IP. Desligado, a sessão é retomada no processo atual."
        />

        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="quota-attempts" className="text-[12px] font-medium text-slate-200">
              Limite de tentativas
            </label>
            <input
              id="quota-attempts"
              type="number"
              min={1}
              max={20}
              value={attempts}
              disabled={!canControl || busy !== null}
              onChange={(event) => setAttempts(Number(event.target.value))}
              onBlur={() => {
                const value = Math.max(1, Math.min(20, Math.trunc(attempts || 5)));
                setAttempts(value);
                if (value !== settings.max_attempts) {
                  void run("save", () => onSave({ max_attempts: value }));
                }
              }}
              className="w-20 rounded-md border border-white/10 bg-black/35 px-2 py-1.5 text-right text-[12px] text-slate-200 outline-none transition focus:border-blue-400/60 disabled:opacity-50"
            />
          </div>
          <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
            Quantos IPs o ciclo pode testar antes de parar e avisar no painel. Padrão: 5.
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
          <p className="text-[12px] font-medium text-slate-200">Ações manuais</p>
          <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
            O teste consulta o IP e a cota sem reconectar. A troca força uma tentativa agora, mesmo com o modo
            automático desligado.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!canControl || !settings.router_configured || busy !== null}
              onClick={() => {
                setBusy("dry");
                setLocalError(null);
                setProbe(null);
                onDryRun()
                  .then((result) => setProbe(result))
                  .catch((cause) => setLocalError(cause instanceof Error ? cause.message : "falha no teste"))
                  .finally(() => setBusy(null));
              }}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:bg-white/[0.07] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Icon name="wifi" size={12} />
              {busy === "dry" ? "Testando…" : "Testar IP atual"}
            </button>
            <button
              type="button"
              disabled={!canControl || !settings.router_configured || busy !== null || running}
              onClick={() => {
                void run("cycle", onCycle);
              }}
              className="flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-100 transition hover:bg-emerald-400/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Icon name="refresh" size={12} />
              {busy === "cycle" || running ? "Ciclando…" : "Trocar IP agora"}
            </button>
          </div>
          {probe && (
            <p
              className={`mt-2 rounded-lg border px-2.5 py-1.5 text-[11px] leading-snug ${
                probe.available
                  ? "border-emerald-400/25 bg-emerald-400/[0.06] text-emerald-100/80"
                  : "border-amber-300/25 bg-amber-300/[0.06] text-amber-100/80"
              }`}
            >
              IP {probe.ip}: {probe.available ? "cota disponível" : "sem cota"} — {probe.message}
            </p>
          )}
        </div>

        {(localError || error) && (
          <p className="rounded-xl border border-rose-400/25 bg-rose-400/[0.07] px-3 py-2 text-[11px] leading-snug text-rose-100/80">
            {localError ?? error}
          </p>
        )}
      </div>
    </Modal>
  );
}
