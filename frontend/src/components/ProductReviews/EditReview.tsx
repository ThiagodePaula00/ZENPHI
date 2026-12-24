"use client";

import { useState, type FormEvent } from "react";

import { publicUploadUrl } from "../../lib/api";
import { ApiError } from "../../lib/auth";
import { updateReview, type Review } from "../../lib/reviews";
import { notifyError } from "../../lib/toast";
import PhotoPicker from "./PhotoPicker";
import { Stars } from "./Stars";

export default function EditReview({ slug, review, onCancel, onSaved }: {
  slug: string;
  review: Review;
  onCancel: () => void;
  onSaved: (review: Pick<Review, "id" | "rating" | "comment" | "images">) => void;
}) {
  const [rating, setRating] = useState(review.rating);
  const [comment, setComment] = useState(review.comment);
  const [retained, setRetained] = useState(review.images);
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !comment.trim()) return;
    setBusy(true);
    setError("");
    const body = new FormData();
    body.append("rating", String(rating));
    body.append("comment", comment.trim());
    body.append("retainedImages", JSON.stringify(retained));
    photos.forEach((photo) => body.append("photos", photo));
    try {
      onSaved(await updateReview(slug, review.id, body));
    } catch (caught) {
      const message = caught instanceof ApiError ? caught.message : "Não foi possível salvar a avaliação.";
      setError(message);
      notifyError(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(event) => void save(event)} className="mt-4 flex max-w-xl flex-col gap-4">
      <h3 className="font-medium">Editar avaliação</h3>
      <div><p className="mb-2 text-sm">Sua nota</p><Stars rating={rating} onChange={setRating} /></div>
      <label className="flex flex-col gap-2 text-sm">
        Comentário
        <textarea required maxLength={2000} rows={4} value={comment} onChange={(event) => setComment(event.target.value)}
          className="rounded-md border border-border bg-background p-2" />
      </label>
      {retained.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {retained.map((url, index) => (
            <div key={url} className="flex flex-col items-start gap-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={publicUploadUrl(url)} alt={`Foto ${index + 1} da avaliação`} className="size-20 rounded-md object-cover" />
              <button type="button" className="text-xs underline" onClick={() => {
                setRetained((current) => current.filter((item) => item !== url));
              }}>Remover foto</button>
            </div>
          ))}
        </div>
      )}
      <PhotoPicker photos={photos} maxPhotos={4 - retained.length} onChange={setPhotos} onError={setError} />
      {error && <p role="alert" className="text-sm">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button disabled={busy || !comment.trim()} className="rounded-full bg-foreground px-5 py-2 text-sm text-background disabled:opacity-40">
          {busy ? "Salvando..." : "Salvar alterações"}
        </button>
        <button type="button" disabled={busy} onClick={onCancel} className="rounded-full border border-border px-5 py-2 text-sm">Cancelar</button>
      </div>
    </form>
  );
}
