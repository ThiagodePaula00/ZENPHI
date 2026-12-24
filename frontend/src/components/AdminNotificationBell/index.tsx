"use client";

import {
  IconBell,
  IconMessageCircle,
  IconPackage,
} from "@tabler/icons-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { apiFetch, useAuth } from "../../lib/auth";
import { formatPrice } from "../../lib/catalog";
import { formatOrderDate } from "../../lib/orders";
import { onOrderEvent } from "../../lib/socket";
import { notifyError } from "../../lib/toast";

type AdminNotificationItem = {
  id: string;
  type: "message" | "order";
  orderId: string;
  code: string;
  customerName: string | null;
  preview: string | null;
  count: number;
  totalCents: number | null;
  createdAt: string;
};

type AdminNotifications = {
  total: number;
  items: AdminNotificationItem[];
};

const POLL_MS = 10000;

export default function AdminNotificationBell({
  onThemedSurface,
  linkClasses,
  tooltipClasses,
}: {
  onThemedSurface: boolean;
  linkClasses: string;
  tooltipClasses: string;
}) {
  const { status, user } = useAuth();
  const isAdmin = status === "authenticated" && user?.role === "admin";
  const [data, setData] = useState<AdminNotifications | null>(null);
  const [open, setOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(() => {
    return apiFetch<AdminNotifications>("/admin/orders/notifications")
      .then((result) => setData(result))
      .catch(() => {
        // Keep the last known notifications on transient errors.
      });
  }, []);

  async function clearAll() {
    if (clearing) return;

    setClearing(true);

    try {
      await apiFetch("/admin/orders/notifications", { method: "DELETE" });
      setData({ total: 0, items: [] });
    } catch (caught) {
      notifyError(
        caught instanceof Error
          ? caught.message
          : "Não foi possível limpar as notificações.",
      );
    } finally {
      setClearing(false);
    }
  }

  useEffect(() => {
    if (!isAdmin) return;

    void load();
    const timer = window.setInterval(() => void load(), POLL_MS);

    return () => window.clearInterval(timer);
  }, [isAdmin, load]);

  useEffect(() => {
    if (!isAdmin) return;

    const offNew = onOrderEvent("order:new", () => void load());
    const offMessage = onOrderEvent<{ message?: { sender?: string } }>(
      "order:message",
      (payload) => {
        if (payload.message?.sender !== "admin") void load();
      },
    );

    const offNotifications = onOrderEvent("admin:notifications", () =>
      void load(),
    );

    return () => {
      offNew();
      offMessage();
      offNotifications();
    };
  }, [isAdmin, load]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!isAdmin) return null;

  const total = data?.total ?? 0;
  const items = data?.items ?? [];

  function toggle() {
    setOpen((current) => {
      const next = !current;

      if (next) void load();

      return next;
    });
  }

  return (
    <div ref={rootRef} className="relative flex items-center">
      <button
        data-no-spring
        className={`${linkClasses} group cursor-pointer border-0 bg-none p-0`}
        type="button"
        aria-label={
          total > 0
            ? `Notificações, ${total} ${total === 1 ? "nova" : "novas"}`
            : "Notificações"
        }
        aria-expanded={open}
        aria-haspopup="true"
        title="Notificações"
        onClick={toggle}
      >
        <span className="relative block">
          <IconBell
            stroke={1.75}
            className="size-5 shrink-0"
            aria-hidden="true"
          />
          {total > 0 ? (
            <span
              aria-hidden="true"
              className={`absolute -top-2 -right-2.5 grid h-4.5 min-w-4.5 place-items-center rounded-full px-1 text-[0.55rem] leading-none tracking-normal ${
                onThemedSurface
                  ? "bg-foreground text-background"
                  : "bg-media-foreground text-media-contrast"
              }`}
            >
              {total > 9 ? "9+" : total}
            </span>
          ) : null}
        </span>
        <span aria-hidden="true" className={tooltipClasses}>
          Notificações
        </span>
      </button>

      {open ? (
        <div
          className="absolute top-full right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-md border border-border bg-background p-1 text-left text-foreground normal-case tracking-normal shadow-[0_18px_40px_rgba(0,0,0,0.18)]"
          role="dialog"
          aria-label="Notificações"
        >
          <div className="flex items-center justify-between gap-2 px-3 py-2">
            <p className="text-[0.56rem] uppercase tracking-[0.18em] text-foreground-muted">
              Notificações
            </p>
            {items.length > 0 ? (
              <button
                className="cursor-pointer rounded-full border border-border px-2.5 py-1 text-[0.52rem] uppercase tracking-[0.12em] text-foreground transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40"
                type="button"
                disabled={clearing}
                onClick={() => void clearAll()}
              >
                {clearing ? "Limpando..." : "Limpar notificações"}
              </button>
            ) : null}
          </div>

          {items.length === 0 ? (
            <p className="px-3 pb-4 text-xs text-foreground-muted">
              Nenhuma novidade por enquanto.
            </p>
          ) : (
            <ul className="flex max-h-90 flex-col overflow-auto">
              {items.map((item) => {
                const ItemIcon =
                  item.type === "message" ? IconMessageCircle : IconPackage;
                const detail =
                  item.type === "message"
                    ? `${item.count} nova${item.count === 1 ? "" : "s"} mensagem${
                        item.count === 1 ? "" : "s"
                      }${item.preview ? `: ${item.preview}` : ""}`
                    : `${item.customerName ?? "Cliente"}${
                        item.totalCents !== null
                          ? ` · ${formatPrice(item.totalCents)}`
                          : ""
                      }`;

                return (
                  <li key={item.id}>
                    <Link
                      className="flex items-start gap-2 rounded-sm px-3 py-2 text-foreground no-underline transition-colors hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                      href={`/admin?tab=orders&order=${item.orderId}`}
                      onClick={() => {
                        setOpen(false);
                        window.dispatchEvent(
                          new CustomEvent("zenphi:admin-open-order", {
                            detail: { orderId: item.orderId },
                          }),
                        );
                      }}
                    >
                      <ItemIcon
                        className="mt-0.5 size-4 shrink-0"
                        stroke={1.75}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[0.62rem] uppercase tracking-[0.12em]">
                          {item.type === "message"
                            ? "Nova mensagem"
                            : "Novo pedido"}{" "}
                          · {item.code}
                        </span>
                        <span className="mt-1 block truncate text-xs text-foreground-muted">
                          {detail}
                        </span>
                        <span className="mt-0.5 block text-[0.55rem] uppercase tracking-[0.12em] text-foreground-muted">
                          {formatOrderDate(item.createdAt)}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
