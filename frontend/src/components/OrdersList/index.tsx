"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { publicUploadUrl } from "../../lib/api";
import { ApiError, apiFetch, useAuth } from "../../lib/auth";
import { formatPrice } from "../../lib/catalog";
import {
  ORDER_STATUS_LABELS,
  formatOrderDate,
  type OrderSummary,
} from "../../lib/orders";
import OrderProgress from "../OrderProgress";
import ReviewLink from "../ReviewLink";

function statusTone(status: OrderSummary["status"]): string {
  if (status === "payment_failed") return "border-red-500/60 text-red-500";
  if (status === "paid" || status === "processing" || status === "shipped" || status === "delivered") {
    return "border-emerald-600/60 text-emerald-600";
  }
  if (status === "pending_payment") return "border-amber-500/60 text-amber-600";
  return "border-border text-foreground-muted";
}

export default function OrdersList() {
  const router = useRouter();
  const { status } = useAuth();
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (status === "anonymous") {
      router.replace("/entrar?next=/pedidos");
      return;
    }

    if (status !== "authenticated") return;

    let cancelled = false;

    apiFetch<OrderSummary[]>("/orders")
      .then((data) => {
        if (cancelled) return;
        setOrders(data);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(
          caught instanceof ApiError
            ? caught.message
            : "Não foi possível carregar seus pedidos.",
        );
      });

    return () => {
      cancelled = true;
    };
  }, [status, router]);

  async function refresh() {
    setRefreshing(true);

    try {
      const data = await apiFetch<OrderSummary[]>("/orders");
      setOrders(data);
      setError(null);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível carregar seus pedidos.",
      );
    } finally {
      setRefreshing(false);
    }
  }

  if (status !== "authenticated" || (!orders && !error)) {
    return (
      <p className="py-8 text-center text-sm text-foreground-muted">
        Carregando pedidos...
      </p>
    );
  }

  if (error && !orders) {
    return <p className="py-8 text-center text-sm text-foreground-muted">{error}</p>;
  }

  if (!orders || orders.length === 0) {
    return (
      <div className="border-y border-border py-8 text-center text-sm text-foreground-muted">
        <p>Você ainda não tem pedidos.</p>
        <Link
          className="mt-3 inline-block text-foreground underline underline-offset-4 hover:opacity-70"
          href="/"
        >
          Ver produtos
        </Link>
      </div>
    );
  }

  return (
    <div className="text-left">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[0.65rem] uppercase tracking-[0.16em] text-foreground-muted">
          {orders.length} {orders.length === 1 ? "pedido" : "pedidos"}
        </p>
        <button
          className="cursor-pointer text-[0.62rem] uppercase tracking-[0.14em] text-foreground-muted underline underline-offset-4 hover:text-foreground disabled:opacity-40"
          type="button"
          disabled={refreshing}
          onClick={() => void refresh()}
        >
          {refreshing ? "Atualizando..." : "Atualizar"}
        </button>
      </div>

      <ul className="mt-3 divide-y divide-border border-y border-border">
        {orders.map((order) => (
          <li key={order.id} className="grid grid-cols-[64px_1fr] items-center gap-x-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto]">
            <Link
              className="col-span-2 grid grid-cols-[64px_1fr] items-center gap-4 transition-opacity hover:opacity-80 sm:col-span-1"
              href={`/pedidos/${order.id}`}
            >
              <div className="relative aspect-4/5 overflow-hidden rounded-md bg-foreground/5">
                {order.imageUrl ? (
                  <Image
                    className="object-contain"
                    src={publicUploadUrl(order.imageUrl)}
                    alt={`Produto do pedido ${order.code}`}
                    fill
                    sizes="64px"
                  />
                ) : null}
              </div>

              <div className="min-w-0">
                <p className="text-[0.7rem] uppercase tracking-[0.14em]">
                  Pedido {order.code}
                </p>
                <p className="mt-1 text-xs text-foreground-muted">
                  {formatOrderDate(order.createdAt)} · {order.itemCount}{" "}
                  {order.itemCount === 1 ? "item" : "itens"}
                </p>
                <span
                  className={`mt-2 inline-block rounded-sm border px-2 py-1 text-[0.56rem] uppercase tracking-[0.14em] ${statusTone(order.status)}`}
                >
                  {ORDER_STATUS_LABELS[order.status]}
                </span>
                <div className="mt-2 max-w-56">
                  <OrderProgress status={order.status} compact />
                </div>
              </div>

            </Link>
            <div className="col-span-2 mt-3 flex flex-col items-end justify-center gap-2 sm:col-span-1 sm:mt-0">
              <p className="text-sm">{formatPrice(order.totalCents)}</p>
              {order.status === "delivered" && order.reviewTarget && (
                <ReviewLink item={order.reviewTarget} plural={order.itemCount > 1} />
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
