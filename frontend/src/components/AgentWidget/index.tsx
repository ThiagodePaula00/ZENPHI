"use client";

import {
  IconAlertCircle,
  IconArrowLeft,
  IconArrowUp,
  IconChevronRight,
  IconCreditCard,
  IconMessageCircle,
  IconPackage,
  IconPhoto,
  IconPlus,
  IconShoppingBag,
  IconSparkles,
  IconTrash,
  IconX,
} from "@tabler/icons-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import type { ProductDetail, ProductSize } from "../../lib/api";
import { publicUploadUrl } from "../../lib/api";
import {
  AGENT_MAX_LENGTH,
  AGENT_QUICK_ACTIONS,
  deleteAgentSession,
  safeCheckoutDestination,
  sendAgentMessage,
  type AgentAction,
  type AgentCart,
  type AgentCartItem,
  type AgentCheckoutPayload,
  type AgentOrder,
  type AgentProduct,
} from "../../lib/agent";
import {
  closeAgentChat,
  openAgentChat,
  useAgentChatOpen,
} from "../../lib/agentChat";
import {
  ApiError,
  apiFetch,
  useAuth,
  type PublicUser,
} from "../../lib/auth";
import { setBagCount } from "../../lib/bag";
import { formatPrice, sizeLabel } from "../../lib/catalog";
import { formatOrderDate } from "../../lib/orders";
import { notifyError } from "../../lib/toast";
import AnimatedDialog from "../AnimatedDialog";

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  action?: AgentAction;
};

type ChatSession = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  remainingTurns: number;
};

type ChatStore = {
  sessions: ChatSession[];
  activeId: string;
};

const STORAGE_PREFIX = "zenphi-agent-chats-v1:";
const MAX_SESSIONS = 30;
const MAX_TURNS = 15;
const LIMIT_MESSAGE =
  "Você atingiu o limite de 15 mensagens nesta sessão. Inicie uma nova conversa.";
const CHAT_FONT =
  "var(--font-space-grotesk), var(--font-dm-sans), system-ui, sans-serif";

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === "x" ? random : (random & 0x3) | 0x8;

    return value.toString(16);
  });
}

function createSession(): ChatSession {
  const now = Date.now();

  return {
    id: newId(),
    title: "Nova conversa",
    createdAt: now,
    updatedAt: now,
    messages: [],
    remainingTurns: MAX_TURNS,
  };
}

function titleFromMessage(message: string): string {
  const clean = message.replace(/\s+/g, " ").trim();

  return clean.length > 38 ? `${clean.slice(0, 38)}…` : clean || "Nova conversa";
}

function formatChatDate(value: number): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isAgentAction(value: unknown): value is AgentAction {
  if (!isRecord(value) || typeof value.type !== "string") return false;
  if (!isRecord(value.payload)) return false;

  switch (value.type) {
    case "PRODUCT_RESULTS":
      return Array.isArray(value.payload.items);
    case "CART_UPDATED":
      return Array.isArray(value.payload.items);
    case "ORDER_STATUS":
      return Array.isArray(value.payload.orders);
    case "CHECKOUT_READY":
      return typeof value.payload.initPoint === "string";
    default:
      return false;
  }
}

function parseSessions(raw: string | null): ChatSession[] {
  if (!raw) return [];

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!Array.isArray(parsed)) return [];

    const sessions: ChatSession[] = [];

    for (const item of parsed) {
      if (!isRecord(item)) continue;
      if (typeof item.id !== "string" || typeof item.title !== "string") continue;
      if (!Array.isArray(item.messages)) continue;

      const messages: ChatMessage[] = [];

      for (const message of item.messages) {
        if (!isRecord(message)) continue;
        if (message.role !== "user" && message.role !== "assistant") continue;
        if (typeof message.text !== "string") continue;

        messages.push({
          id: typeof message.id === "string" ? message.id : newId(),
          role: message.role,
          text: message.text,
          ...(isAgentAction(message.action) ? { action: message.action } : {}),
        });
      }

      sessions.push({
        id: item.id,
        title: item.title,
        createdAt:
          typeof item.createdAt === "number" ? item.createdAt : Date.now(),
        updatedAt:
          typeof item.updatedAt === "number" ? item.updatedAt : Date.now(),
        messages: messages.slice(-40),
        remainingTurns:
          typeof item.remainingTurns === "number"
            ? Math.max(0, Math.min(MAX_TURNS, Math.floor(item.remainingTurns)))
            : MAX_TURNS,
      });

      if (sessions.length >= MAX_SESSIONS) break;
    }

    return sessions.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

function stockLabel(stock: number): string {
  if (stock <= 0) return "Esgotado";
  if (stock <= 5) return `Últimas ${stock} ${stock === 1 ? "unidade" : "unidades"}`;

  return "Em estoque";
}

function normalizeProductDetail(product: ProductDetail): ProductDetail {
  return {
    ...product,
    imageUrl: product.imageUrl ? publicUploadUrl(product.imageUrl) : null,
    images: product.images.map((image) => ({
      ...image,
      url: publicUploadUrl(image.url),
    })),
  };
}

