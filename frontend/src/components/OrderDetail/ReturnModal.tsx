"use client";

import { IconCheck, IconTruckReturn, IconUpload, IconX } from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import AdminSelect from "../AdminPanel/AdminSelect";
import ImageLightbox, { type LightboxView } from "../ImageLightbox";

import { ApiError, apiFetch } from "../../lib/auth";
import { formatPrice } from "../../lib/catalog";
import type { OrderDetail } from "../../lib/orders";
import {
  DEFECT_REASONS,
  RETURN_TRACK_LABELS,
  TEST_RETURN_ADDRESS,
  WITHDRAWAL_REASONS,
  refundedReturnedQuantity,
  returnedQuantity,
  estimateItemRefund,
  formatReturnDate,
  validateReturnForm,
  validReturnPhoto,
  type OrderReturn,
  type ReturnTrack,
} from "../../lib/returns";
import { notifyError, notifySuccess } from "../../lib/toast";

const primaryButton =
  "flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full border border-foreground bg-foreground px-5 text-[0.62rem] uppercase tracking-[0.18em] text-background transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40";

const outlineButton =
  "flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full border border-border bg-transparent px-5 text-[0.62rem] uppercase tracking-[0.18em] text-foreground transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40";

const inputClass =
  "min-h-11 w-full rounded-sm border border-border bg-transparent px-3 text-sm text-foreground outline-none transition-colors placeholder:text-foreground-muted/70 focus:border-foreground";

const labelClass =
  "mb-1 block text-[0.58rem] uppercase tracking-[0.16em] text-foreground-muted";

function errorText(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}

