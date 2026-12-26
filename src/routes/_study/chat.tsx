import { createFileRoute } from "@tanstack/react-router";
import {
  AlertCircle,
  Info,
  MessageSquarePlus,
  Send,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";

import { PageHeader } from "@/components/page-header";
import { EmptyStateIllustration, TypingDots } from "@/components/study-animations";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useStudy, type ChatMessage } from "@/context/study-context";
import { errorMessage, sendChatMessage } from "@/lib/api";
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

function ChatPage() {
  const { ask } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { profile, currentSubject, chats, createChat, appendChatMessage, deleteChat } = useStudy();

  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const handledAsk = useRef<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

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

    setError("");
    setDraft("");
    setLoading(true);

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

      const { reply } = await sendChatMessage({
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

      await appendChatMessage(target, { role: "ai", text: reply });
    } catch (err) {
      const msg = errorMessage(err, "Could not get a reply from the AI. Please try again.");
      setError(msg);
      if (chatId) {
        await appendChatMessage(chatId, { role: "ai", text: `Sorry, I couldn't respond: ${msg}` });
      }
    } finally {
      setLoading(false);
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
          <div className="flex items-center gap-2 border-b bg-accent/60 px-4 py-2.5 text-xs font-medium text-accent-foreground">
            <Info className="h-4 w-4 shrink-0" />
            {currentSubject?.syllabusText
              ? "Syllabus questions use only your uploaded syllabus · General study questions welcome"
              : "No syllabus uploaded yet · Ask general study & academic questions anytime"}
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
            {messages.map((message, i) => (
              <div
                key={i}
                className={cn(
                  "animate-message-in flex",
                  message.role === "user" ? "justify-end" : "justify-start",
                )}
              >
                <p
                  data-role={message.role}
                  className={cn(
                    "max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed sm:text-[0.95rem]",
                    message.role === "user"
                      ? "rounded-br-md bg-primary text-primary-foreground shadow-sm"
                      : "rounded-bl-md bg-muted text-foreground",
                  )}
                >
                  {message.text}
                </p>
              </div>
            ))}
            {loading ? (
              <div className="animate-message-in flex justify-start" role="status" aria-live="polite">
                <p className="flex items-center gap-2.5 rounded-2xl rounded-bl-md bg-muted px-4 py-3 text-sm text-muted-foreground">
                  <TypingDots />
                  <span>Thinking…</span>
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
