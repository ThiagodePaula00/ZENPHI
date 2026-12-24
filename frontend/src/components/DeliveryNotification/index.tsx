"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { toast } from "react-toastify";

import { useAuth } from "../../lib/auth";
import { reviewHref } from "../../lib/orders";
import { onOrderEvent } from "../../lib/socket";

type DeliveredEvent = {
  orderId: string;
  userId?: string;
  status?: string;
  reviewTarget?: { id: string; productSlug: string } | null;
};

export default function DeliveryNotification() {
  const { status, user } = useAuth();
  const notified = useRef(new Set<string>());

  useEffect(() => {
    if (status !== "authenticated") return;
    return onOrderEvent<DeliveredEvent>("order:updated", (event) => {
      if (
        status !== "authenticated" ||
        !user?.id ||
        event.userId !== user.id ||
        event.status !== "delivered" ||
        notified.current.has(event.orderId)
      ) {
        return;
      }
      notified.current.add(event.orderId);
      const target = event.reviewTarget ?? null;
      toast(
        <div className="flex flex-col gap-2">
          <p>Seu pedido foi entregue.</p>
          <Link
            href={target ? reviewHref(target) : `/pedidos/${event.orderId}#order-items-title`}
            className="underline"
          >
            {target ? "Avaliar produto" : "Ver pedido"}
          </Link>
        </div>,
        { autoClose: false, toastId: `delivery-${event.orderId}` },
      );
    });
  }, [status, user?.id]);

  return null;
}