function ModalShell({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  return (
    <AnimatedDialog
      open={open}
      onClose={closeAgentChat}
      overlayClassName="fixed inset-0 z-[3000] flex items-stretch justify-center bg-scrim/65 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      panelClassName="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-background text-foreground shadow-[0_25px_80px_rgba(0,0,0,0.35)] sm:h-[min(740px,calc(100dvh-3rem))] sm:w-[min(1080px,calc(100vw-3rem))] sm:rounded-2xl sm:border sm:border-border"
      ariaLabelledBy="agent-chat-title"
    >
      {children}
    </AnimatedDialog>
  );
}

export default function AgentWidget() {
  const open = useAgentChatOpen();
  const pathname = usePathname();
  const { status, user } = useAuth();
  const [heroVisible, setHeroVisible] = useState(false);

  useEffect(() => {
    if (pathname !== "/") return;

    const hero = document.getElementById("featured-images");

    if (!hero) return;

    let frame = 0;

    const update = () => {
      frame = 0;
      const rect = hero.getBoundingClientRect();

      setHeroVisible(
        rect.top < window.innerHeight && rect.bottom > window.innerHeight - 96,
      );
    };

    const requestUpdate = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", requestUpdate);

    return () => {
      window.removeEventListener("scroll", requestUpdate);
      window.removeEventListener("resize", requestUpdate);

      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [pathname]);

  const overHero = pathname === "/" && heroVisible;

  return (
    <>
      {!open ? (
      <button
        type="button"
        onClick={openAgentChat}
        className={`fixed right-4 z-40 grid cursor-pointer place-items-center rounded-full transition-[transform,background-color,color,border-color,box-shadow] duration-200 hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-4 ${
          overHero
            ? "bottom-4 size-12 border border-media-foreground bg-transparent text-media-foreground hover:bg-media-foreground hover:text-media-contrast focus-visible:outline-media-foreground max-[860px]:bottom-4 min-[861px]:bottom-[calc(clamp(30px,4vw,44px)_-_3px)] min-[861px]:right-6 min-[861px]:size-13"
            : "bottom-4 size-12 bg-foreground text-background shadow-[0_12px_30px_rgba(0,0,0,0.28)] focus-visible:outline-foreground sm:right-6 sm:bottom-6 sm:size-13"
        }`}
        aria-label="Abrir assistente de compras"
        title="Assistente de compras"
      >
        <IconSparkles className="size-5.5" stroke={1.75} aria-hidden="true" />
      </button>
      ) : null}

    <ModalShell open={open}>
      {status === "authenticated" && user ? (
        <ChatWorkspace key={user.id} user={user} />
      ) : (
        <AuthGate status={status} pathname={pathname} />
      )}
    </ModalShell>
    </>
  );
}

function AuthGate({
  status,
  pathname,
}: {
  status: "loading" | "authenticated" | "anonymous";
  pathname: string | null;
}) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeAgentChat();
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div
      className="flex min-h-0 flex-1 flex-col"
      style={{ fontFamily: CHAT_FONT }}
    >
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4 sm:px-5">
        <span className="grid size-8 place-items-center rounded-full bg-foreground text-background">
          <IconSparkles className="size-4" stroke={1.75} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[0.55rem] uppercase tracking-[0.18em] text-foreground-muted">
            Assistente de compras
          </p>
          <h2 id="agent-chat-title" className="mt-0.5 flex items-center">
            <span
              className="block aspect-854/369 h-4 bg-current mask-contain mask-center mask-no-repeat mask-[url('/logo.svg')]"
              aria-hidden="true"
            />
            <span className="sr-only">ZENϕ</span>
          </h2>
        </div>
        <button
          type="button"
          className="grid size-9 cursor-pointer place-items-center rounded-full border border-border text-foreground transition-colors hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          aria-label="Fechar chat"
          onClick={closeAgentChat}
        >
          <IconX className="size-4.5" stroke={1.75} aria-hidden="true" />
        </button>
      </header>

      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-foreground/[0.07] text-foreground">
          <IconSparkles className="size-6" stroke={1.6} aria-hidden="true" />
        </span>
        <div>
          <p className="text-base font-medium">Entre para conversar</p>
          <p className="mt-2 text-sm leading-relaxed text-foreground-muted">
            {status === "loading"
              ? "Verificando sua sessão..."
              : "O assistente usa seu carrinho e seus pedidos. Faça login para continuar."}
          </p>
        </div>
        {status === "anonymous" ? (
          <Link
            data-press-feedback
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-foreground px-6 text-[0.62rem] uppercase tracking-[0.16em] text-background no-underline transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            href={`/entrar?next=${encodeURIComponent(pathname || "/")}`}
            onClick={closeAgentChat}
          >
            Entrar na conta
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function ChatWorkspace({ user }: { user: PublicUser }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const [store, setStore] = useState<ChatStore>(() => {
    if (typeof window === "undefined") {
      const fresh = createSession();
      return { sessions: [fresh], activeId: fresh.id };
    }

    const loaded = parseSessions(
      window.localStorage.getItem(`${STORAGE_PREFIX}${user.id}`),
    );
    const sessions = loaded.length > 0 ? loaded : [createSession()];

    return { sessions, activeId: sessions[0].id };
  });
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<AgentProduct | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 639px)");
    const updateViewport = () => setIsMobileViewport(media.matches);

    updateViewport();
    media.addEventListener("change", updateViewport);

    return () => media.removeEventListener("change", updateViewport);
  }, []);

  const { sessions, activeId } = store;
  const activeSession = useMemo(
    () => sessions.find((session) => session.id === activeId) ?? null,
    [sessions, activeId],
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(
        `${STORAGE_PREFIX}${user.id}`,
        JSON.stringify(sessions.slice(0, MAX_SESSIONS)),
      );
    } catch {
      // Storage full or unavailable: the chat still works in memory.
    }
  }, [sessions, user.id]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (preview) {
        setPreview(null);
      } else if (mobileHistoryOpen) {
        setMobileHistoryOpen(false);
      } else {
        closeAgentChat();
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [preview, mobileHistoryOpen]);

  useEffect(() => {
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);

    return () => window.clearTimeout(timer);
  }, [activeId]);

  useEffect(() => {
    const element = scrollRef.current;

    if (!element) return;

    element.scrollTop = element.scrollHeight;
  }, [activeId, activeSession?.messages.length, sending, error]);

  function updateSessions(
    updater: (current: ChatSession[]) => ChatSession[],
  ) {
    setStore((current) => ({
      ...current,
      sessions: updater(current.sessions),
    }));
  }

  function startNewChat() {
    const fresh = createSession();

    setStore((current) => ({
      sessions: [fresh, ...current.sessions].slice(0, MAX_SESSIONS),
      activeId: fresh.id,
    }));
    setPreview(null);
    setError(null);
    setInput("");
    setMobileHistoryOpen(false);
  }

  async function deleteSession(id: string) {
    if (deletingId) return;

    setDeletingId(id);

    try {
      await deleteAgentSession(id);
    } catch (caught) {
      notifyError(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível excluir a conversa.",
      );
      setDeletingId(null);
      setConfirmingId(null);
      return;
    }

    setStore((current) => {
      const remaining = current.sessions.filter((session) => session.id !== id);

      if (remaining.length === 0) {
        const fresh = createSession();
        return { sessions: [fresh], activeId: fresh.id };
      }

      return {
        sessions: remaining,
        activeId: current.activeId === id ? remaining[0].id : current.activeId,
      };
    });

    if (id === activeId) {
      setPreview(null);
      setError(null);
      setInput("");
    }

    setDeletingId(null);
    setConfirmingId(null);
  }

  function selectSession(id: string) {
    setStore((current) => ({ ...current, activeId: id }));
    setPreview(null);
    setError(null);
    setMobileHistoryOpen(false);
  }

  function applyAction(action: AgentAction) {
    if (action.type === "CART_UPDATED") {
      const count = Number(action.payload.itemCount);

      if (Number.isFinite(count)) setBagCount(count);
    }
  }

  async function submitMessage(rawText?: string) {
    if (!activeSession || sending) return;

    if (activeSession.remainingTurns <= 0) {
      setError(LIMIT_MESSAGE);
      return;
    }

    const text = (rawText ?? input).replace(/\s+/g, " ").trim();

    if (!text) return;

    if (text.length > AGENT_MAX_LENGTH) {
      setError(`A mensagem pode ter no máximo ${AGENT_MAX_LENGTH} caracteres.`);
      return;
    }

    const sessionId = activeSession.id;
    const userMessage: ChatMessage = {
      id: newId(),
      role: "user",
      text,
    };

    setInput("");
    setError(null);
    setSending(true);
    updateSessions((current) =>
      current.map((session) =>
        session.id === sessionId
          ? {
              ...session,
              title:
                session.messages.length === 0
                  ? titleFromMessage(text)
                  : session.title,
              messages: [...session.messages, userMessage],
              updatedAt: Date.now(),
            }
          : session,
      ),
    );

    try {
      const response = await sendAgentMessage(text, sessionId);
      const assistantMessage: ChatMessage = {
        id: newId(),
        role: "assistant",
        text: response.reply,
        ...(response.action ? { action: response.action } : {}),
      };

      updateSessions((current) =>
        current.map((session) =>
          session.id === sessionId
            ? {
                ...session,
                messages: [...session.messages, assistantMessage],
                remainingTurns: response.remainingTurns,
                updatedAt: Date.now(),
              }
            : session,
        ),
      );

      if (response.action) applyAction(response.action);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível falar com o assistente agora.",
      );
    } finally {
      setSending(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitMessage();
  }

  function goToCheckout(payload: AgentCheckoutPayload) {
    const destination = safeCheckoutDestination(payload.initPoint);

    if (!destination) {
      notifyError("Link de pagamento inválido.");
      return;
    }

    window.location.assign(destination);
  }

  const remainingTurns = activeSession?.remainingTurns ?? MAX_TURNS;
  const canSend = remainingTurns > 0 && !sending;

  return (
    <div
      className="relative flex min-h-0 flex-1"
      style={{ fontFamily: CHAT_FONT }}
    >
      {mobileHistoryOpen ? (
        <button
          type="button"
          className="absolute inset-0 z-20 cursor-default bg-scrim/40 sm:hidden"
          aria-label="Fechar histórico de conversas"
          onClick={() => setMobileHistoryOpen(false)}
        />
      ) : null}

      <aside
        id="agent-chat-history"
        className={`flex w-[236px] shrink-0 flex-col border-r border-border bg-background transition-transform duration-300 ease-out motion-reduce:transition-none max-sm:absolute max-sm:inset-y-0 max-sm:left-0 max-sm:z-30 max-sm:w-[82%] max-sm:max-w-[280px] max-sm:shadow-2xl sm:translate-x-0 ${
          mobileHistoryOpen
            ? "translate-x-0"
            : "-translate-x-full pointer-events-none sm:pointer-events-auto"
        }`}
        aria-hidden={
          isMobileViewport && !mobileHistoryOpen ? true : undefined
        }
        inert={isMobileViewport && !mobileHistoryOpen}
        aria-label="Histórico de conversas"
      >
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="grid size-10 cursor-pointer place-items-center rounded-full border border-border text-xl leading-none text-foreground transition-colors hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground sm:hidden"
              aria-label="Fechar histórico de conversas"
              aria-controls="agent-chat-history"
              aria-expanded={mobileHistoryOpen}
              onClick={() => setMobileHistoryOpen(false)}
            >
              <span aria-hidden="true">←</span>
            </button>
            <span className="text-[0.58rem] uppercase tracking-[0.18em] text-foreground-muted">
              Conversas
            </span>
          </div>
          <button
            type="button"
            className="grid size-10 cursor-pointer place-items-center rounded-full border border-border text-foreground transition-colors hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            aria-label="Nova conversa"
            title="Nova conversa"
            onClick={startNewChat}
          >
            <IconPlus className="size-4" stroke={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {sessions.length === 0 ? (
            <p className="px-3 py-4 text-xs leading-relaxed text-foreground-muted">
              Nenhuma conversa ainda.
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {sessions.map((session) => {
                const active = session.id === activeId;

                return (
                  <li key={session.id}>
                    {confirmingId === session.id ? (
                      <div
                        className="rounded-xl border border-border bg-background p-2.5"
                        role="group"
                        aria-label={`Excluir conversa ${session.title}`}
                      >
                        <p className="text-xs font-medium">Excluir conversa?</p>
                        <p className="mt-1 truncate text-[0.55rem] text-foreground-muted">
                          {session.title}
                        </p>
                        <div className="mt-2 flex gap-2">
                          <button
                            type="button"
                            className="min-h-8 flex-1 cursor-pointer rounded-full border border-border px-2 text-[0.55rem] uppercase tracking-[0.1em] text-foreground transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40"
                            disabled={deletingId === session.id}
                            onClick={() => setConfirmingId(null)}
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            className="min-h-8 flex-1 cursor-pointer rounded-full bg-foreground px-2 text-[0.55rem] uppercase tracking-[0.1em] text-background transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40"
                            disabled={deletingId === session.id}
                            onClick={() => void deleteSession(session.id)}
                          >
                            {deletingId === session.id ? "Excluindo..." : "Excluir"}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        className={`flex items-center gap-1 rounded-xl pr-1.5 transition-colors ${
                          active
                            ? "bg-background shadow-sm ring-1 ring-border"
                            : "hover:bg-background/70"
                        }`}
                      >
                        <button
                          type="button"
                          className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1 rounded-xl px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                          aria-current={active ? "true" : undefined}
                          onClick={() => selectSession(session.id)}
                        >
                          <span className="flex items-center gap-2">
                            <IconMessageCircle
                              className="size-3.5 shrink-0 text-foreground"
                              stroke={1.75}
                              aria-hidden="true"
                            />
                            <span className="min-w-0 truncate text-xs font-medium">
                              {session.title}
                            </span>
                          </span>
                          <span className="pl-5.5 text-[0.55rem] text-foreground-muted">
                            {formatChatDate(session.updatedAt)}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-foreground-muted transition-colors hover:bg-foreground/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                          aria-label={`Excluir conversa ${session.title}`}
                          title="Excluir conversa"
                          onClick={() => setConfirmingId(session.id)}
                        >
                          <IconTrash
                            className="size-3.5"
                            stroke={1.75}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4 sm:px-5">
          <button
            type="button"
            className="grid size-10 cursor-pointer place-items-center rounded-full border border-border text-xl leading-none text-foreground transition-colors hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground sm:hidden"
            aria-label="Abrir histórico de conversas"
            aria-controls="agent-chat-history"
            aria-expanded={mobileHistoryOpen}
            onClick={() => setMobileHistoryOpen(true)}
          >
            <span aria-hidden="true">→</span>
          </button>

          <span className="hidden size-8 place-items-center rounded-full bg-foreground text-background sm:grid">
            <IconSparkles className="size-4" stroke={1.75} aria-hidden="true" />
          </span>

          <div className="min-w-0 flex-1">
            <p className="text-[0.52rem] uppercase tracking-[0.18em] text-foreground-muted">
              Assistente de compras
            </p>
            <h2
              id="agent-chat-title"
              className="truncate text-sm font-medium"
              style={{ fontFamily: "var(--font-michroma), sans-serif" }}
            >
              {activeSession?.title ?? "Nova conversa"}
            </h2>
          </div>

          <button
            type="button"
            className="grid size-9 cursor-pointer place-items-center rounded-full border border-border text-foreground transition-colors hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
            aria-label="Fechar chat"
            onClick={closeAgentChat}
          >
            <IconX className="size-4.5" stroke={1.75} aria-hidden="true" />
          </button>
        </header>

        <div
          ref={scrollRef}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6"
        >
          {!activeSession || activeSession.messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-2 text-center">
              <span className="grid size-12 place-items-center rounded-full bg-foreground/[0.07] text-foreground">
                <IconSparkles className="size-5.5" stroke={1.6} aria-hidden="true" />
              </span>
              <div>
                <p className="text-base font-medium">Como posso ajudar?</p>
                <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-foreground-muted">
                  Busque produtos, monte seu carrinho, finalize a compra ou
                  acompanhe seus pedidos.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              {activeSession.messages.map((message) => (
                <MessageRow
                  key={message.id}
                  message={message}
                  onPreview={setPreview}
                  onCheckout={goToCheckout}
                  onChooseVariant={(product, size, color) =>
                    void submitMessage(
                      `Quero ${product.name} na cor ${color} e tamanho ${size.toUpperCase()}.`,
                    )
                  }
                  sending={sending}
                />
              ))}
            </div>
          )}

          {sending ? (
            <div className="mt-5 flex items-start gap-2.5" aria-live="polite">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-foreground text-background">
                <IconSparkles className="size-3.5" stroke={1.75} aria-hidden="true" />
              </span>
              <div className="flex items-center gap-1.5 pt-1.5">
                <span className="size-1.5 animate-pulse rounded-full bg-foreground/50" />
                <span className="size-1.5 animate-pulse rounded-full bg-foreground/50 [animation-delay:150ms]" />
                <span className="size-1.5 animate-pulse rounded-full bg-foreground/50 [animation-delay:300ms]" />
              </div>
            </div>
          ) : null}

          {error ? (
            <div
              className="mt-4 flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2.5 text-xs leading-relaxed text-foreground"
              role="alert"
            >
              <IconAlertCircle
                className="mt-0.5 size-4 shrink-0 text-red-600"
                stroke={1.75}
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          ) : null}
        </div>

        <footer className="shrink-0 border-t border-border bg-background px-4 py-3 sm:px-6">
          <div className="-mx-1.5 -mt-1.5 mb-1 flex gap-2 overflow-x-auto px-1.5 pt-1.5 pb-1.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {AGENT_QUICK_ACTIONS.map((action) => (
              <button
                key={action.label}
                type="button"
                className="shrink-0 cursor-pointer rounded-full border border-border bg-background px-3 py-1.5 text-[0.58rem] uppercase tracking-[0.1em] text-foreground transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40 max-sm:text-[0.55rem]"
                disabled={!canSend}
                onClick={() => void submitMessage(action.message)}
              >
                {action.label}
              </button>
            ))}
          </div>

          {remainingTurns <= 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-border bg-foreground/[0.03] px-4 py-3 text-center">
              <p className="text-xs leading-relaxed text-foreground-muted">
                {LIMIT_MESSAGE}
              </p>
              <button
                type="button"
                className="min-h-9 cursor-pointer rounded-full bg-foreground px-4 text-[0.58rem] uppercase tracking-[0.14em] text-background transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                onClick={startNewChat}
              >
                Nova conversa
              </button>
            </div>
          ) : (
            <form className="flex items-center gap-2" onSubmit={onSubmit}>
              <div className="relative min-w-0 flex-1">
                <label className="sr-only" htmlFor="agent-chat-input">
                  Mensagem para o assistente
                </label>
                <input
                  ref={inputRef}
                  id="agent-chat-input"
                  className="h-11 w-full rounded-full border border-border bg-foreground/[0.04] px-4 pr-16 text-base text-foreground outline-none transition-colors placeholder:text-foreground-muted/80 focus:border-foreground disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
                  type="text"
                  value={input}
                  maxLength={AGENT_MAX_LENGTH}
                  autoComplete="off"
                  enterKeyHint="send"
                  placeholder="O que você está procurando?"
                  disabled={sending}
                  onChange={(event) => {
                    setInput(event.target.value.slice(0, AGENT_MAX_LENGTH));
                    if (error) setError(null);
                  }}
                />
                <span
                  className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-[0.55rem] tabular-nums text-foreground-muted"
                  aria-hidden="true"
                >
                  {input.length}/{AGENT_MAX_LENGTH}
                </span>
              </div>
              <button
                type="submit"
                className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-foreground text-background transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-35"
                disabled={!canSend || input.trim().length === 0}
                aria-label="Enviar mensagem"
              >
                <IconArrowUp className="size-5" stroke={1.75} aria-hidden="true" />
              </button>
            </form>
          )}
        </footer>
      </section>

      {preview ? (
        <ProductPreview
          key={preview.slug}
          product={preview}
          onClose={() => setPreview(null)}
        />
      ) : null}
    </div>
  );
}

function MessageRow({
  message,
  onPreview,
  onCheckout,
  onChooseVariant,
  sending,
}: {
  message: ChatMessage;
  onPreview: (product: AgentProduct) => void;
  onCheckout: (payload: AgentCheckoutPayload) => void;
  onChooseVariant: (
    product: AgentProduct,
    size: ProductSize,
    color: string,
  ) => void;
  sending: boolean;
}) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[86%] rounded-2xl rounded-br-md bg-foreground px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap text-background">
          {message.text}
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-foreground text-background">
        <IconSparkles className="size-3.5" stroke={1.75} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">
          {message.text}
        </p>
        {message.action ? (
          <ActionCard
            action={message.action}
            onPreview={onPreview}
            onCheckout={onCheckout}
            onChooseVariant={onChooseVariant}
            sending={sending}
          />
        ) : null}
      </div>
    </div>
  );
}

function ActionCard({
  action,
  onPreview,
  onCheckout,
  onChooseVariant,
  sending,
}: {
  action: AgentAction;
  onPreview: (product: AgentProduct) => void;
  onCheckout: (payload: AgentCheckoutPayload) => void;
  onChooseVariant: (
    product: AgentProduct,
    size: ProductSize,
    color: string,
  ) => void;
  sending: boolean;
}) {
  if (action.type === "PRODUCT_RESULTS") {
    return (
      <ProductResults
        products={Array.isArray(action.payload.items) ? action.payload.items : []}
        onPreview={onPreview}
        onChooseVariant={onChooseVariant}
        sending={sending}
      />
    );
  }

  if (action.type === "CART_UPDATED") {
    return <CartCard cart={action.payload} />;
  }

  if (action.type === "CHECKOUT_READY") {
    return <CheckoutCard payload={action.payload} onCheckout={onCheckout} />;
  }

  return (
    <OrdersCard
      orders={Array.isArray(action.payload.orders) ? action.payload.orders : []}
    />
  );
}

function ProductResults({
  products,
  onPreview,
  onChooseVariant,
  sending,
}: {
  products: AgentProduct[];
  onPreview: (product: AgentProduct) => void;
  onChooseVariant: (
    product: AgentProduct,
    size: ProductSize,
    color: string,
  ) => void;
  sending: boolean;
}) {
  if (products.length === 0) return null;

  return (
    <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-3">
      {products.map((product) => (
        <ProductResultCard
          key={product.id}
          product={product}
          onPreview={onPreview}
          onChooseVariant={onChooseVariant}
          sending={sending}
        />
      ))}
    </div>
  );
}

function ProductResultCard({
  product,
  onPreview,
  onChooseVariant,
  sending,
}: {
  product: AgentProduct;
  onPreview: (product: AgentProduct) => void;
  onChooseVariant: (
    product: AgentProduct,
    size: ProductSize,
    color: string,
  ) => void;
  sending: boolean;
}) {
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  const [selectedSize, setSelectedSize] = useState<ProductSize | null>(null);
  const variants = (Array.isArray(product.variants) ? product.variants : [])
    .filter((variant) => variant.stockQuantity > 0)
    .filter(
      (variant, index, all) =>
        all.findIndex(
          (candidate) =>
            candidate.size === variant.size &&
            candidate.colorName.toLocaleLowerCase("pt-BR") ===
              variant.colorName.toLocaleLowerCase("pt-BR"),
        ) === index,
    );
  const colors = Array.from(
    new Map(
      variants.map((variant) => [
        variant.colorName.toLocaleLowerCase("pt-BR"),
        variant,
      ]),
    ).values(),
  );
  const sizes = selectedColor
    ? variants
        .filter((variant) => variant.colorName === selectedColor)
        .map((variant) => variant.size)
    : [];
  const selectedVariant = variants.find(
    (variant) =>
      variant.colorName === selectedColor && variant.size === selectedSize,
  );

  return (
    <article className="group overflow-hidden rounded-xl border border-border bg-background transition-shadow hover:shadow-[0_10px_26px_rgba(0,0,0,0.12)]">
      <button
        type="button"
        className="block w-full cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        aria-label={`Ver preview de ${product.name}`}
        onClick={() => onPreview(product)}
      >
        <div className="relative aspect-[4/5] w-full overflow-hidden bg-foreground/5">
          {product.imageUrl ? (
            <Image
              className="object-contain transition-transform duration-300 group-hover:scale-[1.03]"
              src={publicUploadUrl(product.imageUrl)}
              alt={product.name}
              fill
              sizes="(max-width: 640px) 42vw, 200px"
            />
          ) : (
            <div className="grid h-full place-items-center text-foreground-muted">
              <IconPhoto className="size-6" stroke={1.5} aria-hidden="true" />
            </div>
          )}
          {product.stock <= 0 ? (
            <span className="absolute top-2 left-2 rounded-full bg-background/90 px-2 py-0.5 text-[0.5rem] uppercase tracking-[0.12em] text-foreground">
              Esgotado
            </span>
          ) : product.stock <= 5 ? (
            <span className="absolute top-2 left-2 rounded-full bg-background/90 px-2 py-0.5 text-[0.5rem] uppercase tracking-[0.12em] text-foreground">
              {product.stock} un.
            </span>
          ) : null}
        </div>
        <div className="p-3">
          <p className="line-clamp-2 text-[0.66rem] leading-relaxed tracking-[0.08em] uppercase">
            {product.name}
          </p>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="text-sm">{formatPrice(product.price)}</span>
            <span className="flex items-center gap-0.5 text-[0.52rem] uppercase tracking-[0.1em] text-foreground-muted">
              Ver
              <IconChevronRight className="size-3" stroke={1.75} aria-hidden="true" />
            </span>
          </div>
        </div>
      </button>

      {colors.length > 0 ? (
        <div className="border-t border-border px-3 py-3">
          <p className="text-[0.54rem] uppercase tracking-[0.12em] text-foreground-muted">
            Escolha uma cor
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {colors.map((variant) => (
              <button
                key={variant.colorName}
                type="button"
                aria-pressed={selectedColor === variant.colorName}
                disabled={sending}
                className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-2 py-1 text-[0.58rem] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-50 ${
                  selectedColor === variant.colorName
                    ? "border-foreground bg-foreground text-background"
                    : "border-border hover:border-foreground/50"
                }`}
                onClick={() => {
                  setSelectedColor(variant.colorName);
                  setSelectedSize(null);
                }}
              >
                {variant.colorHex && /^#[\da-f]{3,8}$/i.test(variant.colorHex) ? (
                  <span
                    className="size-3 shrink-0 rounded-full border border-foreground/20"
                    style={{ backgroundColor: variant.colorHex }}
                    aria-hidden="true"
                  />
                ) : null}
                {variant.colorName}
              </button>
            ))}
          </div>
          {selectedColor ? (
            <>
              <p className="mt-3 text-[0.54rem] uppercase tracking-[0.12em] text-foreground-muted">
                Tamanhos em {selectedColor}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {sizes.map((size) => (
                  <button
                    key={size}
                    type="button"
                    aria-pressed={selectedSize === size}
                    disabled={sending}
                    className={`grid min-h-8 min-w-8 cursor-pointer place-items-center rounded-md border px-2 text-[0.58rem] uppercase transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-50 ${
                      selectedSize === size
                        ? "border-foreground bg-foreground text-background"
                        : "border-border hover:border-foreground/50"
                    }`}
                    onClick={() => setSelectedSize(size)}
                  >
                    {sizeLabel(size)}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          {selectedVariant ? (
            <button
              type="button"
              disabled={sending}
              className="mt-3 min-h-9 w-full cursor-pointer rounded-full bg-foreground px-3 text-[0.55rem] uppercase tracking-[0.1em] text-background transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() =>
                onChooseVariant(
                  product,
                  selectedVariant.size,
                  selectedVariant.colorName,
                )
              }
            >
              Quero {selectedVariant.colorName} · {sizeLabel(selectedVariant.size)}
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function CartCard({ cart }: { cart: AgentCart }) {
  const items = Array.isArray(cart?.items) ? cart.items : [];
  const itemCount = Number.isFinite(Number(cart?.itemCount))
    ? Number(cart.itemCount)
    : 0;
  const totalCents = Number.isFinite(Number(cart?.totalCents))
    ? Number(cart.totalCents)
    : 0;

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-border bg-background">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
        <IconShoppingBag
          className="size-4 text-foreground"
          stroke={1.75}
          aria-hidden="true"
        />
        <span className="text-[0.56rem] uppercase tracking-[0.16em]">
          Seu carrinho
        </span>
        <span className="ml-auto text-[0.56rem] text-foreground-muted">
          {itemCount} {itemCount === 1 ? "item" : "itens"}
        </span>
      </div>

      {items.length === 0 ? (
        <p className="px-3 py-4 text-xs text-foreground-muted">
          Seu carrinho está vazio.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((item: AgentCartItem) => (
            <li
              key={item.id}
              className="grid grid-cols-[48px_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5"
            >
              <div className="relative aspect-[4/5] overflow-hidden rounded-md bg-foreground/5">
                {item.imageUrl ? (
                  <Image
                    className="object-contain"
                    src={publicUploadUrl(item.imageUrl)}
                    alt={item.productName}
                    fill
                    sizes="48px"
                  />
                ) : null}
              </div>
              <div className="min-w-0">
                <p className="truncate text-[0.66rem] uppercase tracking-[0.08em]">
                  {item.productName}
                </p>
                <p className="mt-0.5 text-[0.62rem] text-foreground-muted">
                  {sizeLabel(item.size)} · {item.colorName} · {item.quantity} un.
                </p>
              </div>
              <span className="text-xs">{formatPrice(item.lineTotalCents)}</span>
            </li>
          ))}
        </ul>
      )}

      {items.length > 0 ? (
        <div className="flex items-baseline justify-between gap-3 border-t border-border px-3 py-2.5">
          <span className="text-[0.56rem] uppercase tracking-[0.16em] text-foreground-muted">
            Total
          </span>
          <span className="text-sm">{formatPrice(totalCents)}</span>
        </div>
      ) : null}
    </div>
  );
}

function CheckoutCard({
  payload,
  onCheckout,
}: {
  payload: AgentCheckoutPayload;
  onCheckout: (payload: AgentCheckoutPayload) => void;
}) {
  return (
    <div className="mt-3 rounded-xl border border-border bg-foreground/[0.03] p-4">
      <div className="flex items-center gap-2">
        <IconCreditCard
          className="size-4 text-foreground"
          stroke={1.75}
          aria-hidden="true"
        />
        <p className="text-[0.58rem] uppercase tracking-[0.16em]">
          Pagamento
        </p>
      </div>
      <p className="mt-2 text-sm">
        {payload.code ? `Pedido ${payload.code} · ` : ""}
        {formatPrice(Number(payload.total) || 0)}
      </p>
      <button
        type="button"
        className="mt-3 flex min-h-11 w-full cursor-pointer items-center justify-center rounded-full bg-foreground px-5 text-[0.62rem] uppercase tracking-[0.16em] text-background transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        onClick={() => onCheckout(payload)}
      >
        Ir para pagamento
      </button>
      <p className="mt-2 text-[0.58rem] leading-relaxed text-foreground-muted">
        Escolha Pix, cartão ou boleto e aplique seu cupom na próxima tela.
      </p>
    </div>
  );
}

function OrdersCard({ orders }: { orders: AgentOrder[] }) {
  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-border bg-background">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
        <IconPackage
          className="size-4 text-foreground"
          stroke={1.75}
          aria-hidden="true"
        />
        <span className="text-[0.56rem] uppercase tracking-[0.16em]">
          Seus pedidos
        </span>
      </div>

      {orders.length === 0 ? (
        <p className="px-3 py-4 text-xs text-foreground-muted">
          Nenhum pedido encontrado para sua conta.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {orders.map((order) => (
            <li
              key={order.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-3"
            >
              <div className="min-w-0">
                <p className="text-[0.64rem] uppercase tracking-[0.1em]">
                  {order.code}
                </p>
                <p className="mt-0.5 text-[0.6rem] text-foreground-muted">
                  {order.statusLabel} · {formatPrice(order.totalCents)}
                </p>
                <p className="mt-0.5 text-[0.55rem] text-foreground-muted">
                  {formatOrderDate(order.createdAt)}
                </p>
              </div>
              <Link
                data-press-feedback
                className="inline-flex min-h-9 items-center gap-1 rounded-full border border-border px-3 text-[0.55rem] uppercase tracking-[0.12em] text-foreground no-underline transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                href={`/pedidos/${order.id}`}
                onClick={closeAgentChat}
              >
                Ver pedido
                <IconChevronRight className="size-3" stroke={1.75} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ProductPreview({
  product,
  onClose,
}: {
  product: AgentProduct;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<ProductDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [imageIndex, setImageIndex] = useState(0);

  useEffect(() => {
    let cancelled = false;

    apiFetch<ProductDetail>(`/products/${encodeURIComponent(product.slug)}`)
      .then((data) => {
        if (!cancelled) setDetail(normalizeProductDetail(data));
      })
      .catch(() => {
        // The preview still shows the card data when the detail request fails.
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [product.slug]);

  const images = useMemo(() => {
    if (detail && detail.images.length > 0) return detail.images;
    if (detail?.imageUrl) {
      return [{ url: detail.imageUrl, alt: detail.imageAlt || product.name }];
    }
    if (product.imageUrl) {
      return [{ url: publicUploadUrl(product.imageUrl), alt: product.name }];
    }

    return [];
  }, [detail, product.imageUrl, product.name]);
  const image = images[Math.min(imageIndex, Math.max(0, images.length - 1))];
  const stock =
    detail !== null
      ? detail.variants.reduce(
          (sum, variant) => sum + Math.max(0, variant.stockQuantity),
          0,
        )
      : product.stock;
  const sizes = detail
    ? Array.from(
        new Set(
          detail.variants
            .filter((variant) => variant.stockQuantity > 0)
            .map((variant) => variant.size),
        ),
      )
    : [];
  const colors = detail
    ? Array.from(
        new Set(
          detail.variants
            .filter((variant) => variant.stockQuantity > 0)
            .map((variant) => variant.colorName),
        ),
      )
    : [];

  return (
    <aside
      className="absolute inset-y-0 right-0 z-40 flex w-full flex-col border-l border-border bg-background shadow-[-16px_0_40px_rgba(0,0,0,0.14)] sm:w-[360px]"
      aria-label={`Preview de ${product.name}`}
    >
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-3 sm:px-4">
        <button
          type="button"
          className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-foreground transition-colors hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          aria-label="Voltar do preview"
          onClick={onClose}
        >
          <IconArrowLeft className="size-4.5" stroke={1.75} aria-hidden="true" />
        </button>
        <p className="min-w-0 flex-1 truncate text-[0.62rem] uppercase tracking-[0.12em]">
          {detail?.name ?? product.name}
        </p>
        <button
          type="button"
          className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full border border-border text-foreground transition-colors hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          aria-label="Fechar preview"
          onClick={onClose}
        >
          <IconX className="size-4" stroke={1.75} aria-hidden="true" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
        <div className="relative aspect-[4/5] w-full overflow-hidden rounded-xl bg-foreground/5">
          {image ? (
            <Image
              key={image.url}
              className="image-fade object-contain"
              src={image.url}
              alt={image.alt || product.name}
              fill
              sizes="(max-width: 640px) 100vw, 360px"
            />
          ) : (
            <div className="grid h-full place-items-center text-foreground-muted">
              <IconPhoto className="size-8" stroke={1.5} aria-hidden="true" />
            </div>
          )}
        </div>

        {images.length > 1 ? (
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            {images.map((item, index) => (
              <button
                key={`${item.url}-${index}`}
                type="button"
                className={`relative aspect-square w-14 shrink-0 cursor-pointer overflow-hidden rounded-lg border bg-foreground/5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                  index === imageIndex
                    ? "border-foreground"
                    : "border-border hover:border-foreground/50"
                }`}
                aria-label={`Ver imagem ${index + 1} de ${images.length}`}
                aria-current={index === imageIndex ? "true" : undefined}
                onClick={() => setImageIndex(index)}
              >
                <Image
                  className="object-contain"
                  src={item.url}
                  alt={`${item.alt || product.name} - imagem ${index + 1} de ${images.length}`}
                  fill
                  sizes="56px"
                />
              </button>
            ))}
          </div>
        ) : null}

        <p className="mt-4 text-foreground-muted">
          <span
            className="block aspect-854/369 h-3.5 bg-current mask-contain mask-center mask-no-repeat mask-[url('/logo.svg')]"
            aria-hidden="true"
          />
          <span className="sr-only">ZENϕ</span>
        </p>
        <h3
          className="mt-1 text-lg leading-tight"
          style={{ fontFamily: "var(--font-michroma), sans-serif" }}
        >
          {detail?.name ?? product.name}
        </h3>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <p className="text-lg">
            {formatPrice(detail?.priceCents ?? product.price)}
          </p>
          {detail?.compareAtPriceCents ? (
            <p className="text-xs text-foreground-muted line-through">
              {formatPrice(detail.compareAtPriceCents)}
            </p>
          ) : null}
        </div>
        <p className="mt-1.5 text-[0.62rem] uppercase tracking-[0.12em] text-foreground-muted">
          {stockLabel(stock)}
        </p>

        {loading ? (
          <p className="mt-4 text-xs text-foreground-muted">
            Carregando detalhes...
          </p>
        ) : (
          <>
            {sizes.length > 0 ? (
              <div className="mt-5">
                <p className="text-[0.56rem] uppercase tracking-[0.16em] text-foreground-muted">
                  Tamanhos disponíveis
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {sizes.map((size) => (
                    <span
                      key={size}
                      className="rounded-md border border-border px-2 py-1 text-[0.6rem] uppercase"
                    >
                      {sizeLabel(size)}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {colors.length > 0 ? (
              <div className="mt-4">
                <p className="text-[0.56rem] uppercase tracking-[0.16em] text-foreground-muted">
                  Cores disponíveis
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-foreground-muted">
                  {colors.join(", ")}
                </p>
              </div>
            ) : null}

            {detail?.description ? (
              <p className="mt-4 text-xs leading-relaxed text-foreground-muted">
                {detail.description}
              </p>
            ) : null}
          </>
        )}

        <Link
          data-press-feedback
          href={`/produto/${product.slug}`}
          className="mt-5 flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-[0.6rem] uppercase tracking-[0.16em] text-background no-underline transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          onClick={closeAgentChat}
        >
          Ver página do produto
          <IconChevronRight className="size-3.5" stroke={1.75} aria-hidden="true" />
        </Link>
      </div>
    </aside>
  );
}
