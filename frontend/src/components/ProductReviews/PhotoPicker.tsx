"use client";

import { IconPhotoPlus, IconX } from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState } from "react";

import ImageLightbox, { type LightboxView } from "../ImageLightbox";

type PhotoPickerProps = {
  photos: File[];
  maxPhotos?: number;
  onChange: (photos: File[]) => void;
  onError: (message: string) => void;
};

export default function PhotoPicker({ photos, maxPhotos = 4, onChange, onError }: PhotoPickerProps) {
  const input = useRef<HTMLInputElement>(null);
  const [viewer, setViewer] = useState<LightboxView | null>(null);
  const photoUrls = useMemo(
    () => photos.map((photo) => URL.createObjectURL(photo)),
    [photos],
  );

  useEffect(
    () => () => photoUrls.forEach((url) => URL.revokeObjectURL(url)),
    [photoUrls],
  );

  return (
    <div className="flex flex-col items-start gap-2">
      <span className="text-sm">Fotos opcionais · até 4 imagens</span>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple
        className="sr-only" tabIndex={-1} aria-hidden="true"
        onChange={(event) => {
          const added = Array.from(event.target.files ?? []);
          const next = [...photos, ...added];
          event.target.value = "";
          if (next.length > maxPhotos || added.some((file) => file.size > 5 * 1024 * 1024)) {
            onError(`Selecione até ${maxPhotos} fotos de no máximo 5 MB cada.`);
            return;
          }
          onError("");
          onChange(next);
        }} />
      <button type="button" disabled={photos.length >= maxPhotos}
        className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border px-4 text-sm disabled:opacity-40"
        onClick={() => input.current?.click()}>
        <IconPhotoPlus size={18} aria-hidden="true" /> Adicionar fotos
      </button>
      {photos.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {photos.map((file, index) => (
            <li key={`${file.name}-${index}`} className="relative">
              <button type="button" aria-label={`Ampliar ${file.name}`}
                className="block size-16 cursor-pointer overflow-hidden rounded-sm border border-border transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                onClick={() => setViewer({ urls: photoUrls, index, label: "Foto da avaliação" })}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoUrls[index] ?? ""} alt={file.name} className="size-full object-cover" />
              </button>
              <button type="button" aria-label={`Remover ${file.name}`}
                className="absolute -top-1.5 -right-1.5 grid size-6 cursor-pointer place-items-center rounded-full border border-border bg-background text-foreground transition-colors hover:border-foreground"
                onClick={() => onChange(photos.filter((_, position) => position !== index))}>
                <IconX size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <ImageLightbox
        view={viewer}
        onClose={() => setViewer(null)}
        onIndexChange={(index) => setViewer((current) => (current ? { ...current, index } : current))}
      />
    </div>
  );
}
