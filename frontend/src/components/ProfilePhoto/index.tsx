"use client";

import { useEffect, useState } from "react";

import { publicUploadUrl } from "../../lib/api";
import { ApiError, useAuth } from "../../lib/auth";
import { deleteProfilePhoto, getProfilePhoto, saveProfilePhoto } from "../../lib/reviews";

export default function ProfilePhoto() {
  const { user } = useAuth();
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    getProfilePhoto().then((result) => { if (active) setUrl(result.avatarUrl); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  async function change(file: File | null) {
    if (busy) return;
    if (file && file.size > 5 * 1024 * 1024) {
      setMessage("A foto pode ter no máximo 5 MB.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const result = file ? await saveProfilePhoto(file) : await deleteProfilePhoto();
      setUrl(result.avatarUrl);
      setMessage(file ? "Foto de perfil atualizada." : "Foto de perfil removida.");
    } catch (caught) {
      setMessage(caught instanceof ApiError ? caught.message : "Não foi possível atualizar a foto.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={publicUploadUrl(url)} alt="Sua foto de perfil" className="size-16 rounded-full object-cover" />
      ) : (
        <span aria-hidden="true" className="flex size-16 items-center justify-center rounded-full bg-foreground/10 text-xl">{user?.name.charAt(0).toUpperCase()}</span>
      )}
      <label className="cursor-pointer rounded-full border border-border px-4 py-2 text-sm">
        {busy ? "Aguarde..." : "Alterar foto de perfil"}
        <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void change(file);
          event.target.value = "";
        }} />
      </label>
      {url && <button type="button" disabled={busy} onClick={() => void change(null)} className="text-sm underline">Remover foto</button>}
      {message && <p role="status" className="text-sm">{message}</p>}
    </div>
  );
}
