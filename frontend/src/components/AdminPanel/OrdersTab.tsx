"use client";

import { IconBrandWhatsapp } from "@tabler/icons-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import { publicUploadUrl } from "../../lib/api";
import { ApiError, apiFetch } from "../../lib/auth";
import { formatPrice } from "../../lib/catalog";
import {
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  formatOrderDate,
  isPaidOrderStatus,
  nextTrackingLabel,
  type AdminOrderList,
  type OrderDetail,
} from "../../lib/orders";
import {
  RETURN_REJECTION_LABELS,
  RETURN_STATUS_LABELS,
  RETURN_TRACK_LABELS,
  reasonLabel,
} from "../../lib/returns";
import { onOrderEvent } from "../../lib/socket";
import { notifyConfirm, notifyError, notifySuccess } from "../../lib/toast";
import ImageLightbox, { type LightboxView } from "../ImageLightbox";
import OrderProgress from "../OrderProgress";
import AdminSelect from "./AdminSelect";
import ReturnActions from "./ReturnActions";

const primaryButton =
  "flex min-h-10 cursor-pointer items-center justify-center rounded-full border border-foreground bg-foreground px-5 text-[0.6rem] uppercase tracking-[0.18em] text-background transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40";

const outlineButton =
  "flex min-h-10 cursor-pointer items-center justify-center rounded-full border border-border bg-transparent px-5 text-[0.6rem] uppercase tracking-[0.18em] text-foreground transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40";

const inputClass =
  "min-h-10 w-full rounded-sm border border-border bg-transparent px-3 text-sm text-foreground outline-none transition-colors placeholder:text-foreground-muted/70 focus:border-foreground";

function errorText(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}

