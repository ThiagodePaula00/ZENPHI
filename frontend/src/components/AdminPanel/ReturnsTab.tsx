"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

import { publicUploadUrl } from "../../lib/api";
import { ApiError, apiFetch } from "../../lib/auth";
import { formatPrice } from "../../lib/catalog";
import {
  RETURN_REJECTION_LABELS,
  RETURN_STATUS_LABELS,
  RETURN_TRACK_LABELS,
  formatReturnDate,
  reasonLabel,
  type AdminReturn,
  type AdminReturnList,
} from "../../lib/returns";
import { onOrderEvent } from "../../lib/socket";
import ImageLightbox, { type LightboxView } from "../ImageLightbox";
import AdminSelect from "./AdminSelect";
import ReturnActions from "./ReturnActions";

const outlineButton =
  "flex min-h-10 cursor-pointer items-center justify-center rounded-full border border-border bg-transparent px-4 text-[0.58rem] uppercase tracking-[0.14em] text-foreground transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40";

function errorText(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}

const STATUS_OPTIONS = [
  { value: "", label: "Todos os status" },
  ...Object.entries(RETURN_STATUS_LABELS).map(([value, label]) => ({
    value,
    label,
  })),
];

export default function ReturnsTab() {
  const [data, setData] = useState<AdminReturnList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [viewer, setViewer] = useState<LightboxView | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;

    function load() {
      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
      });

      if (statusFilter) params.set("status", statusFilter);

      apiFetch<AdminReturnList>(`/admin/returns?${params.toString()}`)
        .then((result) => {
          if (cancelled) return;
          setData(result);
          setError(null);
        })
        .catch((caught: unknown) => {
          if (cancelled) return;
          setData(null);
          setError(
            errorText(caught, "Não foi possível carregar as devoluções."),
          );
        });
    }

    load();
    const offMessage = onOrderEvent("order:message", load);
    const offUpdated = onOrderEvent("order:updated", load);
    const timer = window.setInterval(load, 15000);

    return () => {
      cancelled = true;
      offMessage();
      offUpdated();
      window.clearInterval(timer);
    };
  }, [page, statusFilter, tick]);

  function reload() {
    setTick((current) => current + 1);
  }

  function renderReturn(item: AdminReturn) {
    const expanded = expandedId === item.id;

    return (
      <li key={item.id} className="rounded-sm border border-border">
        <button
          className="flex w-full cursor-pointer flex-col gap-2 p-4 text-left transition-opacity hover:opacity-80 sm:grid sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-4"
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpandedId(expanded ? null : item.id)}
        >
          <span className="min-w-0">
            <span className="block text-[0.68rem] uppercase tracking-[0.14em]">
              {item.orderCode} · {RETURN_TRACK_LABELS[item.track]}
            </span>
            <span className="mt-1 block truncate text-xs text-foreground-muted">
              {item.customerName ?? "Cliente"} · {item.customerEmail ?? "—"} ·{" "}
              {formatReturnDate(item.createdAt)}
            </span>
            <span className="mt-1 block text-xs text-foreground-muted">
              {reasonLabel(item.reasonCode)} · {item.items.length}{" "}
              {item.items.length === 1 ? "item" : "itens"}
            </span>
          </span>
          <span className="text-[0.6rem] uppercase tracking-[0.14em] text-foreground-muted">
            {RETURN_STATUS_LABELS[item.status]}
          </span>
          <span className="text-sm">{formatPrice(item.refundAmountCents)}</span>
        </button>

        {expanded ? (
          <div className="flex flex-col gap-3 border-t border-border p-4 text-xs">
            <div>
              <p className="text-[0.58rem] uppercase tracking-[0.16em] text-foreground-muted">
                Itens selecionados
              </p>
              <ul className="mt-2 flex flex-col gap-1">
                {item.items.map((line) => (
                  <li key={line.orderItemId}>
                    {line.quantity}× {line.productName} ·{" "}
                    {line.size.toUpperCase()} / {line.colorName} —{" "}
                    {formatPrice(line.lineRefundCents)}
                  </li>
                ))}
              </ul>
            </div>

            {item.description ? (
              <div>
                <p className="text-[0.58rem] uppercase tracking-[0.16em] text-foreground-muted">
                  Descrição do cliente
                </p>
                <p className="mt-1 whitespace-pre-wrap leading-relaxed">
                  {item.description}
                </p>
              </div>
            ) : null}

            {item.photos.length > 0 ? (
              <div>
                <p className="text-[0.58rem] uppercase tracking-[0.16em] text-foreground-muted">
                  Fotos
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {item.photos.map((url, index) => (
                    <button
                      key={url}
                      type="button"
                      aria-label={`Ampliar foto ${index + 1} da devolução`}
                      className="relative size-20 cursor-pointer overflow-hidden rounded-sm border border-border transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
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
                        sizes="80px"
                        className="object-cover"
                      />
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {item.postageDeadlineAt && item.status === "pending_receipt" ? (
              <p className="text-foreground-muted">
                Prazo de postagem: {formatReturnDate(item.postageDeadlineAt)}
              </p>
            ) : null}

            {item.rejectionReason ? (
              <p className="text-foreground-muted">
                {RETURN_REJECTION_LABELS[item.rejectionCode ?? "OTHER"] ??
                  "Recusa"}
                : {item.rejectionReason}
              </p>
            ) : null}

            {item.refundError ? (
              <p className="text-amber-700 dark:text-amber-400">
                Falha no reembolso: {item.refundError}
              </p>
            ) : null}

            {item.status === "pending_receipt" ||
            item.status === "refund_failed" ? (
              <ReturnActions
                returnId={item.id}
                track={item.track}
                status={item.status}
                onChanged={reload}
              />
            ) : null}
          </div>
        ) : null}
      </li>
    );
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <section
      aria-labelledby="admin-returns-title"
      className="flex flex-col gap-5"
    >
      <div>
        <h2
          id="admin-returns-title"
          className="text-[0.72rem] uppercase tracking-[0.18em]"
        >
          Devoluções e reembolsos
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-foreground-muted">
          Solicitações dos pedidos entregues. Confira o item antes de aprovar o
          reembolso. A recusa exige motivo e publica a mensagem no chat do
          pedido.
        </p>
      </div>

      <div className="sm:w-64">
        <AdminSelect
          id="admin-returns-status"
          ariaLabel="Filtrar devoluções por status"
          value={statusFilter}
          options={STATUS_OPTIONS}
          onChange={(value) => {
            setPage(1);
            setStatusFilter(value);
          }}
        />
      </div>

      {error ? (
        <p className="py-6 text-center text-sm text-foreground-muted">{error}</p>
      ) : null}

      {!data && !error ? (
        <p className="py-8 text-center text-sm text-foreground-muted">
          Carregando devoluções...
        </p>
      ) : null}

      {data && data.items.length === 0 ? (
        <div className="border-y border-border py-10 text-center text-sm text-foreground-muted">
          Nenhuma solicitação de devolução encontrada.
        </div>
      ) : null}

      {data && data.items.length > 0 ? (
        <>
          <ul className="flex flex-col gap-3">
            {data.items.map(renderReturn)}
          </ul>

          <div className="flex items-center justify-between gap-3 text-xs text-foreground-muted">
            <span>
              Página {data.page} de {totalPages} · {data.total}{" "}
              {data.total === 1 ? "solicitação" : "solicitações"}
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
