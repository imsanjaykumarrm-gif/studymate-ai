import { createFileRoute } from "@tanstack/react-router";
import {
  AlertCircle,
  Check,
  Copy,
  Info,
  MessageSquarePlus,
  Send,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { PageHeader } from "@/components/page-header";
import { EmptyStateIllustration, TypingDots } from "@/components/study-animations";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useStudy, type ChatMessage } from "@/context/study-context";
import { errorMessage, getChatProviders, sendChatMessage, type ChatProvider } from "@/lib/api";
import { pageHead } from "@/lib/seo";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_study/chat")({
  validateSearch: z.object({ ask: z.string().optional() }),
  head: () => pageHead("AI Chat", "Ask questions about your syllabus and get clear explanations."),
  component: ChatPage,
});

const SYLLABUS_PROMPTS = [
  "Summarize my syllabus",
  "Explain each topic briefly",
  "What should I study first?",
];

const GENERAL_PROMPTS = [
  "How can I revise effectively for exams?",
  "Explain active recall simply",
  "Tips for writing high-scoring long answers",
];

const CHAT_PROVIDER_KEY = "ssm-chat-provider";

const CHAT_PROVIDER_OPTIONS: { value: ChatProvider; label: string }[] = [
  { value: "gemini", label: "Gemini" },
  { value: "groq", label: "Groq (fast)" },
  { value: "ollama", label: "Ollama (on this computer)" },
];

const CHAT_PROVIDER_NAMES: Record<ChatProvider, string> = {
  gemini: "Gemini",
  groq: "Groq",
  ollama: "Ollama",
};

function isChatProvider(value: unknown): value is ChatProvider {
  return value === "gemini" || value === "groq" || value === "ollama";
}

function readSavedChatProvider(): ChatProvider {
  if (typeof window === "undefined") return "gemini";
  try {
    const saved = window.localStorage.getItem(CHAT_PROVIDER_KEY);
    if (saved === "gemini" || saved === "groq") return saved;
    return "gemini";
  } catch {
    return "gemini";
  }
}

function getMessageProviderLabel(message: ChatMessage): string | null {
  if (message.role !== "ai") return null;
  if (message.provider && isChatProvider(message.provider)) {
    return CHAT_PROVIDER_NAMES[message.provider];
  }
  if (message.text.startsWith("Sorry, I couldn't respond:")) return null;
  return "Gemini";
}

