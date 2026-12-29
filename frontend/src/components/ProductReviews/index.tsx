"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { publicUploadUrl } from "../../lib/api";
import { ApiError, useAuth } from "../../lib/auth";
import { notifyConfirm, notifyError, notifySuccess } from "../../lib/toast";
import AnimatedDialog from "../AnimatedDialog";
import AdminSelect from "../AdminPanel/AdminSelect";
import {
  deleteReview, deleteReviewAsAdmin, getEligiblePurchases, getReviews, submitReview,
  type EligiblePurchase, type Review, type ReviewPage,
} from "../../lib/reviews";
import { Stars } from "./Stars";
import PhotoPicker from "./PhotoPicker";
import EditReview from "./EditReview";

function reviewDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Sao_Paulo" }).format(new Date(value));
}

export default function ProductReviews({ slug }: { slug: string }) {
  const { status, user } = useAuth();
  const formRef = useRef<HTMLFormElement>(null);
  const scrolledToForm = useRef(false);
  const [data, setData] = useState<ReviewPage | null>(null);
  const [eligible, setEligible] = useState<EligiblePurchase[]>([]);
  const [purchase, setPurchase] = useState("");
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [viewingImages, setViewingImages] = useState<{ urls: string[]; index: number } | null>(null);
  const viewingImageCount = viewingImages?.urls.length ?? 0;

  useEffect(() => {
    let active = true;
    getReviews(slug).then((result) => {
      if (active) { setData(result); setLoadError(false); }
    }).catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [slug, status]);

  useEffect(() => {
    let active = true;
    if (status === "authenticated") {
      getEligiblePurchases(slug).then((items) => {
        if (active) { setEligible(items); const requested = new URLSearchParams(window.location.search).get("item");
          setPurchase(items.find((item) => item.id === requested)?.id ?? items[0]?.id ?? ""); }
      }).catch(() => { if (active) setError("Não foi possível consultar suas compras."); });
    }
    return () => { active = false; };
  }, [slug, status]);

  useEffect(() => {
    if (!scrolledToForm.current && window.location.hash === "#avaliar-produto" && formRef.current) {
      scrolledToForm.current = true;
      formRef.current.scrollIntoView({ block: "start", behavior: "instant" });
      formRef.current.focus({ preventScroll: true });
    }
  }, [eligible, status]);

  useEffect(() => {
    if (viewingImageCount === 0) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setViewingImages(null);
      if (event.key === "ArrowLeft") {
        setViewingImages((current) => current && ({
          ...current,
          index: (current.index - 1 + current.urls.length) % current.urls.length,
        }));
      }
      if (event.key === "ArrowRight") {
        setViewingImages((current) => current && ({
          ...current,
          index: (current.index + 1) % current.urls.length,
        }));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [viewingImageCount]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!purchase || rating < 1 || !comment.trim() || busy) return;
    setBusy(true);
    setError("");
    const body = new FormData();
    body.append("orderItemId", purchase);
    body.append("rating", String(rating));
    body.append("comment", comment.trim());
    photos.forEach((photo) => body.append("photos", photo));
    try {
      await submitReview(slug, body);
      setEligible((items) => items.filter((item) => item.id !== purchase));
      setPurchase(eligible.find((item) => item.id !== purchase)?.id ?? "");
      setRating(0);
      setComment("");
      setPhotos([]);
      notifySuccess("Avaliação publicada.");
      try {
        setData(await getReviews(slug));
      } catch {
        setLoadError(true);
        notifyError("A avaliação foi publicada, mas não foi possível atualizar a lista.");
      }
    } catch (caught) {
      const message = caught instanceof ApiError ? caught.message : "Não foi possível publicar a avaliação.";
      setError(message);
      notifyError(message);
    } finally {
      setBusy(false);
    }
  }

  function reviewSaved(updated: Pick<Review, "id" | "rating" | "comment" | "images">) {
    setData((current) => {
      if (!current) return current;
      const previous = current.items.find((item) => item.id === updated.id);
      return {
        ...current,
        average: previous && current.total ? current.average + (updated.rating - previous.rating) / current.total : current.average,
        items: current.items.map((item) => item.id === updated.id ? { ...item, ...updated } : item),
      };
    });
    setEditingId(null);
    notifySuccess("Avaliação atualizada.");
  }

  async function remove(review: Review) {
    const isAdmin = user?.role === "admin";
    if (status !== "authenticated" || (!isAdmin && !review.isMine) || removingId) return;
    if (!await notifyConfirm(isAdmin ? "Excluir esta avaliação?" : "Remover sua avaliação?", {
      confirmLabel: "Remover",
    })) return;

    setRemovingId(review.id);
    setError("");
    try {
      if (isAdmin) await deleteReviewAsAdmin(review.id);
      else await deleteReview(slug, review.id);
    } catch (caught) {
      const message = caught instanceof ApiError ? caught.message : "Não foi possível remover a avaliação.";
      setError(message);
      notifyError(message);
      setRemovingId(null);
      return;
    }

    setEditingId(null);
    setData((current) => {
      if (!current) return current;
      const total = Math.max(0, current.total - 1);
      return {
        ...current,
        total,
        average: total ? (current.average * current.total - review.rating) / total : 0,
        items: current.items.filter((item) => item.id !== review.id),
      };
    });
    notifySuccess("Avaliação removida.");
    try {
      setData(await getReviews(slug));
      setLoadError(false);
    } catch {
      setLoadError(true);
      const message = "A avaliação foi removida, mas não foi possível atualizar a lista.";
      setError(message);
      notifyError(message);
    }
    if (status === "authenticated") {
      try {
        const items = await getEligiblePurchases(slug);
        setEligible(items);
        setPurchase((current) => items.some((item) => item.id === current) ? current : items[0]?.id ?? "");
      } catch {
        const message = "A avaliação foi removida, mas não foi possível atualizar suas compras elegíveis.";
        setError(message);
        notifyError(message);
      }
    }
    setRemovingId(null);
  }

  function stepViewingImage(direction: number) {
    setViewingImages((current) => current && ({
      ...current,
      index: (current.index + direction + current.urls.length) % current.urls.length,
    }));
  }

  async function more() {
    if (!data || busy) return;
    setBusy(true);
    try {
      const next = await getReviews(slug, data.page + 1);
      setData({ ...next, items: [...data.items, ...next.items] });
    } catch {
      setError("Não foi possível carregar mais avaliações.");
      notifyError("Não foi possível carregar mais avaliações.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto mt-24 w-full max-w-272" aria-labelledby="reviews-title">
      <div className="mb-6 border-b border-border pb-4">
        <h2 id="reviews-title" className="text-[clamp(1rem,1.6vw,1.4rem)] font-bold uppercase leading-tight tracking-[0.12em]">Avaliações</h2>
        {data && data.total > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Stars rating={data.average} />
            <span className="text-sm">{data.average.toFixed(1).replace(".", ",")} / 5 · {data.total} {data.total === 1 ? "avaliação" : "avaliações"}</span>
          </div>
        )}
      </div>

      {loadError && <p role="alert" className="text-sm">Não foi possível carregar as avaliações.</p>}
      {data?.total === 0 && <p className="text-sm text-foreground-muted">Este produto ainda não tem avaliações.</p>}
      {data?.items.map((review) => (
        <article key={review.id} className="border-b border-border py-6">
          <div className="flex items-center gap-3">
            {review.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={publicUploadUrl(review.avatarUrl)} alt={`Foto de perfil de ${review.name}`} className="size-10 rounded-full object-cover" />
            ) : (
              <span aria-hidden="true" className="flex size-10 items-center justify-center rounded-full bg-foreground/10 text-sm">{review.name.charAt(0).toUpperCase()}</span>
            )}
            <div>
              <p className="text-sm font-medium">{review.name}</p>
              <time dateTime={review.createdAt} className="text-xs text-foreground-muted">{reviewDate(review.createdAt)}</time>
            </div>
          </div>
          {status === "authenticated" && editingId === review.id && review.isMine ? (
            <EditReview slug={slug} review={review} onCancel={() => setEditingId(null)} onSaved={reviewSaved} />
          ) : (
            <>
          <div className="mt-3"><Stars rating={review.rating} /></div>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed">{review.comment}</p>
          {review.images.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {review.images.map((url, index) => (
                <button key={url} type="button" aria-label={`Ampliar foto ${index + 1} da avaliação`}
                  onClick={() => setViewingImages({ urls: review.images, index })}
                  className="overflow-hidden rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={publicUploadUrl(url)} alt={`Foto ${index + 1} da avaliação`} className="size-28 object-cover" />
                </button>
              ))}
            </div>
          )}
            </>
          )}
          {status === "authenticated" && (review.isMine || user?.role === "admin") && (
            <div className="mt-4 flex flex-wrap gap-3">
              {review.isMine && editingId !== review.id && (
                <button type="button" className="rounded-full border border-border px-4 py-2 text-sm"
                  onClick={() => setEditingId(review.id)}>
                  Editar avaliação
                </button>
              )}
              <button type="button" disabled={removingId === review.id}
                className="rounded-full border border-border px-4 py-2 text-sm disabled:opacity-50"
                onClick={() => void remove(review)}>
                {removingId === review.id ? "Removendo..." : "Remover avaliação"}
              </button>
            </div>
          )}
        </article>
      ))}
      {data && data.items.length < data.total && (
        <button type="button" disabled={busy} onClick={() => void more()} className="mt-5 rounded-full border border-border px-5 py-2 text-sm disabled:opacity-50">Carregar mais</button>
      )}

      {status === "anonymous" && (
        <p className="mt-6 text-sm text-foreground-muted"><Link href="/entrar" className="underline">Entre na sua conta</Link> para avaliar uma compra entregue.</p>
      )}
      {status === "authenticated" && eligible.length > 0 && (
        <form id="avaliar-produto" ref={formRef} tabIndex={-1} onSubmit={(event) => void send(event)} className="mt-8 scroll-mt-28 flex max-w-xl flex-col gap-4 rounded-xl border border-border p-5">
          <h3 className="font-medium">Avaliar produto</h3>
          <label className="flex flex-col gap-2 text-sm">
            Compra entregue
            <AdminSelect
              ariaLabel="Compra entregue"
              value={purchase}
              options={eligible.map((item) => ({
                value: item.id,
                label: `${item.code} · ${item.size.toUpperCase()} · ${item.colorName}`,
              }))}
              onChange={setPurchase}
            />
          </label>
          <div>
            <p className="mb-2 text-sm">Sua nota {rating ? `· ${rating.toLocaleString("pt-BR")} / 5` : ""}</p>
            <Stars rating={rating} onChange={setRating} />
          </div>
          <label className="flex flex-col gap-2 text-sm">
            Comentário
            <textarea required maxLength={2000} value={comment} onChange={(event) => setComment(event.target.value)} rows={4} className="rounded-md border border-border bg-background p-2" />
          </label>
          <PhotoPicker photos={photos} onChange={setPhotos} onError={setError} />
          <button disabled={busy || rating < 1 || !comment.trim()} className="self-start rounded-full bg-foreground px-5 py-2 text-sm text-background disabled:opacity-50">{busy ? "Publicando..." : "Publicar avaliação"}</button>
        </form>
      )}
      {error && <p role="alert" className="mt-3 text-sm">{error}</p>}
      <AnimatedDialog
        open={viewingImages !== null}
        onClose={() => setViewingImages(null)}
        overlayClassName="fixed inset-0 z-50 flex flex-col bg-background/95 backdrop-blur-sm"
        panelClassName="flex min-h-0 flex-1 flex-col"
        ariaLabel="Foto da avaliação"
      >
        {viewingImages ? (
          <>
            <div className="flex items-center justify-between px-5 py-4">
              <span className="text-sm text-foreground-muted">
                {viewingImages.index + 1} / {viewingImages.urls.length}
              </span>
              <button
                type="button"
                className="rounded-full border border-border px-4 py-2 text-sm"
                onClick={() => setViewingImages(null)}
                aria-label="Fechar foto ampliada"
              >
                Fechar
              </button>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center gap-3 px-3 sm:px-6">
              {viewingImages.urls.length > 1 && (
                <button
                  type="button"
                  className="rounded-full border border-border px-3 py-2 text-sm"
                  onClick={() => stepViewingImage(-1)}
                  aria-label="Foto anterior"
                >
                  &lt;
                </button>
              )}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={publicUploadUrl(
                  viewingImages.urls[viewingImages.index]!,
                )}
                alt={`Foto ${viewingImages.index + 1} da avaliação ampliada`}
                className="max-h-full max-w-full object-contain"
              />
              {viewingImages.urls.length > 1 && (
                <button
                  type="button"
                  className="rounded-full border border-border px-3 py-2 text-sm"
                  onClick={() => stepViewingImage(1)}
                  aria-label="Próxima foto"
                >
                  &gt;
                </button>
              )}
            </div>
            {viewingImages.urls.length > 1 && (
              <div className="flex justify-center gap-2 overflow-x-auto px-5 pb-6">
                {viewingImages.urls.map((url, index) => (
                  <button
                    key={url}
                    type="button"
                    aria-label={`Ver foto ${index + 1}`}
                    aria-current={index === viewingImages.index}
                    className={`relative size-14 shrink-0 overflow-hidden rounded-sm border ${index === viewingImages.index ? "border-foreground" : "border-border"}`}
                    onClick={() =>
                      setViewingImages((current) =>
                        current ? { ...current, index } : current,
                      )
                    }
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={publicUploadUrl(url)}
                      alt={`Foto ${index + 1} da avaliação`}
                      className="size-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </>
        ) : null}
      </AnimatedDialog>
    </section>
  );
}
