import { AnimatePresence, motion } from "framer-motion";
import { useState } from "react";
import type { Agent, Question } from "../types";
import { relativeTime } from "../lib/time";
import { Avatar } from "./Bits";
import { Icon } from "./Icon";
import { Markdown } from "./Markdown";

function countdown(question: Question, now: number): string {
  const remaining = question.asked_at + question.timeout_s * 1000 - now;
  if (remaining <= 0) return "expirada";
  const seconds = Math.ceil(remaining / 1000);
  if (seconds < 60) return `${seconds}s`;
  return `${Math.ceil(seconds / 60)} min`;
}

export function QuestionBanner({
  questions,
  agentsById,
  onAnswer,
  canAnswer = true,
  now,
  resolved,
  onDismissResolved,
}: {
  questions: Question[];
  agentsById: Map<string, Agent>;
  onAnswer: (questionId: string, text: string) => Promise<void>;
  canAnswer?: boolean;
  now: number;
  resolved: Question | null;
  onDismissResolved: () => void;
}) {
  return (
    <div className="space-y-2 px-4 pt-2 sm:px-6">
      <AnimatePresence initial={false}>
        {questions.map((question) => (
          <QuestionCard
            key={question.id}
            question={question}
            agent={agentsById.get(question.agent_id)}
            onAnswer={onAnswer}
            canAnswer={canAnswer}
            now={now}
          />
        ))}
        {resolved && (
          <motion.div
            key={`resolved-${resolved.id}`}
            initial={{ opacity: 0, y: -8, height: 0 }}
            animate={{ opacity: 1, y: 0, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="flex items-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.07] px-3 py-2 text-xs text-emerald-200"
          >
            <Icon name="check" size={14} />
            <span className="flex-1">
              {resolved.status === "expired"
                ? "Pergunta expirou sem resposta."
                : `Pergunta respondida${agentsById.get(resolved.agent_id) ? ` — ${agentsById.get(resolved.agent_id)!.name} seguiu em frente` : ""}.`}
              {resolved.answer ? <span className="ml-1 text-emerald-300/80">“{resolved.answer}”</span> : null}
            </span>
            <button
              type="button"
              onClick={onDismissResolved}
              className="rounded p-1 text-emerald-300/70 hover:bg-white/5 hover:text-emerald-100"
            >
              <Icon name="close" size={13} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function QuestionCard({
  question,
  agent,
  onAnswer,
  canAnswer,
  now,
}: {
  question: Question;
  agent?: Agent;
  onAnswer: (questionId: string, text: string) => Promise<void>;
  canAnswer: boolean;
  now: number;
}) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const color = agent?.color ?? "#fbbf24";

  const submit = (answer: string) => {
    const value = answer.trim();
    if (!value || sending) return;
    setSending(true);
    void onAnswer(question.id, value).catch(() => setSending(false));
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginBottom: 0 }}
      className="relative overflow-hidden rounded-2xl border border-amber-300/25 bg-gradient-to-br from-amber-300/[0.09] via-amber-400/[0.04] to-transparent p-3.5 shadow-lg shadow-amber-500/5 sm:p-4"
    >
      <span className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-300/40 to-transparent" />
      <div className="flex items-start gap-2.5">
        {agent ? <Avatar agent={agent} size={34} /> : <span className="h-8 w-8 rounded-full bg-amber-400/20" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-xs font-semibold" style={{ color }}>
              {agent?.name ?? "agente"}
            </span>
            <span className="text-[11px] text-amber-200/80">precisa de uma decisão sua</span>
            <span className="ml-auto flex items-center gap-1 text-[10px] tabular-nums text-amber-200/60">
              <Icon name="clock" size={11} />
              {countdown(question, now)}
              <span className="text-amber-200/30">·</span>
              {relativeTime(question.asked_at, now)}
            </span>
          </div>
          <div className="mt-1 text-[13px] text-amber-50/90">
            <Markdown>{question.text}</Markdown>
          </div>

          {canAnswer ? (
            <>
              {question.options && question.options.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {question.options.map((option) => (
                    <button
                      key={option}
                      type="button"
                      disabled={sending}
                      onClick={() => submit(option)}
                      className="rounded-lg border border-amber-300/30 bg-amber-300/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-100 transition hover:border-amber-300/60 hover:bg-amber-300/20 disabled:opacity-50"
                    >
                      {option}
                    </button>
                  ))}
                </div>
              )}

              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  submit(text);
                }}
                className="mt-2 flex items-center gap-1.5"
              >
                <input
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  disabled={sending}
                  placeholder={question.options?.length ? "ou escreva outra resposta…" : "escreva a resposta…"}
                  className="min-w-0 flex-1 rounded-lg border border-amber-200/20 bg-black/25 px-2.5 py-1.5 text-xs text-amber-50 placeholder:text-amber-100/30 outline-none transition focus:border-amber-300/60 disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={!text.trim() || sending}
                  className="rounded-lg bg-amber-400 px-2.5 py-1.5 text-xs font-semibold text-amber-950 transition hover:bg-amber-300 disabled:opacity-40"
                  title="Responder"
                >
                  <Icon name="send" size={13} />
                </button>
              </form>
            </>
          ) : (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/20 px-2.5 py-1.5 text-[10px] text-slate-400">
              <Icon name="shield" size={11} /> seu acesso é somente leitura; o host precisa responder
            </p>
          )}
        </div>
      </div>
    </motion.section>
  );
}
