"use client";

import { useState, type FormEvent } from "react";

import { ApiError, apiFetch } from "../../lib/auth";
import {
  ADMIN_REJECTION_OPTIONS,
  type AdminRejectionCode,
  type ReturnStatus,
  type ReturnTrack,
} from "../../lib/returns";
import { notifyConfirm, notifyError, notifySuccess } from "../../lib/toast";
import AdminSelect from "./AdminSelect";

const primaryButton =
  "flex min-h-10 cursor-pointer items-center justify-center rounded-full border border-foreground bg-foreground px-4 text-[0.58rem] uppercase tracking-[0.14em] text-background transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40";

const outlineButton =
  "flex min-h-10 cursor-pointer items-center justify-center rounded-full border border-border bg-transparent px-4 text-[0.58rem] uppercase tracking-[0.14em] text-foreground transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40";

const inputClass =
  "min-h-10 w-full rounded-sm border border-border bg-transparent px-3 text-sm text-foreground outline-none transition-colors placeholder:text-foreground-muted/70 focus:border-foreground";

const labelClass =
  "mb-1 block text-[0.58rem] uppercase tracking-[0.16em] text-foreground-muted";

function errorText(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}

export default function ReturnActions({
  returnId,
  track,
  status,
  onChanged,
}: {
  returnId: string;
  track: ReturnTrack;
  status: ReturnStatus;
  onChanged: () => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [code, setCode] = useState<AdminRejectionCode>(
    track === "DEFECT" ? "DEFECT_NOT_PROVEN" : "INSPECTION_FAILED",
  );

  const options = ADMIN_REJECTION_OPTIONS.filter((option) =>
    option.tracks.includes(track),
  );

  async function approve() {
    if (busy) return;

    const confirmed = await notifyConfirm(
      "Aprovar o reembolso? O estorno entra na fila e será processado pelo gateway.",
      { confirmLabel: "Aprovar reembolso", cancelLabel: "Voltar" },
    );

    if (!confirmed) return;

    setBusy(true);

    try {
      await apiFetch(`/admin/returns/${returnId}/approve`, {
        method: "POST",
        body: {},
      });
      notifySuccess("Reembolso aprovado e enfileirado.");
      await onChanged();
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível aprovar o reembolso."));
    } finally {
      setBusy(false);
    }
  }

  async function retryRefund() {
    if (busy) return;

    setBusy(true);

    try {
      await apiFetch(`/admin/returns/${returnId}/retry-refund`, {
        method: "POST",
        body: {},
      });
      notifySuccess("Reembolso reenfileirado.");
      await onChanged();
    } catch (caught) {
      notifyError(
        errorText(caught, "Não foi possível reenfileirar o reembolso."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function reject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const trimmed = reason.trim();

    if (trimmed.length < 5) {
      notifyError("Informe o motivo da recusa com pelo menos 5 caracteres.");
      return;
    }

    setBusy(true);

    try {
      await apiFetch(`/admin/returns/${returnId}/reject`, {
        method: "POST",
        body: { code, reason: trimmed },
      });
      setRejectOpen(false);
      setReason("");
      notifySuccess("Solicitação recusada e mensagem enviada no chat.");
      await onChanged();
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível recusar a solicitação."));
    } finally {
      setBusy(false);
    }
  }

  if (status === "refund_failed") {
    return (
      <div className="flex flex-wrap gap-2">
        <button
          className={primaryButton}
          type="button"
          disabled={busy}
          onClick={() => void retryRefund()}
        >
          {busy ? "Aguarde..." : "Tentar reembolso novamente"}
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <button
          className={primaryButton}
          type="button"
          disabled={busy}
          onClick={() => void approve()}
        >
          {busy ? "Aguarde..." : "Aprovar reembolso"}
        </button>
        <button
          className={outlineButton}
          type="button"
          disabled={busy}
          onClick={() => setRejectOpen(true)}
        >
          Recusar/rejeitar
        </button>
      </div>

      {rejectOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) {
              setRejectOpen(false);
            }
          }}
        >
          <form
            className="w-full max-w-lg rounded-t-xl border border-border bg-background p-5 text-left text-foreground shadow-xl sm:rounded-md sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`reject-title-${returnId}`}
            onSubmit={reject}
            noValidate
          >
            <h3
              id={`reject-title-${returnId}`}
              className="text-[0.7rem] uppercase tracking-[0.18em]"
            >
              Recusar devolução/reembolso
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-foreground-muted">
              O motivo é obrigatório e será publicado automaticamente no chat
              do pedido. Se a loja tiver WhatsApp configurado, a mensagem mostra
              o botão para o cliente contestar.
            </p>

            <div className="mt-4 flex flex-col gap-4">
              <div>
                <label className={labelClass} htmlFor={`reject-code-${returnId}`}>
                  Tipo de recusa
                </label>
                <AdminSelect
                  id={`reject-code-${returnId}`}
                  ariaLabel="Tipo de recusa"
                  value={code}
                  options={options.map((option) => ({
                    value: option.value,
                    label: option.label,
                  }))}
                  onChange={(value) => setCode(value as AdminRejectionCode)}
                />
              </div>

              <div>
                <label
                  className={labelClass}
                  htmlFor={`reject-reason-${returnId}`}
                >
                  Motivo da recusa
                </label>
                <textarea
                  id={`reject-reason-${returnId}`}
                  className={`${inputClass} min-h-24 py-2`}
                  maxLength={1000}
                  required
                  placeholder="Explique o motivo para o cliente"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2">
              <button
                className={primaryButton}
                type="submit"
                disabled={busy || reason.trim().length < 5}
              >
                {busy ? "Enviando..." : "Confirmar recusa"}
              </button>
              <button
                className={outlineButton}
                type="button"
                disabled={busy}
                onClick={() => setRejectOpen(false)}
              >
                Cancelar
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}
