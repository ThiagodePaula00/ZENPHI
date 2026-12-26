"use client";

import { IconBrandWhatsapp, IconTruckReturn } from "@tabler/icons-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { publicUploadUrl } from "../../lib/api";
import { ApiError, apiFetch, useAuth } from "../../lib/auth";
import { formatPrice, variantLabel } from "../../lib/catalog";
import {
  FULFILLMENT_STEPS,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  formatOrderDate,
  fulfillmentStepIndex,
  isPaidOrderStatus,
  payOrder,
  type OrderDetail as OrderDetailType,
  type OrderMessage,
  type PaymentMethod,
} from "../../lib/orders";
import {
  RETURN_REJECTION_LABELS,
  RETURN_STATUS_LABELS,
  RETURN_TRACK_LABELS,
  TEST_RETURN_ADDRESS,
  formatReturnDate,
  reasonLabel,
} from "../../lib/returns";
import { onOrderEvent } from "../../lib/socket";
import { notifyConfirm, notifyError, notifySuccess } from "../../lib/toast";
import ImageLightbox, { type LightboxView } from "../ImageLightbox";
import OrderProgress from "../OrderProgress";
import PaymentForm from "../PaymentForm";
import PixQrCode from "../PixQrCode";
import ReviewLink from "../ReviewLink";
import ReturnModal from "./ReturnModal";

const primaryButton =
  "flex min-h-11 cursor-pointer items-center justify-center rounded-full border border-foreground bg-foreground px-5 text-[0.62rem] uppercase tracking-[0.18em] text-background transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40";

const outlineButton =
  "flex min-h-11 cursor-pointer items-center justify-center rounded-full border border-border bg-transparent px-5 text-[0.62rem] uppercase tracking-[0.18em] text-foreground transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40";

const inputClass =
  "min-h-11 w-full rounded-sm border border-border bg-transparent px-3 text-sm text-foreground outline-none transition-colors placeholder:text-foreground-muted/70 focus:border-foreground";
const OUTLINE_LABEL =
  "text-[0.56rem] uppercase tracking-[0.16em] text-foreground-muted";

function newKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return "00000000-0000-4000-8000-000000000000";
}

function errorText(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}

function statusBannerTone(status: OrderDetailType["status"]): string {
  if (status === "payment_failed") return "border-red-500/50 bg-red-500/10";
  if (status === "pending_payment")
    return "border-amber-500/50 bg-amber-500/10";
  if (status === "canceled" || status === "expired") {
    return "border-border bg-foreground/5";
  }

  return "border-emerald-600/50 bg-emerald-600/10";
}