function ChatPage() {
  const { ask } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { profile, currentSubject, chats, createChat, appendChatMessage, deleteChat } = useStudy();

  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [provider, setProvider] = useState<ChatProvider>(() => readSavedChatProvider());
  const [ollamaAvailable, setOllamaAvailable] = useState(false);
  const [activeRequestProvider, setActiveRequestProvider] = useState<ChatProvider | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const handledAsk = useRef<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const copyTimer = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    getChatProviders()
      .then((status) => {
        if (!active) return;
        const available = Boolean(status.ollamaAvailable);
        setOllamaAvailable(available);
        if (available) {
          try {
            if (window.localStorage.getItem(CHAT_PROVIDER_KEY) === "ollama") {
              setProvider("ollama");
            }
          } catch {
            // Ignore storage access errors
          }
        } else {
          setProvider((current) => (current === "ollama" ? "gemini" : current));
        }
      })
      .catch(() => {
        if (!active) return;
        setOllamaAvailable(false);
        setProvider((current) => (current === "ollama" ? "gemini" : current));
      });
    return () => {
      active = false;
    };
  }, []);

  const availableProviderOptions = ollamaAvailable
    ? CHAT_PROVIDER_OPTIONS
    : CHAT_PROVIDER_OPTIONS.filter((opt) => opt.value !== "ollama");

  useEffect(() => {
    return () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    };
  }, []);

  const handleProviderChange = (next: string) => {
    if (!isChatProvider(next)) return;
    setProvider(next);
    setError("");
    try {
      window.localStorage.setItem(CHAT_PROVIDER_KEY, next);
    } catch {
      // Ignore storage access errors
    }
  };

  const handleCopy = async (text: string, index: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIndex(index);
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopiedIndex(null), 2000);
    } catch {
      toast.error("Could not copy to clipboard.");
    }
  };

  const visibleChats = currentSubject
    ? chats.filter((chat) => chat.subjectId === currentSubject.id || chat.subjectId === null)
    : chats;

  // Keep active chat aligned with the currently selected subject
  useEffect(() => {
    if (!activeId) return;
    const stillVisible = visibleChats.some((chat) => chat.id === activeId);
    if (!stillVisible) setActiveId(null);
  }, [currentSubject?.id, activeId, visibleChats]);

  const activeChat = chats.find((chat) => chat.id === activeId);
  const messages: ChatMessage[] = activeChat?.messages ?? [];

  const send = async (text: string, startNew = false) => {
    const prompt = text.trim();
    if (!prompt || loading) return;

    const chosenProvider = provider;
    setError("");
    setDraft("");
    setLoading(true);
    setActiveRequestProvider(chosenProvider);

    let chatId = startNew ? null : activeId;
    let historyBefore: ChatMessage[] = [];

    try {
      if (!chatId) {
        const created = await createChat({
          title: prompt.slice(0, 48),
          subjectId: currentSubject?.id ?? null,
          messages: [{ role: "user", text: prompt }],
        });
        chatId = created.id;
        setActiveId(created.id);
      } else {
        historyBefore = chats.find((chat) => chat.id === chatId)?.messages ?? [];
        await appendChatMessage(chatId, { role: "user", text: prompt });
      }

      const target = chatId;
      const topicsPayload = (currentSubject?.topics ?? []).map((topic) => ({
        title: topic.title,
        priority: topic.priority,
        summary: topic.summary,
        points: topic.points,
        ...(topic.reason ? { reason: topic.reason } : {}),
      }));

      const { reply, provider: replyProvider } = await sendChatMessage({
        provider: chosenProvider,
        message: prompt,
        history: historyBefore.slice(-16),
        syllabusText: currentSubject?.syllabusText ?? "",
        subject: currentSubject?.name ?? "",
        kind: currentSubject?.kind ?? profile.kind,
        course: currentSubject?.course ?? "",
        degree: currentSubject?.degree ?? "",
        klass: currentSubject?.klass ?? "",
        board: currentSubject?.board ?? "",
        topics: topicsPayload,
      });

      const resolvedProvider: ChatProvider =
        replyProvider && isChatProvider(replyProvider) ? replyProvider : chosenProvider;
      await appendChatMessage(target, { role: "ai", text: reply, provider: resolvedProvider });
    } catch (err) {
      const msg = errorMessage(err, "Could not get a reply from the AI. Please try again.");
      setError(msg);
      if (chatId) {
        await appendChatMessage(chatId, { role: "ai", text: `Sorry, I couldn't respond: ${msg}` });
      }
    } finally {
      setLoading(false);
      setActiveRequestProvider(null);
    }
  };

  useEffect(() => {
    if (!ask || handledAsk.current === ask) return;
    handledAsk.current = ask;
    void send(ask, true);
    void navigate({ to: "/chat", search: {}, replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length, loading]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send(draft);
  };

  const quickPrompts = currentSubject?.syllabusText ? SYLLABUS_PROMPTS : GENERAL_PROMPTS;

  return (
    <div>
      <PageHeader
        title="AI Chat"
        description={
          currentSubject
            ? `Ask questions about ${currentSubject.name} or any general academic topic.`
            : "Ask any general study or academic question, or upload a syllabus on the Dashboard."
        }
        action={
          <Button
            variant="outline"
            onClick={() => {
              setActiveId(null);
              setError("");
            }}
          >
            <MessageSquarePlus className="h-4 w-4" /> New chat
          </Button>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <Card className="order-2 p-3 lg:order-1 lg:self-start">
          <h2 className="px-2 pb-2 pt-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
            Saved chats
          </h2>
          {visibleChats.length === 0 ? (
            <p className="px-2 py-3 text-xs text-muted-foreground">
              Your conversations will appear here.
            </p>
          ) : (
            <ul className="space-y-1">
              {visibleChats.map((chat) => (
                <li key={chat.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveId(chat.id);
                      setError("");
                    }}
                    aria-current={chat.id === activeId}
                    className={cn(
                      "min-w-0 flex-1 truncate rounded-lg px-3 py-2 text-left text-sm font-medium outline-hidden transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
                      chat.id === activeId && "bg-accent text-accent-foreground",
                    )}
                  >
                    {chat.title}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete chat ${chat.title}`}
                    onClick={() => {
                      void deleteChat(chat.id)
                        .then(() => {
                          if (activeId === chat.id) setActiveId(null);
                        })
                        .catch((err) => setError(errorMessage(err, "Could not delete chat.")));
                    }}
                    className="cursor-pointer rounded-md p-1.5 text-muted-foreground opacity-70 transition-opacity hover:bg-destructive/10 hover:text-destructive sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="order-1 flex h-[70vh] min-h-[460px] flex-col overflow-hidden lg:order-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-accent/60 px-4 py-2.5 text-xs font-medium text-accent-foreground">
            <div className="flex min-w-0 items-center gap-2">
              <Info className="h-4 w-4 shrink-0" />
              <span>
                {currentSubject?.syllabusText
                  ? "Syllabus questions use only your uploaded syllabus · General study questions welcome"
                  : "No syllabus uploaded yet · Ask general study & academic questions anytime"}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="text-xs font-semibold text-muted-foreground" id="chat-ai-label">
                AI:
              </span>
              <Select value={provider} onValueChange={handleProviderChange} disabled={loading}>
                <SelectTrigger
                  size="sm"
                  aria-labelledby="chat-ai-label"
                  className="h-8 w-[210px] bg-background text-xs font-medium"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {availableProviderOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value} className="text-xs">
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
            {messages.length === 0 && !loading ? (
              <div className="animate-fade-in flex h-full flex-col items-center justify-center text-center">
                <EmptyStateIllustration variant="chat" />
                <p className="mt-3 text-lg font-bold">How can I help you study?</p>
                <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                  Ask about your syllabus, request topic-by-topic explanations, or ask any academic
                  question.
                </p>
              </div>
            ) : null}
            {messages.map((message, i) => {
              const providerLabel = getMessageProviderLabel(message);
              const isCopied = copiedIndex === i;
              return (
                <div
                  key={i}
                  className={cn(
                    "animate-message-in flex",
                    message.role === "user" ? "justify-end" : "justify-start",
                  )}
                >
                  <div
                    className={cn(
                      "flex max-w-[85%] flex-col",
                      message.role === "user" ? "items-end" : "items-start",
                    )}
                  >
                    <p
                      data-role={message.role}
                      className={cn(
                        "w-fit max-w-full whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed sm:text-[0.95rem]",
                        message.role === "user"
                          ? "rounded-br-md bg-primary text-primary-foreground shadow-sm"
                          : "rounded-bl-md bg-muted text-foreground",
                      )}
                    >
                      {message.text}
                    </p>
                    {message.role === "ai" ? (
                      <div className="mt-1 flex items-center gap-2 px-1 text-[11px] text-muted-foreground">
                        {providerLabel ? <span>Answered by {providerLabel}</span> : null}
                        <button
                          type="button"
                          onClick={() => {
                            void handleCopy(message.text, i);
                          }}
                          aria-label={isCopied ? "Answer copied" : "Copy answer"}
                          className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-medium transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3 w-3" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
            {loading ? (
              <div className="animate-message-in flex justify-start" role="status" aria-live="polite">
                <p className="flex items-center gap-2.5 rounded-2xl rounded-bl-md bg-muted px-4 py-3 text-sm text-muted-foreground">
                  <TypingDots />
                  <span>
                    {activeRequestProvider === "ollama"
                      ? "Ollama is thinking on this computer… This can take a little while."
                      : "Thinking…"}
                  </span>
                </p>
              </div>
            ) : null}
            <div ref={bottom} />
          </div>

          {error ? (
            <p
              role="alert"
              className="mx-3 mb-2 flex items-start gap-2 rounded-xl bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </p>
          ) : null}

          <div className="border-t p-3">
            <div className="mb-2 flex flex-wrap gap-2">
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    void send(prompt);
                  }}
                  className="cursor-pointer rounded-full border bg-card px-3 py-1.5 text-xs font-semibold outline-hidden transition-[color,background-color,border-color,transform] duration-150 hover:border-primary/40 hover:bg-accent active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
            <form onSubmit={onSubmit} className="flex gap-2">
              <Input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Ask a study or syllabus question…"
                aria-label="Message"
                disabled={loading}
                className="h-11"
              />
              <Button
                type="submit"
                size="icon"
                className="h-11 w-11 shrink-0"
                disabled={loading || !draft.trim()}
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </div>
        </Card>
      </div>
    </div>
  );
}