export default function OrdersTab({
  openOrder = null,
}: {
  openOrder?: { id: string; token: number } | null;
}) {
  const [data, setData] = useState<AdminOrderList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draftQuery, setDraftQuery] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<OrderDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState("");
  const [viewer, setViewer] = useState<LightboxView | null>(null);

  function listPath(targetPage: number, q: string, statusValue: string) {
    const params = new URLSearchParams({
      page: String(targetPage),
      limit: "20",
    });

    if (q.trim()) params.set("q", q.trim());
    if (statusValue) params.set("status", statusValue);

    return `/admin/orders?${params.toString()}`;
  }

  useEffect(() => {
    let cancelled = false;

    function load() {
      apiFetch<AdminOrderList>(listPath(page, query, statusFilter))
        .then((result) => {
          if (cancelled) return;
          setData((current) =>
            current && JSON.stringify(current) === JSON.stringify(result)
              ? current
              : result,
          );
          setError(null);
        })
        .catch((caught: unknown) => {
          if (cancelled) return;
          setData(null);
          setError(errorText(caught, "Não foi possível carregar os pedidos."));
        });
    }

    load();
    const offNew = onOrderEvent("order:new", load);
    const offMessage = onOrderEvent("order:message", load);
    const offUpdated = onOrderEvent("order:updated", load);
    // Fallback poll in case the socket connection drops.
    const timer = window.setInterval(load, 15000);

    return () => {
      cancelled = true;
      offNew();
      offMessage();
      offUpdated();
      window.clearInterval(timer);
    };
  }, [page, query, statusFilter]);

  const detailId = detail?.id ?? null;

  useEffect(() => {
    if (!detailId) return;

    let cancelled = false;
    const refreshDetail = () => {
      apiFetch<OrderDetail>(`/admin/orders/${detailId}`)
        .then((result) => {
          if (cancelled) return;
          setDetail((current) =>
            current && JSON.stringify(current) === JSON.stringify(result)
              ? current
              : result,
          );
        })
        .catch(() => {
          // Keep the last known state on transient errors.
        });
    };
    const offMessage = onOrderEvent<{ orderId: string }>(
      "order:message",
      (payload) => {
        if (payload.orderId === detailId) refreshDetail();
      },
    );
    const offUpdated = onOrderEvent<{ orderId: string }>(
      "order:updated",
      (payload) => {
        if (payload.orderId === detailId) refreshDetail();
      },
    );
    // Fallback poll in case the socket connection drops.
    const timer = window.setInterval(refreshDetail, 15000);

    return () => {
      cancelled = true;
      offMessage();
      offUpdated();
      window.clearInterval(timer);
    };
  }, [detailId]);

  async function reload() {
    try {
      const result = await apiFetch<AdminOrderList>(
        listPath(page, query, statusFilter),
      );
      setData(result);
      setError(null);
    } catch {
      // Keep the current list on a background refresh error.
    }
  }

  useEffect(() => {
    if (!openOrder) return;

    let cancelled = false;

    apiFetch<OrderDetail>(`/admin/orders/${openOrder.id}`)
      .then((result) => {
        if (cancelled) return;
        setDetail(result);
        setReply("");
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          notifyError(errorText(caught, "Não foi possível abrir o pedido."));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [openOrder]);

  async function openDetail(id: string) {
    setDetailLoading(true);

    try {
      const result = await apiFetch<OrderDetail>(`/admin/orders/${id}`);
      setDetail(result);
      setReply("");
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível abrir o pedido."));
    } finally {
      setDetailLoading(false);
    }
  }

  async function advance() {
    if (!detail || busy) return;

    setBusy(true);

    try {
      const result = await apiFetch<OrderDetail>(
        `/admin/orders/${detail.id}/advance`,
        { method: "POST", body: {} },
      );
      setDetail(result);
      notifySuccess(
        `Pedido movido para ${ORDER_STATUS_LABELS[result.status]}.`,
      );
      void reload();
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível avançar o pedido."));
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!detail || busy) return;

    const confirmed = await notifyConfirm(
      "Cancelar este pedido? Pagamentos aprovados são estornados e o estoque é devolvido.",
      { confirmLabel: "Cancelar pedido", cancelLabel: "Manter pedido" },
    );

    if (!confirmed) return;

    setBusy(true);

    try {
      const result = await apiFetch<OrderDetail>(
        `/admin/orders/${detail.id}/cancel`,
        { method: "POST", body: {} },
      );
      setDetail(result);
      notifySuccess("Pedido cancelado.");
      void reload();
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível cancelar o pedido."));
    } finally {
      setBusy(false);
    }
  }

  async function sendReply() {
    if (!detail || busy || reply.trim().length === 0) return;

    setBusy(true);

    try {
      await apiFetch(`/admin/orders/${detail.id}/messages`, {
        method: "POST",
        body: { body: reply.trim() },
      });
      setReply("");
      const result = await apiFetch<OrderDetail>(`/admin/orders/${detail.id}`);
      setDetail(result);
      void reload();
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível responder."));
    } finally {
      setBusy(false);
    }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setQuery(draftQuery);
  }

  if (detail) {
    const nextLabel = nextTrackingLabel(detail.status);

    return (
      <section
        aria-labelledby="admin-order-detail-title"
        className="flex flex-col gap-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id="admin-order-detail-title"
              className="text-[0.72rem] uppercase tracking-[0.18em]"
            >
              Pedido {detail.code}
            </h2>
            <p className="mt-1 text-xs text-foreground-muted">
              {detail.customer?.name ?? "Cliente"} ·{" "}
              {detail.customer?.email ?? "—"} ·{" "}
              {formatOrderDate(detail.createdAt)}
            </p>
          </div>
          <button
            className={outlineButton}
            type="button"
            onClick={() => setDetail(null)}
          >
            Voltar à lista
          </button>
        </div>

        <div className="rounded-sm border border-border px-4 py-3">
          <p className="text-[0.68rem] uppercase tracking-[0.16em]">
            {ORDER_STATUS_LABELS[detail.status]}
          </p>
          <p className="mt-1 text-xs text-foreground-muted">
            Pagamento: {PAYMENT_METHOD_LABELS[detail.paymentMethod]} · Total{" "}
            {formatPrice(detail.totalCents)}
          </p>

          {detail.canCancel || nextLabel ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {nextLabel ? (
                <button
                  className={primaryButton}
                  type="button"
                  disabled={busy}
                  onClick={() => void advance()}
                >
                  {busy ? "Aguarde..." : `Avançar: ${nextLabel}`}
                </button>
              ) : null}
              {detail.canCancel ? (
                <button
                  className={outlineButton}
                  type="button"
                  disabled={busy}
                  onClick={() => void cancel()}
                >
                  Cancelar pedido
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <OrderProgress status={detail.status} events={detail.events} />

        <div>
          <h3 className="text-[0.64rem] uppercase tracking-[0.16em] text-foreground-muted">
            Itens
          </h3>
          <ul className="mt-3 divide-y divide-border border-y border-border">
            {detail.items.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
              >
                <span>
                  {item.quantity}× {item.productName} · {item.size} /{" "}
                  {item.colorName}
                </span>
                <span>{formatPrice(item.lineTotalCents)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-baseline justify-between text-sm">
            <span className="text-[0.62rem] uppercase tracking-[0.16em] text-foreground-muted">
              Total
            </span>
            <span>{formatPrice(detail.totalCents)}</span>
          </div>

          <div className="mt-6">
            <h4 className="text-[0.64rem] uppercase tracking-[0.16em] text-foreground-muted">
              Itens comprados
            </h4>
            <p className="mt-1 text-xs text-foreground-muted">
              {detail.items.length}{" "}
              {detail.items.length === 1 ? "artigo" : "artigos"}
            </p>
            <ul className="mt-4 flex flex-wrap gap-5">
              {detail.items.map((item) => (
                <li key={item.id} className="flex flex-col items-start gap-2">
                  <Link
                    href={`/produto/${item.productSlug}`}
                    target="_blank"
                    rel="noreferrer"
                    className="block w-24 cursor-pointer overflow-hidden rounded-md border border-border bg-foreground/5 transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                  >
                    <span className="relative block aspect-4/5 w-full overflow-hidden">
                      {item.imageUrl ? (
                        <Image
                          src={publicUploadUrl(item.imageUrl)}
                          alt={`${item.productName} na cor ${item.colorName}`}
                          fill
                          sizes="96px"
                          className="object-contain"
                        />
                      ) : null}
                    </span>
                  </Link>
                  <Link
                    href={`/produto/${item.productSlug}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[0.6rem] uppercase tracking-[0.14em] underline underline-offset-4 decoration-foreground/40 transition-colors hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                  >
                    Ver detalhes do produto
                    <span className="sr-only">: {item.productName}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div>
          <h3 className="text-[0.64rem] uppercase tracking-[0.16em] text-foreground-muted">
            Pagamentos
          </h3>
          <ul className="mt-3 flex flex-col gap-2">
            {detail.payments.map((payment) => (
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
        </div>

        {detail.returns && detail.returns.length > 0 ? (
          <div>
            <h3 className="text-[0.64rem] uppercase tracking-[0.16em] text-foreground-muted">
              Devoluções e reembolsos
            </h3>
            <ul className="mt-3 flex flex-col gap-3">
              {detail.returns.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col gap-2 rounded-sm border border-border p-3 text-xs"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-[0.62rem] uppercase tracking-[0.14em]">
                      {RETURN_TRACK_LABELS[item.track]} · {reasonLabel(item.reasonCode)}
                    </span>
                    <span className="uppercase tracking-[0.12em] text-foreground-muted">
                      {RETURN_STATUS_LABELS[item.status]}
                    </span>
                  </div>
                  <ul className="flex flex-col gap-1 text-foreground-muted">
                    {item.items.map((line) => (
                      <li key={line.orderItemId}>
                        {line.quantity}× {line.productName} · {line.size.toUpperCase()} /{" "}
                        {line.colorName} — {formatPrice(line.lineRefundCents)}
                      </li>
                    ))}
                  </ul>
                  <p>
                    Reembolso: <strong>{formatPrice(item.refundAmountCents)}</strong>
                  </p>
                  {item.description ? (
                    <p className="whitespace-pre-wrap text-foreground-muted">
                      {item.description}
                    </p>
                  ) : null}
                  {item.photos.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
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
                  {item.rejectionReason ? (
                    <p className="text-foreground-muted">
                      {RETURN_REJECTION_LABELS[item.rejectionCode ?? "OTHER"] ?? "Recusa"}:{" "}
                      {item.rejectionReason}
                    </p>
                  ) : null}
                  {item.status === "pending_receipt" ||
                  item.status === "refund_failed" ? (
                    <ReturnActions
                      returnId={item.id}
                      track={item.track}
                      status={item.status}
                      onChanged={async () => {
                        const result = await apiFetch<OrderDetail>(
                          `/admin/orders/${detail.id}`,
                        );
                        setDetail(result);
                        void reload();
                      }}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {isPaidOrderStatus(detail.status) ? (
          <div>
            <h3 className="text-[0.64rem] uppercase tracking-[0.16em] text-foreground-muted">
              Mensagens com o cliente
            </h3>

            <ul className="mt-3 flex flex-col gap-3">
              {detail.messages.length === 0 ? (
                <li className="rounded-sm border border-dashed border-border px-3 py-4 text-center text-xs text-foreground-muted">
                  Nenhuma mensagem ainda.
                </li>
              ) : (
                detail.messages.map((item) => (
                  <li
                    key={item.id}
                    className={`max-w-[85%] rounded-sm border px-3 py-2 text-sm ${
                      item.sender === "admin"
                        ? "self-end border-foreground bg-foreground text-background"
                        : "self-start border-border bg-foreground/5 text-foreground"
                    }`}
                  >
                    <p className="text-[0.54rem] uppercase tracking-[0.14em] opacity-70">
                      {item.sender === "admin" ? "Loja" : "Cliente"} ·{" "}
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
              <label className="sr-only" htmlFor="admin-order-reply">
                Responder ao cliente
              </label>
              <textarea
                id="admin-order-reply"
                className={`${inputClass} min-h-20 py-2`}
                value={reply}
                maxLength={2000}
                placeholder="Escreva uma resposta"
                disabled={busy}
                onChange={(event) => setReply(event.target.value)}
              />
              <button
                className={outlineButton}
                type="button"
                disabled={busy || reply.trim().length === 0}
                onClick={() => void sendReply()}
              >
                Responder
              </button>
            </div>
          </div>
        ) : null}

        <ImageLightbox
          view={viewer}
          onClose={() => setViewer(null)}
          onIndexChange={(index) =>
            setViewer((current) => (current ? { ...current, index } : current))
          }
        />
      </section>
    );
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const loading = data === null && error === null;

  return (
    <section
      aria-labelledby="admin-orders-title"
      className="flex flex-col gap-5"
    >
      <div>
        <h2
          id="admin-orders-title"
          className="text-[0.72rem] uppercase tracking-[0.18em]"
        >
          Pedidos
        </h2>
        <p className="mt-2 text-xs text-foreground-muted">
          Fila e detalhe dos pedidos da loja.
        </p>
      </div>

      <form
        className="grid gap-2 sm:grid-cols-[1fr_180px_auto]"
        onSubmit={search}
      >
        <label className="sr-only" htmlFor="admin-orders-search">
          Buscar por código, cliente ou e-mail
        </label>
        <input
          id="admin-orders-search"
          className={inputClass}
          value={draftQuery}
          placeholder="Código, cliente ou e-mail"
          onChange={(event) => setDraftQuery(event.target.value)}
        />
        <AdminSelect
          id="admin-orders-status"
          ariaLabel="Filtrar por status"
          value={statusFilter}
          options={[
            { value: "", label: "Todos os status" },
            ...ORDER_STATUSES.map((value) => ({
              value,
              label: ORDER_STATUS_LABELS[value],
            })),
          ]}
          onChange={(value) => {
            setPage(1);
            setStatusFilter(value);
          }}
        />
        <button className={outlineButton} type="submit">
          Buscar
        </button>
      </form>

      {error ? (
        <p className="py-6 text-center text-sm text-foreground-muted">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="py-8 text-center text-sm text-foreground-muted">
          Carregando pedidos...
        </p>
      ) : null}

      {detailLoading ? (
        <p className="py-4 text-center text-xs text-foreground-muted">
          Abrindo pedido...
        </p>
      ) : null}

      {data && data.items.length === 0 ? (
        <div className="border-y border-border py-10 text-center text-sm text-foreground-muted">
          Nenhum pedido encontrado.
        </div>
      ) : null}

      {data && data.items.length > 0 ? (
        <>
          <ul className="divide-y divide-border border-y border-border">
            {data.items.map((order) => (
              <li key={order.id}>
                <button
                  className="grid w-full cursor-pointer grid-cols-1 gap-2 py-4 text-left transition-opacity hover:opacity-80 sm:grid-cols-[1fr_auto_auto_auto] sm:items-center sm:gap-4"
                  type="button"
                  onClick={() => void openDetail(order.id)}
                >
                  <span className="min-w-0">
                    <span className="block text-[0.68rem] uppercase tracking-[0.14em]">
                      {order.code}
                      {order.unreadMessages > 0 ? (
                        <span className="ml-2 rounded-sm border border-foreground px-1.5 py-0.5 text-[0.52rem]">
                          {order.unreadMessages} nova
                          {order.unreadMessages === 1 ? "" : "s"}
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-1 block truncate text-xs text-foreground-muted">
                      {order.customerName ?? "Cliente"} ·{" "}
                      {order.customerEmail ?? "—"} ·{" "}
                      {formatOrderDate(order.createdAt)}
                    </span>
                  </span>
                  <div className="flex w-full flex-col gap-2 sm:w-32">
                    <span className="text-[0.6rem] uppercase tracking-[0.14em] text-foreground-muted">
                      {ORDER_STATUS_LABELS[order.status]}
                    </span>
                    <OrderProgress status={order.status} compact />
                  </div>
                  <span className="text-sm">
                    {formatPrice(order.totalCents)}
                  </span>
                  <span className="text-[0.6rem] uppercase tracking-[0.14em] underline underline-offset-4">
                    Abrir
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <div className="flex items-center justify-between gap-3 text-xs text-foreground-muted">
            <span>
              Página {data.page} de {totalPages} · {data.total}{" "}
              {data.total === 1 ? "pedido" : "pedidos"}
            </span>
            <div className="flex gap-2">
              <button
                className={outlineButton}
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                Anterior
              </button>
              <button
                className={outlineButton}
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((current) => current + 1)}
              >
                Próxima
              </button>
            </div>
          </div>
        </>
      ) : null}

      <ImageLightbox
        view={viewer}
        onClose={() => setViewer(null)}
        onIndexChange={(index) =>
          setViewer((current) => (current ? { ...current, index } : current))
        }
      />
    </section>
  );
}