export default function OrderDetail({ orderId }: { orderId: string }) {
  const router = useRouter();
  const { status } = useAuth();
  const [order, setOrder] = useState<OrderDetailType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [viewer, setViewer] = useState<LightboxView | null>(null);
  const retryKey = useRef<string>(newKey());

  useEffect(() => {
    if (status === "anonymous") {
      router.replace(`/entrar?next=/pedidos/${orderId}`);
      return;
    }

    if (status !== "authenticated") return;

    let cancelled = false;

    apiFetch<OrderDetailType>(`/orders/${orderId}`)
      .then((data) => {
        if (cancelled) return;
        setOrder(data);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(errorText(caught, "Não foi possível carregar o pedido."));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [status, router, orderId]);

  const hasOrder = order !== null;

  useEffect(() => {
    if (status !== "authenticated" || !hasOrder) return;

    let cancelled = false;
    const refresh = () => {
      apiFetch<OrderDetailType>(`/orders/${orderId}`)
        .then((data) => {
          if (cancelled) return;
          setOrder((current) =>
            current && JSON.stringify(current) === JSON.stringify(data)
              ? current
              : data,
          );
          setError(null);
        })
        .catch(() => {
          // Keep the last known state on transient errors.
        });
    };
    const offMessage = onOrderEvent<{ orderId: string }>(
      "order:message",
      (payload) => {
        if (payload.orderId === orderId) refresh();
      },
    );
    const offUpdated = onOrderEvent<{ orderId: string }>(
      "order:updated",
      (payload) => {
        if (payload.orderId === orderId) refresh();
      },
    );
    // Fallback poll in case the socket connection drops.
    const timer = window.setInterval(refresh, 15000);

    return () => {
      cancelled = true;
      offMessage();
      offUpdated();
      window.clearInterval(timer);
    };
  }, [status, orderId, hasOrder]);

  if (status !== "authenticated" || (loading && !order)) {
    return (
      <p className="py-8 text-center text-sm text-foreground-muted">
        {error ?? "Carregando pedido..."}
      </p>
    );
  }

  if (!order) {
    return (
      <div className="py-8 text-center text-sm text-foreground-muted">
        <p>{error ?? "Pedido não encontrado."}</p>
        <Link
          className="mt-3 inline-block text-foreground underline underline-offset-4 hover:opacity-70"
          href="/pedidos"
        >
          Voltar aos pedidos
        </Link>
      </div>
    );
  }

  const reviewableItem = order.items.find((item) => !item.reviewed);
  const latestPayment = order.payments[0] ?? null;
  const chatAvailable = isPaidOrderStatus(order.status);
  const paidStep = fulfillmentStepIndex(order.status);
  const inProgress = paidStep >= 0 && paidStep < FULFILLMENT_STEPS.length - 1;
  const pendingCode =
    latestPayment?.status === "pending" &&
    (latestPayment.actionType === "pix_code" ||
      latestPayment.actionType === "boleto_code")
      ? latestPayment.actionCode
      : null;
  const checkoutUrl =
    latestPayment?.status === "pending" &&
    latestPayment.actionType === "checkout_url"
      ? latestPayment.actionCode
      : null;

  async function confirmDelivery() {
    if (!order || busy) return;
    const confirmed = await notifyConfirm("Você recebeu todos os itens deste pedido?", {
      confirmLabel: "Confirmar entrega", cancelLabel: "Voltar",
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      const updated = await apiFetch<OrderDetailType>(`/orders/${order.id}/confirm-delivery`, {
        method: "POST", body: {},
      });
      setOrder(updated);
      notifySuccess("Entrega confirmada. Você já pode avaliar os produtos.");
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível confirmar a entrega."));
    } finally {
      setBusy(false);
    }
  }

  async function retryPayment(input: {
    method: PaymentMethod;
    card?: unknown;
  }) {
    if (!order || busy) return;

    setBusy(true);

    try {
      const result = await payOrder(
        order.id,
        { method: input.method, ...(input.card ? { card: input.card } : {}) },
        retryKey.current,
      );

      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }

      retryKey.current = newKey();
      setOrder(result.order);
      notifySuccess(
        result.order.status === "paid"
          ? "Pagamento aprovado."
          : "Pagamento iniciado.",
      );
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível pagar novamente."));
    } finally {
      setBusy(false);
    }
  }

  async function confirmSimulatedPayment() {
    if (!order || !latestPayment || busy) return;

    setBusy(true);

    try {
      const updated = await apiFetch<OrderDetailType>(
        `/orders/${order.id}/payments/${latestPayment.id}/simulate-confirm`,
        { method: "POST", body: {} },
      );
      setOrder(updated);
      notifySuccess("Pagamento confirmado.");
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível confirmar o pagamento."));
    } finally {
      setBusy(false);
    }
  }

  async function cancelOrder() {
    if (!order || busy) return;

    const confirmed = await notifyConfirm(
      "Cancelar este pedido? Pagamentos aprovados são estornados.",
      { confirmLabel: "Cancelar pedido", cancelLabel: "Manter pedido" },
    );

    if (!confirmed) return;

    setBusy(true);

    try {
      const updated = await apiFetch<OrderDetailType>(
        `/orders/${order.id}/cancel`,
        { method: "POST", body: {} },
      );
      setOrder(updated);
      notifySuccess("Pedido cancelado.");
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível cancelar o pedido."));
    } finally {
      setBusy(false);
    }
  }

  async function copyCode() {
    if (!pendingCode) return;

    try {
      await navigator.clipboard.writeText(pendingCode);
      notifySuccess("Código copiado.");
    } catch {
      notifyError("Não foi possível copiar o código.");
    }
  }

  async function sendMessage() {
    if (!order || sending || message.trim().length === 0) return;

    setSending(true);

    try {
      const created = await apiFetch<OrderMessage>(
        `/orders/${order.id}/messages`,
        { method: "POST", body: { body: message.trim() } },
      );
      setOrder((current) =>
        current
          ? { ...current, messages: [...current.messages, created] }
          : current,
      );
      setMessage("");
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível enviar a mensagem."));
    } finally {
      setSending(false);
    }
  }

  async function reloadOrder() {
    try {
      const updated = await apiFetch<OrderDetailType>(`/orders/${orderId}`);
      setOrder(updated);
    } catch {
      // Keep the current state; the socket/poll will refresh it later.
    }
  }

  return (
    <div className="flex flex-col gap-10 text-left">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className="text-[0.72rem] uppercase tracking-[0.18em]">
          Pedido {order.code}
        </p>
        <p className="text-xs text-foreground-muted">
          Feito em {formatOrderDate(order.createdAt)}
        </p>
      </div>

      <section
        className={`rounded-sm border px-4 py-4 ${statusBannerTone(order.status)}`}
        aria-live="polite"
      >
        <p className="text-[0.68rem] uppercase tracking-[0.18em]">
          {ORDER_STATUS_LABELS[order.status]}
        </p>

        {order.status === "payment_failed" ? (
          <p className="mt-2 text-xs text-foreground-muted">
            {latestPayment?.failureMessage ??
              "O pagamento não foi aprovado. Tente novamente com outro cartão ou outro método."}
          </p>
        ) : null}

        {order.status === "paid" ? (
          <p className="mt-2 text-xs text-foreground-muted">
            Recebemos o pagamento. A entrega é combinada com a loja pelo chat do
            pedido.
          </p>
        ) : null}

        {order.status === "processing" || order.status === "shipped" ? (
          <p className="mt-2 text-xs text-foreground-muted">
            O status atualiza automaticamente enquanto o pedido está em
            andamento. Combine a entrega pelo chat.
          </p>
        ) : null}

        {order.status === "delivered" ? (
          <div className="mt-2 flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-xs text-foreground-muted">Pedido entregue. Obrigado pela compra.</p>
              {reviewableItem && <ReviewLink item={reviewableItem} plural={order.items.length > 1} />}
            </div>
            {order.canRequestReturn ? (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className={outlineButton}
                  onClick={() => setReturnModalOpen(true)}
                >
                  <IconTruckReturn className="size-4" stroke={1.75} aria-hidden="true" />
                  Solicitar devolução/reembolso
                </button>
                {order.returnDeadlineAt ? (
                  <p className="text-[0.68rem] text-foreground-muted">
                    Prazo para solicitar: até {formatReturnDate(order.returnDeadlineAt)}.
                  </p>
                ) : null}
              </div>
            ) : order.returnCompleted ? (
              <p className="text-[0.68rem] text-foreground-muted">
                Reembolso concluído para este pedido. Não é possível solicitar
                uma nova devolução.
              </p>
            ) : (order.returns?.length ?? 0) === 0 ? (
              <p className="text-[0.68rem] text-foreground-muted">
                O prazo para solicitar devolução/reembolso deste pedido terminou.
              </p>
            ) : null}
          </div>
        ) : null}
        {order.status === "shipped" && (
          <button type="button" className={outlineButton + " mt-3"} disabled={busy} onClick={() => void confirmDelivery()}>
            Confirmar entrega
          </button>
        )}

        {order.status === "canceled" ? (
          <p className="mt-2 text-xs text-foreground-muted">
            Pedido cancelado em {formatOrderDate(order.canceledAt)}. Pagamentos
            aprovados são devolvidos.
          </p>
        ) : null}

        {order.status === "expired" ? (
          <p className="mt-2 text-xs text-foreground-muted">
            O prazo de pagamento expirou e o estoque foi liberado. Monte um novo
            pedido para comprar.
          </p>
        ) : null}

        {order.status === "pending_payment" ? (
          <div className="mt-4 flex flex-col gap-3">
            {pendingCode ? (
              <>
                {latestPayment?.actionType === "pix_code" ? (
                  <PixQrCode code={pendingCode} />
                ) : null}
                <p className={OUTLINE_LABEL}>
                  {latestPayment?.actionType === "pix_code"
                    ? "Código Pix copia e cola"
                    : "Código do boleto"}
                </p>
                <pre className="max-h-40 overflow-auto rounded-sm border border-border bg-background p-3 text-[0.68rem] break-all whitespace-pre-wrap text-foreground">
                  {pendingCode}
                </pre>
                <div className="flex flex-wrap gap-2">
                  <button
                    className={outlineButton}
                    type="button"
                    onClick={() => void copyCode()}
                  >
                    Copiar código
                  </button>
                  {order.paymentProvider === "simulated" ? (
                    <button
                      className={primaryButton}
                      type="button"
                      disabled={busy}
                      onClick={() => void confirmSimulatedPayment()}
                    >
                      {busy ? "Confirmando..." : "Já paguei (modo teste)"}
                    </button>
                  ) : null}
                </div>
              </>
            ) : null}

            {checkoutUrl ? (
              <button
                className={primaryButton}
                type="button"
                disabled={busy}
                onClick={() => window.location.assign(checkoutUrl)}
              >
                Continuar pagamento
              </button>
            ) : null}
          </div>
        ) : null}

        {paidStep >= 0 ? (
          <div className="mt-7">
            <OrderProgress status={order.status} events={order.events} />
          </div>
        ) : null}

        {inProgress ? (
          <p className="mt-3 text-[0.6rem] uppercase tracking-[0.12em] text-foreground-muted">
            Acompanhamento provisório: sem endereço, a etapa avança pela loja.
          </p>
        ) : null}
      </section>

      {order.canRetryPayment ? (
        <section aria-labelledby="order-retry-title">
          <h2
            id="order-retry-title"
            className="mb-4 text-[0.72rem] uppercase tracking-[0.18em]"
          >
            Tentar pagar novamente
          </h2>
          <PaymentForm
            provider={order.paymentProvider}
            busy={busy}
            submitLabel="Pagar novamente"
            defaultMethod={order.paymentMethod}
            onSubmit={retryPayment}
          />
        </section>
      ) : null}

      <section aria-labelledby="order-items-title">
        <h2
          id="order-items-title"
          className="text-[0.72rem] uppercase tracking-[0.18em]"
        >
          Itens
        </h2>

        <ul className="mt-4 divide-y divide-border border-y border-border">
          {order.items.map((item) => (
            <li
              key={item.id}
              className="grid grid-cols-[60px_1fr_auto] items-center gap-4 py-4"
            >
              <div className="relative aspect-4/5 overflow-hidden rounded-md bg-foreground/5">
                {item.imageUrl ? (
                  <Image
                    className="object-contain"
                    src={publicUploadUrl(item.imageUrl)}
                    alt={item.productName}
                    fill
                    sizes="60px"
                  />
                ) : null}
              </div>
              <div className="min-w-0">
                <Link
                  className="text-[0.68rem] uppercase tracking-[0.12em] no-underline hover:opacity-70"
                  href={`/produto/${item.productSlug}`}
                >
                  {item.productName}
                </Link>
                <p className="mt-1 text-xs text-foreground-muted">
                  {variantLabel(item.size, item.colorName)} · {item.quantity}{" "}
                  {item.quantity === 1 ? "unidade" : "unidades"}
                </p>
                {order.status === "delivered" && !item.reviewed && order.items.length > 1 && (
                  <div className="mt-2"><ReviewLink item={item} /></div>
                )}
              </div>
              <p className="text-sm">{formatPrice(item.lineTotalCents)}</p>
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-col gap-2 border-t border-border pt-4">
          {order.discountCents > 0 ? (
            <div className="flex items-baseline justify-between gap-4 text-sm">
              <span className="text-foreground-muted">
                Desconto{order.couponCode ? ` (${order.couponCode})` : ""}
              </span>
              <span>-{formatPrice(order.discountCents)}</span>
            </div>
          ) : null}
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-[0.65rem] uppercase tracking-[0.16em] text-foreground-muted">
              Total
            </span>
            <span className="text-lg">{formatPrice(order.totalCents)}</span>
          </div>
        </div>
      </section>

      {order.returns && order.returns.length > 0 ? (
        <section aria-labelledby="order-returns-title">
          <h2
            id="order-returns-title"
            className="text-[0.72rem] uppercase tracking-[0.18em]"
          >
            Devoluções e reembolsos
          </h2>
          <ul className="mt-4 flex flex-col gap-3">
            {order.returns.map((item) => (
              <li key={item.id} className="rounded-sm border border-border p-4 text-xs">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-[0.62rem] uppercase tracking-[0.14em]">
                    {RETURN_TRACK_LABELS[item.track]} · {reasonLabel(item.reasonCode)}
                  </p>
                  <span className="uppercase tracking-[0.12em] text-foreground-muted">
                    {RETURN_STATUS_LABELS[item.status]}
                  </span>
                </div>
                <ul className="mt-2 flex flex-col gap-1 text-foreground-muted">
                  {item.items.map((line) => (
                    <li key={line.orderItemId}>
                      {line.quantity}× {line.productName} · {line.size.toUpperCase()} /{" "}
                      {line.colorName} — {formatPrice(line.lineRefundCents)}
                    </li>
                  ))}
                </ul>
                <p className="mt-2">
                  Reembolso: <strong>{formatPrice(item.refundAmountCents)}</strong>
                </p>
                {item.track === "WITHDRAWAL" && item.status === "pending_receipt" ? (
                  <div className="mt-2 flex flex-col gap-1 text-foreground-muted">
                    {item.postageDeadlineAt ? (
                      <p>
                        Prazo de 7 dias corridos para postagem, até{" "}
                        {formatReturnDate(item.postageDeadlineAt)}.
                      </p>
                    ) : null}
                    <p>
                      Envie para:{" "}
                      <strong className="text-foreground">{TEST_RETURN_ADDRESS}</strong>
                    </p>
                  </div>
                ) : null}
                {item.rejectionReason ? (
                  <p className="mt-2 text-foreground-muted">
                    {RETURN_REJECTION_LABELS[item.rejectionCode ?? "OTHER"] ?? "Recusa"}:{" "}
                    {item.rejectionReason}
                  </p>
                ) : null}
                {item.photos.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {item.photos.map((url, index) => (
                      <button
                        key={url}
                        type="button"
                        aria-label={`Ampliar foto ${index + 1} da devolução`}
                        className="relative size-16 cursor-pointer overflow-hidden rounded-sm border border-border transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                        onClick={() =>
                          setViewer({
                            urls: item.photos.map(publicUploadUrl),
                            index,
                            label: "Foto da devolução",
                          })
                        }
                      >
                        <Image
                          src={publicUploadUrl(url)}
                          alt={`Foto ${index + 1} da devolução`}
                          fill
                          sizes="64px"
                          className="object-cover"
                        />
                      </button>
                    ))}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="order-payment-title">
        <h2
          id="order-payment-title"
          className="text-[0.72rem] uppercase tracking-[0.18em]"
        >
          Pagamentos
        </h2>

        <ul className="mt-4 flex flex-col gap-2">
          {order.payments.map((payment) => (
            <li
              key={payment.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-border px-3 py-2 text-xs"
            >
              <span className="text-foreground-muted">
                {formatOrderDate(payment.createdAt)} ·{" "}
                {PAYMENT_METHOD_LABELS[payment.method]}
                {payment.cardLast4 ? ` **** ${payment.cardLast4}` : ""}
              </span>
              <span className="uppercase tracking-[0.12em]">
                {PAYMENT_STATUS_LABELS[payment.status]}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {chatAvailable ? (
        <section aria-labelledby="order-chat-title">
          <h2
            id="order-chat-title"
            className="text-[0.72rem] uppercase tracking-[0.18em]"
          >
            Fale com a loja
          </h2>
          <p className="mt-2 text-xs text-foreground-muted">
            Use este chat para combinar a entrega ou tirar dúvidas sobre o
            pedido.
          </p>

          <ul className="mt-4 flex flex-col gap-3">
            {order.messages.length === 0 ? (
              <li className="rounded-sm border border-dashed border-border px-3 py-4 text-center text-xs text-foreground-muted">
                Nenhuma mensagem ainda.
              </li>
            ) : (
              order.messages.map((item) => (
                <li
                  key={item.id}
                  className={`max-w-[85%] rounded-sm border px-3 py-2 text-sm ${
                    item.sender === "user"
                      ? "self-end border-foreground bg-foreground text-background"
                      : "self-start border-border bg-foreground/5 text-foreground"
                  }`}
                >
                  <p className="text-[0.54rem] uppercase tracking-[0.14em] opacity-70">
                    {item.sender === "user" ? "Você" : "Loja"} ·{" "}
                    {formatOrderDate(item.createdAt)}
                  </p>
                  <p className="mt-1 break-words whitespace-pre-wrap">
                    {item.body}
                  </p>
                  {item.attachments && item.attachments.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {item.attachments.map((url, index) => (
                        <button
                          key={url}
                          type="button"
                          aria-label={`Ampliar foto anexada ${index + 1}`}
                          className="relative size-16 cursor-pointer overflow-hidden rounded-sm border border-border/60 transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                          onClick={() =>
                            setViewer({
                              urls: item.attachments!.map(publicUploadUrl),
                              index,
                              label: "Foto anexada",
                            })
                          }
                        >
                          <Image
                            src={publicUploadUrl(url)}
                            alt={`Foto anexada ${index + 1}`}
                            fill
                            sizes="64px"
                            className="object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {item.whatsappUrl ? (
                    <a
                      href={item.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-full border border-emerald-600/60 bg-emerald-500/10 px-4 text-[0.58rem] uppercase tracking-[0.14em] text-emerald-700 transition-opacity hover:opacity-80 dark:text-emerald-400"
                    >
                      <IconBrandWhatsapp className="size-4" stroke={1.75} aria-hidden="true" />
                      Falar no WhatsApp
                    </a>
                  ) : null}
                </li>
              ))
            )}
          </ul>

          <div className="mt-4 flex flex-col gap-2">
            <label className="sr-only" htmlFor="order-message-input">
              Mensagem para a loja
            </label>
            <textarea
              id="order-message-input"
              className={`${inputClass} min-h-24 py-2`}
              value={message}
              maxLength={2000}
              placeholder="Escreva sua mensagem"
              disabled={sending}
              onChange={(event) => setMessage(event.target.value)}
            />
            <button
              className={outlineButton}
              type="button"
              disabled={sending || message.trim().length === 0}
              onClick={() => void sendMessage()}
            >
              {sending ? "Enviando..." : "Enviar mensagem"}
            </button>
          </div>
        </section>
      ) : null}

      <div className="flex flex-wrap gap-2 border-t border-border pt-6">
        <Link data-press-feedback className={outlineButton} href="/pedidos">
          Voltar aos pedidos
        </Link>
        {order.canCancel ? (
          <button
            className={outlineButton}
            type="button"
            disabled={busy}
            onClick={() => void cancelOrder()}
          >
            {busy ? "Aguarde..." : "Cancelar pedido"}
          </button>
        ) : null}
      </div>

      {returnModalOpen ? (
        <ReturnModal
          order={order}
          onClose={() => setReturnModalOpen(false)}
          onChanged={reloadOrder}
        />
      ) : null}

      <ImageLightbox
        view={viewer}
        onClose={() => setViewer(null)}
        onIndexChange={(index) =>
          setViewer((current) => (current ? { ...current, index } : current))
        }
      />
    </div>
  );
}
