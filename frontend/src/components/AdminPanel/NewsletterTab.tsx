"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

import { ApiError, apiFetch } from "../../lib/auth";
import { formatOrderDate } from "../../lib/orders";
import { notifyError } from "../../lib/toast";

type Subscriber = {
  id: string;
  email: string;
  userId: string | null;
  isActive: boolean;
  createdAt: string;
};

type SubscribersResponse = {
  items: Subscriber[];
  total: number;
  activeTotal: number;
  page: number;
  limit: number;
};

const outlineButton =
  "flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full border border-border bg-transparent px-4 text-[0.58rem] uppercase tracking-[0.14em] text-foreground transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40 sm:px-5 sm:text-[0.62rem] sm:tracking-[0.18em]";

const inputClass =
  "min-h-10 w-full rounded-sm border border-border bg-transparent px-3 text-sm text-foreground outline-none transition-colors placeholder:text-foreground-muted/70 focus:border-foreground";

export default function NewsletterTab() {
  const [data, setData] = useState<SubscribersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      params.set("page", String(page));
      params.set("limit", "20");

      const response = await apiFetch<SubscribersResponse>(
        `/admin/newsletter/subscribers?${params.toString()}`,
      );
      setData(response);
    } catch (caught) {
      const text =
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível carregar os inscritos.";
      setError(text);
      notifyError(text);
    } finally {
      setLoading(false);
    }
  }, [query, page]);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setQuery(q);
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <section
      aria-labelledby="admin-newsletter-title"
      className="flex flex-col gap-6"
    >
      <div>
        <h2
          id="admin-newsletter-title"
          className="text-[0.72rem] uppercase tracking-[0.18em]"
        >
          Newsletter
        </h2>
        <p className="mt-2 text-xs text-foreground-muted">
          Inscritos que recebem lançamentos e cupons enviados pelo painel.
          {data
            ? ` ${data.activeTotal} ativo(s) de ${data.total} inscrito(s).`
            : ""}
        </p>
      </div>

      <form
        className="grid gap-3 min-[520px]:grid-cols-[1fr_auto] min-[520px]:items-center"
        onSubmit={search}
      >
        <input
          aria-label="Buscar inscritos por e-mail"
          className={inputClass}
          placeholder="Buscar por e-mail"
          value={q}
          maxLength={100}
          onChange={(event) => setQ(event.target.value)}
        />
        <button className={outlineButton} type="submit">
          Buscar
        </button>
      </form>

      <div className="divide-y divide-border border-y border-border">
        {loading ? (
          <p className="py-10 text-center text-sm text-foreground-muted">
            Carregando inscritos...
          </p>
        ) : error ? (
          <p className="py-10 text-center text-sm text-foreground-muted">
            {error}
          </p>
        ) : data && data.items.length > 0 ? (
          data.items.map((subscriber) => (
            <div
              key={subscriber.id}
              className="flex flex-wrap items-center gap-3 py-4"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{subscriber.email}</p>
                <p className="mt-1 text-xs text-foreground-muted">
                  Inscrito em {formatOrderDate(subscriber.createdAt)}
                </p>
              </div>
              <span className="rounded-sm border border-border px-2 py-1 text-[0.58rem] uppercase tracking-[0.16em]">
                {subscriber.isActive ? "Ativo" : "Descadastrado"}
              </span>
            </div>
          ))
        ) : (
          <p className="py-10 text-center text-sm text-foreground-muted">
            Nenhum inscrito encontrado.
          </p>
        )}
      </div>

      {data && data.total > 0 ? (
        <div className="flex items-center justify-between gap-3 text-xs text-foreground-muted">
          <span>
            {data.total} inscrito(s) · página {data.page} de {totalPages}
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
      ) : null}
    </section>
  );
}