export default function ReturnModal({
  order,
  onClose,
  onChanged,
}: {
  order: OrderDetail;
  onClose: () => void;
  onChanged: () => Promise<void> | void;
}) {
  const [track, setTrack] = useState<ReturnTrack>("WITHDRAWAL");
  const [reasonCode, setReasonCode] = useState("");
  const [description, setDescription] = useState("");
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<OrderReturn | null>(null);
  const [viewer, setViewer] = useState<LightboxView | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const photoUrls = useMemo(
    () => photos.map((photo) => URL.createObjectURL(photo)),
    [photos],
  );

  useEffect(
    () => () => photoUrls.forEach((url) => URL.revokeObjectURL(url)),
    [photoUrls],
  );

  const reasons = track === "WITHDRAWAL" ? WITHDRAWAL_REASONS : DEFECT_REASONS;

  function changeTrack(next: ReturnTrack) {
    setTrack(next);
    setReasonCode("");
    if (next === "WITHDRAWAL") setPhotos([]);
  }

  function toggleItem(itemId: string, checked: boolean) {
    setSelected((current) => ({ ...current, [itemId]: checked }));
    setQuantities((current) => ({ ...current, [itemId]: current[itemId] ?? 1 }));
  }

  function addPhotos(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;

    const next = [...photos];

    for (const file of Array.from(fileList)) {
      const issue = validReturnPhoto(file);

      if (issue) {
        notifyError(issue);
        continue;
      }

      if (next.length >= 4) {
        notifyError("Envie no máximo 4 fotos.");
        break;
      }

      next.push(file);
    }

    setPhotos(next);
  }

  const selectedItems = order.items
    .filter((item) => selected[item.id])
    .map((item) => ({
      item,
      quantity: Math.min(
        Math.max(1, quantities[item.id] ?? 1),
        Math.max(
          1,
          item.quantity - returnedQuantity(order.returns ?? [], item.id),
        ),
      ),
    }));

  const estimateCents = selectedItems.reduce(
    (sum, entry) =>
      sum +
      estimateItemRefund({
        lineTotalCents: entry.item.lineTotalCents,
        quantity: entry.item.quantity,
        selectedQuantity: entry.quantity,
        subtotalCents: order.subtotalCents,
        discountCents: order.discountCents,
      }),
    0,
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const values = {
      track,
      reasonCode,
      description: description.trim(),
      items: selectedItems.map((entry) => ({
        orderItemId: entry.item.id,
        quantity: entry.quantity,
      })),
      photos,
    };
    const issue = validateReturnForm(values);

    if (issue) {
      notifyError(issue);
      return;
    }

    const form = new FormData();
    form.append("track", values.track);
    form.append("reasonCode", values.reasonCode);
    if (values.description) form.append("description", values.description);
    form.append("items", JSON.stringify(values.items));
    for (const photo of values.photos) form.append("photos", photo, photo.name);

    setBusy(true);

    try {
      const result = await apiFetch<OrderReturn>(`/orders/${order.id}/returns`, {
        method: "POST",
        body: form,
      });
      setCreated(result);
      notifySuccess("Solicitação de devolução registrada.");
      await onChanged();
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível abrir a devolução."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-xl border border-border bg-background p-5 text-left text-foreground shadow-xl sm:rounded-md sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby="return-modal-title"
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h2
              id="return-modal-title"
              className="flex items-center gap-2 text-[0.72rem] uppercase tracking-[0.18em]"
            >
              <IconTruckReturn className="size-4" stroke={1.75} aria-hidden="true" />
              Solicitar devolução/reembolso
            </h2>
            <p className="mt-2 text-xs text-foreground-muted">
              Pedido {order.code}. O reembolso só é processado após a chegada e
              conferência na loja.
            </p>
          </div>
          <button
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border border-border transition-colors hover:border-foreground"
            type="button"
            aria-label="Fechar"
            disabled={busy}
            onClick={onClose}
          >
            <IconX className="size-4" stroke={1.75} aria-hidden="true" />
          </button>
        </div>

        {created ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-start gap-3 rounded-sm border border-emerald-600/40 bg-emerald-600/10 p-4 text-sm">
              <IconCheck className="mt-0.5 size-4 shrink-0" stroke={1.75} aria-hidden="true" />
              <div className="flex flex-col gap-2">
                <p className="text-[0.68rem] uppercase tracking-[0.14em]">
                  Solicitação aberta
                </p>
                {created.track === "WITHDRAWAL" ? (
                  <>
                    <p className="text-xs leading-relaxed text-foreground-muted">
                      {created.postageDeadlineAt
                        ? `Prazo de 7 dias corridos para postagem, até ${formatReturnDate(created.postageDeadlineAt)}.`
                        : "Prazo de 7 dias corridos para postagem."}
                    </p>
                    <p className="rounded-sm border border-border bg-background p-3 text-xs leading-relaxed">
                      Envie para: <strong>{TEST_RETURN_ADDRESS}</strong>
                    </p>
                  </>
                ) : (
                  <p className="text-xs leading-relaxed text-foreground-muted">
                    A solicitação foi registrada no chat do pedido com as fotos
                    anexadas. A loja vai orientar o envio do item.
                  </p>
                )}
                <p className="text-xs leading-relaxed text-foreground-muted">
                  O reembolso de{" "}
                  {formatPrice(created.refundAmountCents)} só é processado após a
                  chegada e conferência na loja.
                </p>
              </div>
            </div>
            <div>
              <button className={primaryButton} type="button" onClick={onClose}>
                Fechar
              </button>
            </div>
          </div>
        ) : (
          <form className="flex flex-col gap-5" onSubmit={submit} noValidate>
            <fieldset>
              <legend className={labelClass}>Tipo de solicitação</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {(["WITHDRAWAL", "DEFECT"] as ReturnTrack[]).map((value) => (
                  <button
                    key={value}
                    className={`rounded-sm border px-3 py-3 text-left text-sm transition-colors ${
                      track === value
                        ? "border-foreground bg-foreground/5"
                        : "border-border hover:border-foreground"
                    }`}
                    type="button"
                    aria-pressed={track === value}
                    onClick={() => changeTrack(value)}
                  >
                    <span className="block text-[0.62rem] uppercase tracking-[0.14em]">
                      {RETURN_TRACK_LABELS[value]}
                    </span>
                    <span className="mt-1 block text-xs text-foreground-muted">
                      {value === "WITHDRAWAL"
                        ? "Desistência, tamanho ou ajuste. Postagem em até 7 dias."
                        : "Produto com defeito ou diferente do pedido. Envie fotos."}
                    </span>
                  </button>
                ))}
              </div>
            </fieldset>

            <div>
              <label className={labelClass} htmlFor="return-reason">
                Motivo
              </label>
              <AdminSelect
                id="return-reason"
                ariaLabel="Motivo"
                value={reasonCode}
                options={[
                  { value: "", label: "Selecione o motivo" },
                  ...reasons.map((reason) => ({
                    value: reason.value,
                    label: reason.label,
                  })),
                ]}
                onChange={setReasonCode}
              />
            </div>

            <fieldset>
              <legend className={labelClass}>Itens e quantidades</legend>
              <ul className="divide-y divide-border border-y border-border">
                {order.items.map((item) => {
                  const activeQuantity = returnedQuantity(
                    order.returns ?? [],
                    item.id,
                  );
                  const refundedQuantity = refundedReturnedQuantity(
                    order.returns ?? [],
                    item.id,
                  );
                  const available = item.quantity - activeQuantity;
                  const disabled = available <= 0;

                  return (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <label className="flex min-w-0 flex-1 items-start gap-3 text-sm">
                        <input
                          className="mt-1 size-4 shrink-0 accent-foreground"
                          type="checkbox"
                          disabled={disabled}
                          checked={!disabled && Boolean(selected[item.id])}
                          onChange={(event) =>
                            toggleItem(item.id, event.target.checked)
                          }
                        />
                        <span className="min-w-0">
                          <span className="block">
                            {item.productName}
                          </span>
                          <span className="mt-0.5 block text-xs text-foreground-muted">
                            {item.size.toUpperCase()} · {item.colorName} ·{" "}
                            {item.quantity} un.
                            {disabled
                              ? refundedQuantity >= item.quantity
                                ? " · já reembolsado"
                                : " · já em devolução"
                              : available < item.quantity
                                ? ` · ${available} disponível(is)`
                                : ""}
                          </span>
                        </span>
                      </label>
                      {!disabled && selected[item.id] ? (
                        <label className="flex items-center gap-2 text-xs text-foreground-muted">
                          Qtd.
                          <input
                            className="min-h-9 w-20 rounded-sm border border-border bg-transparent px-2 text-sm text-foreground outline-none focus:border-foreground"
                            type="number"
                            min={1}
                            max={available}
                            value={quantities[item.id] ?? 1}
                            onChange={(event) =>
                              setQuantities((current) => ({
                                ...current,
                                [item.id]: Math.min(
                                  available,
                                  Math.max(1, Number(event.target.value) || 1),
                                ),
                              }))
                            }
                          />
                        </label>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </fieldset>

            {track === "DEFECT" ? (
              <>
                <div>
                  <label className={labelClass} htmlFor="return-description">
                    Descrição do defeito
                  </label>
                  <textarea
                    id="return-description"
                    className={`${inputClass} min-h-24 py-2`}
                    maxLength={2000}
                    placeholder="Conte o que aconteceu com o produto"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                  />
                </div>

                <div>
                  <span className={labelClass}>Fotos do defeito (1 a 4)</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      className={outlineButton}
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                    >
                      <IconUpload className="size-4" stroke={1.75} aria-hidden="true" />
                      Escolher fotos
                    </button>
                    <input
                      ref={photoInputRef}
                      className="sr-only"
                      type="file"
                      tabIndex={-1}
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      aria-hidden="true"
                      onChange={(event) => {
                        addPhotos(event.target.files);
                        event.target.value = "";
                      }}
                    />
                    <span className="text-xs text-foreground-muted">
                      JPEG, PNG ou WebP até 5 MB cada.
                    </span>
                  </div>
                  {photos.length > 0 ? (
                    <ul className="mt-3 flex flex-wrap gap-2">
                      {photos.map((photo, index) => (
                        <li key={`${photo.name}-${index}`} className="relative">
                          <button
                            type="button"
                            className="relative block size-16 cursor-pointer overflow-hidden rounded-sm border border-border transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                            aria-label={`Ampliar ${photo.name}`}
                            onClick={() =>
                              setViewer({
                                urls: photoUrls,
                                index,
                                label: "Foto do defeito",
                              })
                            }
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={photoUrls[index] ?? ""}
                              alt={photo.name}
                              className="size-full object-cover"
                            />
                          </button>
                          <button
                            type="button"
                            className="absolute -top-1.5 -right-1.5 grid size-6 cursor-pointer place-items-center rounded-full border border-border bg-background text-foreground transition-colors hover:border-foreground"
                            aria-label={`Remover ${photo.name}`}
                            onClick={() =>
                              setPhotos((current) =>
                                current.filter((_, position) => position !== index),
                              )
                            }
                          >
                            <IconX className="size-3.5" stroke={1.75} aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </>
            ) : (
              <div className="rounded-sm border border-border bg-foreground/5 p-3 text-xs leading-relaxed text-foreground-muted">
                Depois de confirmar, você verá o prazo de 7 dias corridos para
                postagem e o endereço de envio. O endereço é de teste:{" "}
                <span className="text-foreground">{TEST_RETURN_ADDRESS}</span>.
              </div>
            )}

            <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-4 text-sm">
              <span className="text-[0.62rem] uppercase tracking-[0.14em] text-foreground-muted">
                Reembolso estimado
              </span>
              <span>{formatPrice(estimateCents)}</span>
            </div>
            <p className="-mt-2 text-[0.68rem] text-foreground-muted">
              Valor proporcional aos itens selecionados, considerando descontos
              e cupom. O valor final é calculado pela loja.
            </p>

            <div className="flex flex-wrap gap-2">
              <button className={primaryButton} type="submit" disabled={busy}>
                {busy ? "Enviando..." : "Confirmar solicitação"}
              </button>
              <button
                className={outlineButton}
                type="button"
                disabled={busy}
                onClick={onClose}
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </div>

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
