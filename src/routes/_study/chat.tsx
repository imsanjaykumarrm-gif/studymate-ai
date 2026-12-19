import { createFileRoute } from "@tanstack/react-router";
import { Info, MessageSquarePlus, Send, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { z } from "zod";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useStudy, type ChatMessage } from "@/context/study-context";
import { answerFor, QUICK_PROMPTS } from "@/lib/ai";
import { pageHead } from "@/lib/seo";
import { getTopics } from "@/lib/study-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_study/chat")({
  validateSearch: z.object({ ask: z.string().optional() }),
  head: () => pageHead("AI Chat", "Ask questions about your syllabus and get quick explanations."),
  component: ChatPage,
});

function ChatPage() {
  const { ask } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { currentSubject, chats, setChats } = useStudy();
  const topics = getTopics(currentSubject);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [typing, setTyping] = useState(false);
  const handledAsk = useRef<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  const messages: ChatMessage[] = chats.find((chat) => chat.id === activeId)?.messages ?? [];

  const addMessage = (chatId: string, message: ChatMessage) =>
    setChats((prev) =>
      prev.map((chat) =>
        chat.id === chatId ? { ...chat, messages: [...chat.messages, message] } : chat,
      ),
    );

  const send = (text: string, startNew = false) => {
    const prompt = text.trim();
    if (!prompt) return;
    let chatId = startNew ? null : activeId;
    if (!chatId) {
      const id = `chat-${Date.now()}`;
      chatId = id;
      setChats((prev) => [{ id, title: prompt.slice(0, 48), messages: [] }, ...prev]);
      setActiveId(id);
    }
    const target = chatId;
    addMessage(target, { role: "user", text: prompt });
    setDraft("");
    setTyping(true);
    const reply = answerFor(prompt, currentSubject, topics);
    window.setTimeout(() => {
      addMessage(target, { role: "ai", text: reply });
      setTyping(false);
    }, 700);
  };

  useEffect(() => {
    if (!ask || handledAsk.current === ask) return;
    handledAsk.current = ask;
    send(ask, true);
    void navigate({ to: "/chat", search: {}, replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length, typing]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    send(draft);
  };

  return (
    <div>
      <PageHeader
        title="AI Chat"
        description={`Ask anything about ${currentSubject.name}.`}
        action={
          <Button variant="outline" onClick={() => setActiveId(null)}>
            <MessageSquarePlus className="h-4 w-4" /> New chat
          </Button>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <Card className="order-2 p-3 lg:order-1 lg:self-start">
          <h2 className="px-2 pb-2 pt-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
            Saved chats
          </h2>
          <ul className="space-y-1">
            {chats.map((chat) => (
              <li key={chat.id}>
                <button
                  type="button"
                  onClick={() => setActiveId(chat.id)}
                  aria-current={chat.id === activeId}
                  className={cn(
                    "w-full truncate rounded-lg px-3 py-2 text-left text-sm font-medium outline-hidden transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
                    chat.id === activeId && "bg-accent text-accent-foreground",
                  )}
                >
                  {chat.title}
                </button>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="order-1 flex h-[70vh] min-h-[460px] flex-col overflow-hidden lg:order-2">
          <div className="flex items-center gap-2 border-b bg-accent/60 px-4 py-2.5 text-xs font-medium text-accent-foreground">
            <Info className="h-4 w-4 shrink-0" />
            Answers are based on your uploaded syllabus
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
            {messages.length === 0 && !typing ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-primary text-primary-foreground">
                  <Sparkles className="h-6 w-6" />
                </span>
                <p className="mt-3 font-bold">How can I help you study?</p>
                <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                  Type a question or pick one of the quick buttons below.
                </p>
              </div>
            ) : null}
            {messages.map((message, i) => (
              <div
                key={i}
                className={cn("flex", message.role === "user" ? "justify-end" : "justify-start")}
              >
                <p
                  data-role={message.role}
                  className={cn(
                    "max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                    message.role === "user"
                      ? "rounded-br-md bg-primary text-primary-foreground"
                      : "rounded-bl-md bg-muted text-foreground",
                  )}
                >
                  {message.text}
                </p>
              </div>
            ))}
            {typing ? (
              <div className="flex justify-start">
                <p className="rounded-2xl rounded-bl-md bg-muted px-4 py-2.5 text-sm text-muted-foreground">
                  Thinking…
                </p>
              </div>
            ) : null}
            <div ref={bottom} />
          </div>

          <div className="border-t p-3">
            <div className="mb-2 flex flex-wrap gap-2">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={typing}
                  onClick={() => send(prompt)}
                  className="rounded-full border bg-card px-3 py-1.5 text-xs font-semibold outline-hidden transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
            <form onSubmit={onSubmit} className="flex gap-2">
              <Input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Type your question…"
                aria-label="Message"
                className="h-11"
              />
              <Button type="submit" size="icon" className="h-11 w-11 shrink-0" disabled={typing || !draft.trim()} aria-label="Send message">
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </div>
        </Card>
      </div>
    </div>
  );
}
