"use client";

import { IconPhotoPlus, IconX } from "@tabler/icons-react";
import { useRef } from "react";

type PhotoPickerProps = {
  photos: File[];
  maxPhotos?: number;
  onChange: (photos: File[]) => void;
  onError: (message: string) => void;
};

export default function PhotoPicker({ photos, maxPhotos = 4, onChange, onError }: PhotoPickerProps) {
  const input = useRef<HTMLInputElement>(null);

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
        <ul className="flex flex-col gap-1 text-xs">
          {photos.map((file, index) => (
            <li key={`${file.name}-${index}`} className="flex items-center gap-2">
              <span className="max-w-64 truncate">{file.name}</span>
              <button type="button" aria-label={`Remover ${file.name}`}
                onClick={() => onChange(photos.filter((_, position) => position !== index))}>
                <IconX size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
