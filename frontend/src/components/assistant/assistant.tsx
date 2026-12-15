"use client";

import { MessageCircle, Send, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { api, errorText } from "@/lib/api";
import { ASSISTANT_NAME } from "@/lib/config";
import { useOnline } from "@/lib/hooks";
import { MANAGER_ROLES, TEAM_ROLES, hasRole, useSession } from "@/lib/session";

interface Turn {
  role: "user" | "assistant";
  content: string;
  failed?: boolean;
}

const MAX_TURNS = 10;
const MAX_CHARS = 500;

export function Assistant() {
  const { user } = useSession();
  const online = useOnline();
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [turns, busy]);

  const close = () => {
    setOpen(false);
    launcher.current?.focus();
  };

  const suggestions = hasRole(user, MANAGER_ROLES)
    ? ["What is low on stock?", "How were sales this month?", "Which products sell best?"]
    : hasRole(user, TEAM_ROLES)
      ? ["What is low on stock?", "Which payments need review?"]
      : user
        ? ["Where are my orders?", "Do you have rice?", "What is in stock for cooking?"]
        : ["Do you have rice?", "How much is cooking oil?", "What is in stock for cooking?"];

  async function send(message: string) {
    const content = message.trim().slice(0, MAX_CHARS);
    if (!content || busy) return;
    const next: Turn[] = [...turns.filter((t) => !t.failed), { role: "user", content }];
    setTurns(next);
    setText("");
    setBusy(true);
    try {
      const res = await api<{ reply: string }>("assistant/chat", {
        method: "POST",
        body: { messages: next.slice(-MAX_TURNS).map(({ role, content: c }) => ({ role, content: c })) },
      });
      setTurns([...next, { role: "assistant", content: res.reply }]);
    } catch (error) {
      setTurns([...next, { role: "assistant", failed: true, content: errorText(error) }]);
    } finally {
      setBusy(false);
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send(text);
  };

  return (
    <>
      {open && (
        <section
          aria-label={`${ASSISTANT_NAME}, the shop assistant`}
          onKeyDown={(e) => e.key === "Escape" && close()}
          className="fixed inset-x-3 bottom-20 z-40 flex max-h-[min(34rem,calc(100dvh-7rem))] flex-col overflow-hidden rounded-2xl bg-sand-100 text-cocoa-900 shadow-2xl sm:left-auto sm:right-4 sm:w-96"
        >
          <header className="flex items-center justify-between gap-3 bg-cocoa-950 px-4 py-3 text-sand-50">
            <div>
              <h2 className="font-display text-lg font-bold leading-tight">{ASSISTANT_NAME}</h2>
              <p className="text-sm text-latte">Ask about products{user ? ", orders" : ""}{hasRole(user, TEAM_ROLES) ? " and stock" : ""}</p>
            </div>
            <button type="button" onClick={close} aria-label={`Close ${ASSISTANT_NAME}`} className="rounded-lg p-2 hover:bg-cocoa-700">
              <X aria-hidden className="h-5 w-5" />
            </button>
          </header>

          <div ref={log} role="log" aria-live="polite" aria-label="Conversation" className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
            {turns.length === 0 && (
              <div>
                <p className="mb-3">Hello, I&apos;m {ASSISTANT_NAME}. I can check prices and availability{user ? " and look up your orders" : ""}. Karibu kuuliza kwa Kiswahili pia.</p>
                <ul className="flex flex-wrap gap-2">
                  {suggestions.map((s) => (
                    <li key={s}>
                      <button type="button" onClick={() => send(s)} className="rounded-full border border-cocoa-900/40 px-3 py-1.5 text-sm hover:bg-sand-200">
                        {s}
                      </button>
                    </li>
                  ))}
                </ul>
                {!user && <p className="mt-3 text-sm text-bark">Sign in to ask about your own orders.</p>}
              </div>
            )}
            {turns.map((t, i) => (
              <p
                key={i}
                className={
                  t.role === "user"
                    ? "ml-8 rounded-2xl rounded-br-sm bg-cocoa-900 px-3 py-2 text-sand-50"
                    : t.failed
                      ? "mr-8 rounded-2xl rounded-bl-sm bg-danger-700 px-3 py-2 text-sand-50"
                      : "mr-8 rounded-2xl rounded-bl-sm bg-sand-50 px-3 py-2"
                }
              >
                {t.content}
              </p>
            ))}
            {busy && <p className="mr-8 text-sm text-bark">{ASSISTANT_NAME} is checking…</p>}
          </div>

          <form onSubmit={submit} className="flex items-center gap-2 border-t border-cocoa-900/20 p-3">
            <label className="sr-only" htmlFor="assistant-input">
              Your question
            </label>
            <input
              id="assistant-input"
              ref={input}
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={MAX_CHARS}
              autoComplete="off"
              disabled={!online}
              placeholder={online ? "Type your question" : "You're offline"}
              className="min-h-11 min-w-0 flex-1 rounded-lg border-2 border-cocoa-900/40 bg-sand-50 px-3 text-base focus-visible:border-cocoa-900 focus-visible:outline-none"
            />
            <Button type="submit" variant="dark" disabled={!text.trim() || !online} busy={busy} aria-label="Send question">
              {!busy && <Send aria-hidden className="h-4 w-4" />}
            </Button>
          </form>
        </section>
      )}
      <button
        ref={launcher}
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-expanded={open}
        className="fixed bottom-4 right-4 z-40 flex min-h-12 items-center gap-2 rounded-full bg-tq-400 px-4 font-semibold text-cocoa-950 shadow-lg hover:bg-tq-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sand-50"
      >
        <MessageCircle aria-hidden className="h-5 w-5" />
        Ask {ASSISTANT_NAME}
      </button>
    </>
  );
}
