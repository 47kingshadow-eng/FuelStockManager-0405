import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  ArrowUp,
  Bot,
  Droplet,
  FileText,
  History,
  LoaderCircle,
  MessageCircle,
  X,
} from "lucide-react";
import {
  assistantHistoryLimit,
  assistantQuestionLimit,
  assistantShortcuts,
} from "../../../shared/assistant";
import { assistantOptions } from "../../queries/assistant";
import { errorText } from "../../lib/fuel-data";

type Exchange = {
  question: string;
  answer: string;
  mode: "guided" | "ai";
  notice?: string;
};
const icons = { stock: Droplet, transactions: History, receipts: FileText };

export function FuelAssistant() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<Exchange[]>([]);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const id = useId();
  const widget = useRef<HTMLDivElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scroll = useRef<HTMLElement>(null);
  const submitting = useRef(false);
  const query = useMutation(assistantOptions());
  const close = () => {
    launcher.current?.focus();
    setOpen(false);
  };
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape" && widget.current?.contains(document.activeElement)) {
        event.stopPropagation();
        close();
      }
    };
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [open]);

  useEffect(() => {
    if (open && scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [open, history, pending, error]);

  async function ask(question: string) {
    const text = question.trim();
    if (!text || submitting.current) return;
    submitting.current = true;
    setError("");
    setPending(text);
    setInput("");
    try {
      const reply = await query.mutateAsync({
        question: text,
        history: history
          .slice(-assistantHistoryLimit)
          .map(({ question, answer }) => ({ question, answer })),
      });
      setHistory((list) => [...list.slice(-23), { question: text, ...reply }]);
    } catch (e) {
      setError(errorText(e));
      setInput((current) => current || text);
    } finally {
      submitting.current = false;
      setPending("");
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void ask(input);
  }
  const latest = history[history.length - 1];
  const lastNotice = latest?.notice;
  const announced = latest?.answer ?? "";
  return (
    <div className="assistant-widget" ref={widget}>
      {open && (
        <section id={id} aria-labelledby={`${id}-title`} className="assistant-panel">
          <header className="assistant-header">
            <span className="assistant-symbol">
              <Bot size={22} aria-hidden="true" />
            </span>
            <div>
              <h2 id={`${id}-title`}>Assistant carburant</h2>
              <p>Fuel Stock Manager · Lecture seule</p>
            </div>
            <button
              type="button"
              className="assistant-close"
              aria-label="Fermer l’assistant"
              onClick={close}
            >
              <X size={20} />
            </button>
          </header>
          {lastNotice && (
            <p className="assistant-notice">
              <strong>Mode guidé</strong>
              <span>{lastNotice}</span>
            </p>
          )}
          <section className="assistant-thread" ref={scroll} aria-label="Conversation">
            <div className="assistant-reply assistant-intro">
              <strong>Bonjour !</strong>
              <p>Posez une question sur votre stock, vos transactions ou vos justificatifs.</p>
            </div>
            {history.map(({ question, answer }, i) => (
              <div className="assistant-exchange" key={i}>
                <p className="assistant-question">
                  <span className="sr-only">Vous : </span>
                  {question}
                </p>
                <p className="assistant-reply">
                  <span className="sr-only">Assistant : </span>
                  {answer}
                </p>
              </div>
            ))}
            {pending && (
              <div className="assistant-exchange">
                <p className="assistant-question">{pending}</p>
                <output className="assistant-reply assistant-wait">
                  <LoaderCircle size={16} aria-hidden="true" /> Recherche en cours…
                </output>
              </div>
            )}
            {error && (
              <p className="assistant-error" role="alert">
                {error}
              </p>
            )}
          </section>
          <div className="assistant-shortcuts" aria-label="Questions rapides">
            {Object.entries(assistantShortcuts).map(([key, item]) => {
              const Icon = icons[key as keyof typeof icons];
              return (
                <button
                  key={key}
                  type="button"
                  disabled={Boolean(pending)}
                  onClick={() => void ask(item.question)}
                >
                  <Icon size={14} aria-hidden="true" />
                  {item.label}
                </button>
              );
            })}
          </div>
          <form onSubmit={submit} className="assistant-form">
            <div className="assistant-compose">
              <textarea
                ref={inputRef}
                id={`${id}-input`}
                aria-label="Votre question"
                placeholder="Écrivez votre question…"
                value={input}
                rows={2}
                maxLength={assistantQuestionLimit}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void ask(input);
                  }
                }}
              />
              <button
                type="submit"
                className="assistant-send"
                aria-label="Envoyer la question"
                disabled={Boolean(pending) || !input.trim()}
              >
                <ArrowUp size={19} />
              </button>
            </div>
            <p>Ne partagez pas de mot de passe ni de donnée sensible.</p>
          </form>
          <span className="sr-only" aria-live="polite" aria-atomic="true">
            {announced}
          </span>
        </section>
      )}
      <button
        type="button"
        ref={launcher}
        className="assistant-launch"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          if (open) close();
          else {
            setOpen(true);
            requestAnimationFrame(() => {
              if (window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus();
            });
          }
        }}
      >
        {open ? <X size={20} aria-hidden="true" /> : <MessageCircle size={20} aria-hidden="true" />}
        <span>{open ? "Fermer" : "Assistant"}</span>
      </button>
    </div>
  );
}
