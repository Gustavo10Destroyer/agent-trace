import { useEffect, useRef, useState } from "react";
import type { RemoteUser } from "../types";
import type { AccessStatusResult } from "../lib/api";
import { relativeTime } from "../lib/time";
import { Icon } from "./Icon";

const CLAIM_KEY = "agent-trace-claim";

type Phase = "form" | "pending" | "rejected" | "revoked" | "expired" | "approved";

interface RequestCard {
  user: RemoteUser;
  claimToken: string;
}

export function JoinPage({
  onJoin,
  onCheck,
  onApproved,
}: {
  onJoin: (displayName: string) => Promise<{ user: RemoteUser; claimToken: string }>;
  onCheck: (claimToken: string) => Promise<AccessStatusResult>;
  onApproved: () => Promise<{ authenticated: boolean } | null>;
}) {
  const [name, setName] = useState(() => window.localStorage.getItem("agent-trace-name") ?? "");
  const [phase, setPhase] = useState<Phase>("form");
  const [request, setRequest] = useState<RequestCard | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  const checking = useRef(false);
  const claimRef = useRef<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Resume a request that was submitted earlier on this device.
  useEffect(() => {
    const stored = window.localStorage.getItem(CLAIM_KEY);
    if (!stored) return;
    claimRef.current = stored;
    setPhase("pending");
    void poll(stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const remember = (token: string | null) => {
    claimRef.current = token;
    if (token) window.localStorage.setItem(CLAIM_KEY, token);
    else window.localStorage.removeItem(CLAIM_KEY);
  };

  const poll = async (claimToken: string) => {
    if (checking.current) return;
    checking.current = true;
    claimRef.current = claimToken;
    try {
      const result = await onCheck(claimToken);
      if (!mounted.current) return;
      if (result.status === "approved") {
        setPhase("approved");
        if (result.request) setRequest({ user: result.request, claimToken });
        const info = await onApproved();
        if (!mounted.current) return;
        if (info?.authenticated) {
          remember(null);
        } else {
          setMessage("Não foi possível confirmar o acesso agora. Tente entrar de novo.");
        }
      } else if (result.status === "pending") {
        if (result.request) setRequest({ user: result.request, claimToken });
        setPhase("pending");
      } else if (result.status === "rejected" || result.status === "revoked") {
        remember(null);
        setPhase(result.status);
      } else {
        remember(null);
        setPhase("expired");
        setMessage("O pedido expirou. Envie outro para o host aprovar.");
      }
    } catch {
      // The daemon may be restarting; keep the pending screen and retry.
    } finally {
      checking.current = false;
    }
  };

  // Poll while waiting for the host.
  useEffect(() => {
    if (phase !== "pending") return;
    const token = claimRef.current;
    if (!token) return;
    const timer = setInterval(() => {
      void poll(token);
    }, 2500);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const submit = async () => {
    const value = name.trim();
    if (value.length < 2 || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      window.localStorage.setItem("agent-trace-name", value);
      const result = await onJoin(value);
      remember(result.claimToken);
      setRequest(result);
      setPhase("pending");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "não foi possível enviar o pedido");
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    remember(null);
    setRequest(null);
    setPhase("form");
    setMessage(null);
  };

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-[#070b12] px-4 py-10 text-slate-200">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(900px_420px_at_20%_-10%,rgba(59,130,246,0.12),transparent),radial-gradient(760px_380px_at_100%_0%,rgba(139,92,246,0.1),transparent)]" />
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-gradient-to-br from-blue-500/25 via-violet-500/15 to-emerald-500/10 text-blue-200">
            <Icon name="sparkles" size={18} />
          </span>
          <div className="leading-tight">
            <h1 className="text-sm font-semibold tracking-tight text-slate-100">Agent Trace</h1>
            <p className="text-[11px] text-slate-500">acesso pela rede local</p>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025] shadow-2xl shadow-black/40 backdrop-blur">
          {phase === "form" && (
            <div className="p-5 sm:p-6">
              <h2 className="text-base font-semibold tracking-tight text-slate-100">Pedir acesso</h2>
              <p className="mt-1.5 text-[12px] leading-relaxed text-slate-500">
                Esta conexão vem de outro dispositivo. O host precisa aprovar seu pedido antes de mostrar a timeline e
                os quadros. Você escolhe só o nome; o nível de permissão é definido por ele.
              </p>

              <label className="mt-5 block">
                <span className="mb-1.5 block text-[10px] font-medium uppercase tracking-wider text-slate-500">
                  como o host deve te chamar
                </span>
                <input
                  autoFocus
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void submit();
                  }}
                  maxLength={40}
                  placeholder="ex: Ana (celular)"
                  className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2.5 text-sm text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-blue-400/60"
                />
              </label>

              {message && (
                <p className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-[11px] text-amber-200">
                  {message}
                </p>
              )}

              <button
                type="button"
                onClick={() => void submit()}
                disabled={name.trim().length < 2 || busy}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-500 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-blue-500/20 transition hover:bg-blue-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {busy ? "enviando…" : "Enviar pedido ao host"}
                {!busy && <Icon name="chevronRight" size={14} />}
              </button>
            </div>
          )}

          {phase === "pending" && (
            <div className="p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full border border-amber-300/30 bg-amber-300/10 text-amber-200">
                  <span className="absolute inset-0 animate-ping rounded-full border border-amber-300/20" />
                  <Icon name="clock" size={18} />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-100">Aguardando aprovação</h2>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {request ? (
                      <>
                        pedido de <strong className="text-slate-300">{request.user.display_name}</strong> enviado{" "}
                        {relativeTime(request.user.requested_at)}
                      </>
                    ) : (
                      "verificando seu pedido…"
                    )}
                  </p>
                </div>
              </div>
              <p className="mt-4 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2.5 text-[11px] leading-relaxed text-slate-500">
                Deixe esta página aberta. Assim que o host aprovar, o acesso entra sozinho. Se ele recusar, você pode
                enviar outro pedido.
              </p>
              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const token = request?.claimToken ?? claimRef.current;
                    if (token) void poll(token);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-[11px] font-medium text-slate-300 transition hover:bg-white/5"
                >
                  <Icon name="refresh" size={13} /> Verificar agora
                </button>
                <button
                  type="button"
                  onClick={reset}
                  className="rounded-lg px-3 py-2 text-[11px] text-slate-500 transition hover:text-slate-300"
                >
                  cancelar
                </button>
              </div>
            </div>
          )}

          {(phase === "rejected" || phase === "revoked" || phase === "expired") && (
            <div className="p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-red-400/25 bg-red-400/10 text-red-300">
                  <Icon name="warning" size={18} />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    {phase === "expired"
                      ? "Pedido expirado"
                      : phase === "revoked"
                        ? "Acesso encerrado"
                        : "Pedido recusado"}
                  </h2>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                    {phase === "revoked"
                      ? "O host removeu seu acesso. Se precisar de novo, envie outro pedido."
                      : phase === "expired"
                        ? (message ?? "Envie um novo pedido para o host.")
                        : "O host não liberou esta conexão. Você pode tentar novamente."}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={reset}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-blue-500 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-blue-400"
              >
                Enviar novo pedido
              </button>
            </div>
          )}

          {phase === "approved" && (
            <div className="p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-emerald-400/25 bg-emerald-400/10 text-emerald-300">
                  <Icon name="check" size={18} />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">Acesso aprovado</h2>
                  <p className="mt-0.5 text-[11px] text-slate-500">Entrando no Agent Trace…</p>
                </div>
              </div>
              {message && (
                <p className="mt-3 rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-[11px] text-amber-200">
                  {message}
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  const token = request?.claimToken ?? claimRef.current;
                  if (token) void poll(token);
                  else
                    void onApproved().then((info) => {
                      if (mounted.current && !info?.authenticated) {
                        setMessage("Ainda não foi possível entrar. Peça acesso novamente.");
                      }
                    });
                }}
                className="mt-5 w-full rounded-lg border border-white/10 px-4 py-2.5 text-xs font-medium text-slate-300 transition hover:bg-white/5"
              >
                Entrar
              </button>
              <button
                type="button"
                onClick={reset}
                className="mt-2 w-full rounded-lg px-4 py-2 text-[11px] text-slate-500 transition hover:text-slate-300"
              >
                Pedir acesso novamente
              </button>
            </div>
          )}
        </div>

        <p className="mt-4 text-center text-[10px] leading-relaxed text-slate-600">
          Conexões locais do próprio computador entram direto. Só o host pode aprovar, mudar permissões ou revogar
          acessos.
        </p>
      </div>
    </div>
  );
}
