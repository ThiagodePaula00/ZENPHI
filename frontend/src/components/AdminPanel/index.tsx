"use client";

import {
  IconChevronDown,
  IconChevronUp,
  IconHome,
  IconMail,
  IconPackage,
  IconTruckReturn,
  IconPlus,
  IconShirt,
  IconTicket,
  IconTrash,
  IconUpload,
  IconUser,
} from "@tabler/icons-react";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import {
  ApiError,
  apiFetch,
  saveAdminHome,
  uploadImage,
  useAuth,
} from "../../lib/auth";
import { formatPrice } from "../../lib/catalog";
import { notifyConfirm, notifyError, notifySuccess } from "../../lib/toast";
import { AccountDetails } from "../AccountPanel";
import AdminSelect from "./AdminSelect";
import AdminWhatsappCard from "./AdminWhatsappCard";
import CouponsTab from "./CouponsTab";
import NewsletterTab from "./NewsletterTab";
import OrdersTab from "./OrdersTab";
import RestockPanel from "./RestockPanel";
import ReturnsTab from "./ReturnsTab";

type AdminTab =
  | "products"
  | "home"
  | "orders"
  | "returns"
  | "coupons"
  | "newsletter"
  | "account";
type ProductStatus = "draft" | "active" | "archived";
type StockStatus = "in_stock" | "low_stock" | "out_of_stock";
type ProductCategory =
  | "camisetas"
  | "calcas"
  | "casacos"
  | "shorts"
  | "acessorios";
type ProductSize = "pp" | "p" | "m" | "g" | "gg" | "u";

type VariantForm = {
  id?: string;
  size: ProductSize;
  colorName: string;
  colorHex: string;
  sku: string;
  stockQuantity: number;
};

type ImageForm = {
  url: string;
  alt: string;
  colorName: string | null;
};

type ProductDetail = {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: ProductCategory;
  priceCents: number;
  compareAtPriceCents: number | null;
  isFeatured: boolean;
  status: ProductStatus;
  variants: (VariantForm & { id: string })[];
  images: ImageForm[];
};

type ProductListItem = {
  id: string;
  slug: string;
  name: string;
  category: ProductCategory;
  priceCents: number;
  status: ProductStatus;
  stockStatus: StockStatus;
  stockTotal: number;
  variantCount: number;
  imageUrl: string | null;
};

type ProductsResponse = {
  items: ProductListItem[];
  total: number;
  page: number;
  limit: number;
};

const CATEGORY_OPTIONS: { value: ProductCategory; label: string }[] = [
  { value: "camisetas", label: "Camisetas" },
  { value: "calcas", label: "Calças" },
  { value: "casacos", label: "Casacos" },
  { value: "shorts", label: "Shorts" },
  { value: "acessorios", label: "Acessórios" },
];

const SIZE_OPTIONS: ProductSize[] = ["pp", "p", "m", "g", "gg", "u"];
const STATUS_OPTIONS: { value: ProductStatus; label: string }[] = [
  { value: "active", label: "Ativo" },
  { value: "draft", label: "Rascunho" },
  { value: "archived", label: "Arquivado" },
];

const primaryButton =
  "flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full border border-foreground bg-foreground px-4 text-[0.58rem] uppercase tracking-[0.14em] text-background transition-opacity hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40 sm:px-5 sm:text-[0.62rem] sm:tracking-[0.18em]";

const outlineButton =
  "flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-full border border-border bg-transparent px-4 text-[0.58rem] uppercase tracking-[0.14em] text-foreground transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40 sm:px-5 sm:text-[0.62rem] sm:tracking-[0.18em]";

const smallButton =
  "grid size-8 cursor-pointer place-items-center rounded-sm border border-border text-foreground transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:cursor-not-allowed disabled:opacity-40";

const inputClass =
  "min-h-10 w-full rounded-sm border border-border bg-transparent px-3 text-sm text-foreground outline-none transition-colors focus:border-foreground";

const labelClass =
  "mb-1 block text-[0.58rem] uppercase tracking-[0.18em] text-foreground-muted";

function errorText(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.message : fallback;
}

function centsFromInput(value: string): number {
  const normalized = value.trim().replace(",", ".");
  if (!normalized) return 0;
  const number = Number(normalized);
  return Number.isFinite(number) ? Math.round(number * 100) : 0;
}

function inputFromCents(cents: number | null): string {
  return cents === null ? "" : (cents / 100).toFixed(2);
}

function priceWithDiscount(originalValue: string, pctValue: string): string | null {
  const originalCents = centsFromInput(originalValue);
  const pct = Number(pctValue.trim().replace(",", "."));

  if (
    originalCents <= 0 ||
    !Number.isFinite(pct) ||
    pct <= 0 ||
    pct >= 100
  ) {
    return null;
  }

  return (Math.round((originalCents * (100 - pct)) / 100) / 100).toFixed(2);
}

function publicImageSrc(url: string): string {
  return url.startsWith("/uploads/")
    ? url.replace("/uploads/", "/api/uploads/")
    : url;
}

function ImageThumb({ url, alt }: { url: string; alt: string }) {
  return (
    <div className="relative size-20 shrink-0 overflow-hidden rounded-sm border border-border bg-foreground/5">
      <Image src={publicImageSrc(url)} alt={alt || "Imagem do produto"} fill sizes="80px" className="object-contain" />
    </div>
  );
}

function moveAt<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= items.length) return items;
  const next = [...items];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function draftKey(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2)}`;
}

function ProductForm({
  initial,
  onSaved,
  onCancel,
}: {
  initial: ProductDetail | null;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [category, setCategory] = useState<ProductCategory>(
    initial?.category ?? "camisetas",
  );
  const [price, setPrice] = useState(
    inputFromCents(initial?.priceCents ?? 0),
  );
  const [comparePrice, setComparePrice] = useState(
    inputFromCents(initial?.compareAtPriceCents ?? null),
  );
  const [discountPct, setDiscountPct] = useState(
    initial?.compareAtPriceCents && initial.compareAtPriceCents > initial.priceCents
      ? String(
          Math.round(
            ((initial.compareAtPriceCents - initial.priceCents) /
              initial.compareAtPriceCents) *
              100,
          ),
        )
      : "",
  );
  const [sendToNewsletter, setSendToNewsletter] = useState(false);
  const [isFeatured, setIsFeatured] = useState(initial?.isFeatured ?? false);
  const [status, setStatus] = useState<ProductStatus>(
    initial?.status ?? "active",
  );
  const [variants, setVariants] = useState<VariantForm[]>(
    initial?.variants.length
      ? initial.variants.map((variant) => ({
          id: variant.id,
          size: variant.size,
          colorName: variant.colorName,
          colorHex: variant.colorHex ?? "#111111",
          sku: variant.sku,
          stockQuantity: variant.stockQuantity,
        }))
      : [
          {
            size: "p",
            colorName: "Preto",
            colorHex: "#111111",
            sku: "",
            stockQuantity: 0,
          },
        ],
  );
  const [images, setImages] = useState<ImageForm[]>(
    initial?.images.map((image) => ({
      url: image.url,
      alt: image.alt,
      colorName: image.colorName,
    })) ?? [],
  );
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const colorNames = uniqueColors(variants);

  function updateVariant(index: number, patch: Partial<VariantForm>) {
    setVariants((current) =>
      current.map((variant, position) =>
        position === index ? { ...variant, ...patch } : variant,
      ),
    );
  }

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;

    setUploading(true);

    try {
      for (const file of Array.from(files)) {
        const uploaded = await uploadImage(file);
        setImages((current) => [
          ...current,
          {
            url: uploaded.url,
            alt: file.name.replace(/\.[^.]+$/, "").slice(0, 160),
            colorName: null,
          },
        ]);
      }
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível enviar a imagem."));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function moveImage(index: number, direction: -1 | 1) {
    setImages((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (name.trim().length < 2) {
      notifyError("Informe o nome do produto.");
      return;
    }
    if (variants.some((variant) => !variant.colorName.trim())) {
      notifyError("Todas as variantes precisam de uma cor.");
      return;
    }

    const priceCents = centsFromInput(price);
    const compareAtPriceCents = comparePrice.trim()
      ? centsFromInput(comparePrice)
      : null;

    if (priceCents <= 0) {
      notifyError("Informe o preço com desconto.");
      return;
    }
    if (compareAtPriceCents !== null && compareAtPriceCents <= priceCents) {
      notifyError("O preço original precisa ser maior que o preço com desconto.");
      return;
    }

    const payload = {
      name: name.trim(),
      slug: slug.trim() || undefined,
      description: description.trim(),
      category,
      priceCents,
      compareAtPriceCents,
      isFeatured,
      status,
      sendToNewsletter: initial
        ? undefined
        : sendToNewsletter && status === "active"
          ? true
          : undefined,
      variants: variants.map((variant) => ({
        id: variant.id,
        size: variant.size,
        colorName: variant.colorName.trim(),
        colorHex: variant.colorHex.trim() || null,
        sku: variant.sku.trim() || undefined,
        stockQuantity: Math.max(0, Math.floor(variant.stockQuantity)),
      })),
      images: images.map((image) => ({
        url: image.url,
        alt: image.alt.trim(),
        colorName: image.colorName || null,
      })),
    };

    setBusy(true);

    try {
      await apiFetch(
        initial ? `/admin/products/${initial.id}` : "/admin/products",
        { method: initial ? "PATCH" : "POST", body: payload },
      );
      if (!initial && sendToNewsletter && status === "active") {
        notifySuccess("Produto criado e enviado para a newsletter.");
      }
      onSaved();
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível salvar o produto."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="flex flex-col gap-8" onSubmit={submit} noValidate>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[0.72rem] uppercase tracking-[0.18em]">
            {initial ? "Editar produto" : "Criar produto"}
          </h2>
          <p className="mt-1 text-xs text-foreground-muted">
            {initial
              ? "Alterações refletem na loja ao salvar."
              : "Preencha os dados, variantes e imagens do produto."}
          </p>
        </div>
        <button className={outlineButton} type="button" onClick={onCancel}>
          Voltar
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className={labelClass} htmlFor="admin-product-name">Nome</label>
          <input id="admin-product-name" className={inputClass} value={name} maxLength={140} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div>
          <label className={labelClass} htmlFor="admin-product-slug">Slug</label>
          <input id="admin-product-slug" className={inputClass} value={slug} maxLength={140} placeholder="gerado automaticamente" onChange={(e) => setSlug(e.target.value)} />
        </div>
        <div>
          <label className={labelClass} htmlFor="admin-product-category">Categoria</label>
          <AdminSelect
            id="admin-product-category"
            ariaLabel="Categoria"
            value={category}
            options={CATEGORY_OPTIONS}
            onChange={(value) => setCategory(value as ProductCategory)}
          />
        </div>
        <div className="sm:col-span-2">
          <label className={labelClass} htmlFor="admin-product-description">Descrição</label>
          <textarea id="admin-product-description" className={`${inputClass} min-h-24 py-2`} value={description} maxLength={5000} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div>
          <label className={labelClass} htmlFor="admin-product-compare">Preço original (R$)</label>
          <input
            id="admin-product-compare"
            className={inputClass}
            inputMode="decimal"
            placeholder="opcional"
            value={comparePrice}
            onChange={(e) => {
              const value = e.target.value;
              setComparePrice(value);
              const next = priceWithDiscount(value, discountPct);
              if (next) setPrice(next);
            }}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="admin-product-discount">Desconto (%)</label>
          <input
            id="admin-product-discount"
            className={inputClass}
            type="number"
            min={0}
            max={99}
            step={1}
            placeholder="0"
            value={discountPct}
            onChange={(e) => {
              const value = e.target.value;
              setDiscountPct(value);
              const next = priceWithDiscount(comparePrice, value);
              if (next) setPrice(next);
            }}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="admin-product-price">Preço com desconto (R$)</label>
          <input id="admin-product-price" className={inputClass} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required />
        </div>
        <div>
          <label className={labelClass} htmlFor="admin-product-status">Status</label>
          <AdminSelect
            id="admin-product-status"
            ariaLabel="Status"
            value={status}
            options={STATUS_OPTIONS}
            onChange={(value) => setStatus(value as ProductStatus)}
          />
        </div>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input className="size-4 accent-foreground" type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} />
          Destaque na loja
        </label>
        {!initial ? (
          <label
            className="flex items-center gap-2 self-end pb-2 text-sm"
            title={status !== "active" ? "Só produtos ativos vão para a newsletter." : undefined}
          >
            <input
              className="size-4 accent-foreground"
              type="checkbox"
              checked={status === "active" && sendToNewsletter}
              disabled={status !== "active"}
              onChange={(e) => setSendToNewsletter(e.target.checked)}
            />
            Enviar para newsletter
          </label>
        ) : null}
      </div>

      <section>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[0.68rem] uppercase tracking-[0.18em]">Variantes</h3>
          <button
            className={outlineButton}
            type="button"
            onClick={() =>
              setVariants((current) => [
                ...current,
                { size: "p", colorName: "Preto", colorHex: "#111111", sku: "", stockQuantity: 0 },
              ])
            }
          >
            <IconPlus className="size-4" stroke={1.75} aria-hidden="true" />
            Variante
          </button>
        </div>
        <div className="mt-3 flex flex-col gap-3">
          {variants.map((variant, index) => (
            <div key={variant.id ?? index} className="grid grid-cols-2 gap-2 rounded-sm border border-border p-3 sm:grid-cols-[90px_1fr_110px_1fr_100px_auto]">
              <AdminSelect
                ariaLabel="Tamanho"
                value={variant.size}
                options={SIZE_OPTIONS.map((size) => ({ value: size, label: size.toUpperCase() }))}
                onChange={(value) => updateVariant(index, { size: value as ProductSize })}
              />
              <input aria-label="Cor" className={inputClass} placeholder="Cor" value={variant.colorName} maxLength={40} onChange={(e) => updateVariant(index, { colorName: e.target.value })} />
              <input aria-label="Hex da cor" className={inputClass} placeholder="#111111" value={variant.colorHex} maxLength={7} onChange={(e) => updateVariant(index, { colorHex: e.target.value })} />
              <input aria-label="SKU" className={inputClass} placeholder="SKU (automático)" value={variant.sku} maxLength={64} onChange={(e) => updateVariant(index, { sku: e.target.value })} />
              <div className="flex items-center gap-2">
                <input aria-label="Estoque" className={inputClass} type="number" min={0} value={variant.stockQuantity} onChange={(e) => updateVariant(index, { stockQuantity: Number(e.target.value) })} />
                <button
                className={smallButton}
                type="button"
                aria-label="Remover variante"
                disabled={variants.length <= 1}
                onClick={() => setVariants((current) => current.filter((_, position) => position !== index))}
              >
                <IconTrash className="size-4" stroke={1.75} aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-[0.68rem] uppercase tracking-[0.18em]">Galeria de imagens</h3>
          <div className="flex items-center gap-2">
            <input ref={fileRef} id="admin-product-files" className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(e) => void handleFiles(e.target.files)} />
            <label className={`${outlineButton} ${uploading ? "pointer-events-none opacity-40" : ""}`} htmlFor="admin-product-files">
              <IconUpload className="size-4" stroke={1.75} aria-hidden="true" />
              {uploading ? "Enviando..." : "Enviar imagens"}
            </label>
          </div>
        </div>
        <p className="mt-2 text-xs text-foreground-muted">
          JPEG, PNG ou WebP até 5 MB. A primeira imagem é a capa. As imagens são convertidas para WebP.
        </p>
        <div className="mt-3 flex flex-col gap-3">
          {images.map((image, index) => (
            <div key={`${image.url}-${index}`} className="flex flex-wrap items-center gap-3 rounded-sm border border-border p-3">
              <ImageThumb url={image.url} alt={image.alt} />
              <input aria-label="Texto alternativo" className={`${inputClass} min-w-0 basis-full sm:min-w-40 sm:flex-1 sm:basis-auto`} placeholder="Texto alternativo" value={image.alt} maxLength={160} onChange={(e) => setImages((current) => current.map((item, position) => position === index ? { ...item, alt: e.target.value } : item))} />
              <AdminSelect
                ariaLabel="Cor da imagem"
                className="w-full sm:w-40"
                value={image.colorName ?? ""}
                options={[{ value: "", label: "Sem cor" }, ...colorNames.map((color) => ({ value: color, label: color }))]}
                onChange={(value) => setImages((current) => current.map((item, position) => position === index ? { ...item, colorName: value || null } : item))}
              />
              <div className="flex items-center gap-1">
                <button className={smallButton} type="button" aria-label="Mover imagem para cima" disabled={index === 0} onClick={() => moveImage(index, -1)}>
                  <IconChevronUp className="size-4" stroke={1.75} aria-hidden="true" />
                </button>
                <button className={smallButton} type="button" aria-label="Mover imagem para baixo" disabled={index === images.length - 1} onClick={() => moveImage(index, 1)}>
                  <IconChevronDown className="size-4" stroke={1.75} aria-hidden="true" />
                </button>
                <button className={smallButton} type="button" aria-label="Remover imagem" onClick={() => setImages((current) => current.filter((_, position) => position !== index))}>
                  <IconTrash className="size-4" stroke={1.75} aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
          {images.length === 0 ? (
            <p className="rounded-sm border border-dashed border-border py-6 text-center text-xs text-foreground-muted">
              Nenhuma imagem na galeria.
            </p>
          ) : null}
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        <button className={primaryButton} type="submit" disabled={busy || uploading}>
          {busy ? "Salvando..." : "Salvar produto"}
        </button>
        <button className={outlineButton} type="button" onClick={onCancel} disabled={busy}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function uniqueColors(variants: VariantForm[]): string[] {
  const colors: string[] = [];

  for (const variant of variants) {
    const name = variant.colorName.trim();
    if (!name) continue;
    if (colors.some((color) => color.toLowerCase() === name.toLowerCase())) continue;
    colors.push(name);
  }

  return colors;
}

function ProductsTab() {
  const [view, setView] = useState<
    { mode: "list" } | { mode: "create" } | { mode: "edit"; id: string }
  >({ mode: "list" });
  const [data, setData] = useState<ProductsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [lowStock, setLowStock] = useState(false);
  const [outOfStock, setOutOfStock] = useState(false);
  const [restockProduct, setRestockProduct] = useState<ProductListItem | null>(
    null,
  );
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<ProductDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      if (status) params.set("status", status);
      if (lowStock) params.set("lowStock", "true");
      if (outOfStock) params.set("outOfStock", "true");
      params.set("page", String(page));
      params.set("limit", "10");

      const response = await apiFetch<ProductsResponse>(
        `/admin/products?${params.toString()}`,
      );
      setData(response);
    } catch (caught) {
      const text = errorText(caught, "Não foi possível carregar os produtos.");
      setError(text);
      notifyError(text);
    } finally {
      setLoading(false);
    }
  }, [query, status, lowStock, outOfStock, page]);

  useEffect(() => {
    if (view.mode !== "list") return;
    queueMicrotask(() => void load());
  }, [view.mode, load]);

  useEffect(() => {
    if (view.mode !== "edit") return;
    let cancelled = false;

    apiFetch<ProductDetail>(`/admin/products/${view.id}`)
      .then((response) => {
        if (!cancelled) setDetail(response);
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          const text = errorText(caught, "Não foi possível carregar o produto.");
          setError(text);
          notifyError(text);
        }
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [view]);

  async function archive(product: ProductListItem) {
    const confirmed = await notifyConfirm(
      `Arquivar "${product.name}"? Ele sai da loja, mas continua no painel.`,
      { confirmLabel: "Arquivar", cancelLabel: "Manter" },
    );

    if (!confirmed) return;

    try {
      await apiFetch(`/admin/products/${product.id}`, { method: "DELETE" });
      await load();
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível arquivar o produto."));
    }
  }

  async function removeProduct(product: ProductListItem) {
    const confirmed = await notifyConfirm(
      `Apagar "${product.name}"? Esta ação é permanente e só funciona para produtos sem pedidos.`,
      { confirmLabel: "Apagar", cancelLabel: "Cancelar" },
    );

    if (!confirmed) return;

    try {
      await apiFetch(`/admin/products/${product.id}/permanent`, {
        method: "DELETE",
      });
      notifySuccess("Produto apagado.");

      if (data && data.items.length === 1 && page > 1) {
        setPage((current) => Math.max(1, current - 1));
      } else {
        await load();
      }
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível apagar o produto."));
    }
  }

  if (view.mode === "create") {
    return (
      <ProductForm
        initial={null}
        onCancel={() => setView({ mode: "list" })}
        onSaved={() => {
          setView({ mode: "list" });
          setPage(1);
        }}
      />
    );
  }

  if (view.mode === "edit") {
    if (detailLoading || !detail) {
      return (
        <div className="py-10 text-center text-sm text-foreground-muted">
          {error ?? "Carregando produto..."}
        </div>
      );
    }

    return (
      <>
        <ProductForm
          key={detail.id}
          initial={detail}
          onCancel={() => {
            setDetail(null);
            setView({ mode: "list" });
          }}
          onSaved={() => {
            setDetail(null);
            setView({ mode: "list" });
          }}
        />
      </>
    );
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  return (
    <section aria-labelledby="admin-products-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="admin-products-title" className="text-[0.72rem] uppercase tracking-[0.18em]">
            Lista &amp; Filtros
          </h2>
          <p className="mt-2 text-xs text-foreground-muted">
            Busque por nome ou SKU, filtre por status e estoque baixo.
          </p>
        </div>
        <button className={primaryButton} type="button" onClick={() => setView({ mode: "create" })}>
          <IconPlus className="size-4" stroke={1.75} aria-hidden="true" />
          Criar produto
        </button>
      </div>

      <form
        className="mt-5 grid gap-3 min-[520px]:grid-cols-[1fr_160px_auto_auto_auto] min-[520px]:items-center"
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          setQuery(q);
        }}
      >
        <input aria-label="Buscar produtos" className={inputClass} placeholder="Buscar por nome ou SKU" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} />
        <AdminSelect
          ariaLabel="Filtrar por status"
          value={status}
          options={[{ value: "", label: "Todos" }, ...STATUS_OPTIONS]}
          onChange={(value) => { setStatus(value); setPage(1); }}
        />
        <label className="flex items-center gap-2 text-xs">
          <input className="size-4 accent-foreground" type="checkbox" checked={lowStock} onChange={(e) => { setLowStock(e.target.checked); setPage(1); }} />
          Estoque baixo
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input className="size-4 accent-foreground" type="checkbox" checked={outOfStock} onChange={(e) => { setOutOfStock(e.target.checked); setPage(1); }} />
          Sem estoque
        </label>
        <button className={`${outlineButton} w-full min-[520px]:w-auto`} type="submit">Buscar</button>
      </form>

      {restockProduct ? (
        <div className="mt-5">
          <RestockPanel
            productId={restockProduct.id}
            productName={restockProduct.name}
            onClose={() => setRestockProduct(null)}
            onRestocked={() => {
              setRestockProduct(null);
              void load();
            }}
          />
        </div>
      ) : null}

      <div className="mt-5 divide-y divide-border border-y border-border">
        {loading ? (
          <p className="py-10 text-center text-sm text-foreground-muted">Carregando produtos...</p>
        ) : data && data.items.length > 0 ? (
          data.items.map((product) => (
            <div key={product.id} className="flex flex-wrap items-center gap-3 py-4 sm:gap-4">
              {product.imageUrl ? (
                <ImageThumb url={product.imageUrl} alt={product.name} />
              ) : (
                <div className="size-20 shrink-0 rounded-sm border border-dashed border-border" />
              )}
              <div className="min-w-0 flex-1 basis-[calc(100%-6rem)] sm:basis-auto">
                <p className="text-sm">{product.name}</p>
                <p className="mt-1 text-xs text-foreground-muted">
                  {formatPrice(product.priceCents)} · {product.variantCount} variante(s) · estoque {product.stockTotal}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-sm border border-border px-2 py-1 text-[0.58rem] uppercase tracking-[0.16em]">
                  {STATUS_OPTIONS.find((option) => option.value === product.status)?.label ?? product.status}
                </span>
                {product.stockStatus === "out_of_stock" ? (
                  <span className="rounded-sm border border-foreground bg-foreground px-2 py-1 text-[0.58rem] uppercase tracking-[0.16em] text-background">
                    Sem estoque
                  </span>
                ) : null}
              </div>
              <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
                <button
                  className={outlineButton}
                  type="button"
                  onClick={() => {
                    setError(null);
                    setDetail(null);
                    setDetailLoading(true);
                    setView({ mode: "edit", id: product.id });
                  }}
                >
                  Editar
                </button>
                {product.stockStatus === "out_of_stock" ? (
                  <button
                    className={outlineButton}
                    type="button"
                    onClick={() => setRestockProduct(product)}
                  >
                    Repor estoque
                  </button>
                ) : null}
                {product.status !== "archived" ? (
                  <button className={outlineButton} type="button" onClick={() => void archive(product)}>
                    Arquivar
                  </button>
                ) : null}
                <button
                  className={`${outlineButton} border-red-600/50 text-red-600 hover:border-red-600`}
                  type="button"
                  onClick={() => void removeProduct(product)}
                >
                  Apagar
                </button>
              </div>
            </div>
          ))
        ) : (
          <p className="py-10 text-center text-sm text-foreground-muted">
            Nenhum produto encontrado.
          </p>
        )}
      </div>

      {data && data.total > 0 ? (
        <div className="mt-4 flex items-center justify-between gap-3 text-xs text-foreground-muted">
          <span>{data.total} produto(s) · página {data.page} de {totalPages}</span>
          <div className="flex gap-2">
            <button className={outlineButton} type="button" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>
              Anterior
            </button>
            <button className={outlineButton} type="button" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)}>
              Próxima
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

type HeroDraft = {
  key: string;
  imageUrl: string;
  title: string;
  alt: string;
  isActive: boolean;
};

type BannerDraft = {
  key: string;
  desktopUrl: string;
  mobileUrl: string;
  alt: string;
  isActive: boolean;
};

type ShowcaseDraft = {
  key: string;
  productId: string;
  imageUrl: string;
  linkUrl: string;
  isActive: boolean;
};

type FavoriteDraft = {
  key: string;
  productId: string;
  isActive: boolean;
};

type AdminHomeProduct = {
  id: string;
  slug: string;
  name: string;
  imageUrl: string | null;
};

type AdminHomeResponse = {
  hero: {
    imageUrl: string;
    title: string;
    alt: string;
    isActive: boolean;
  }[];
  banners: {
    desktopUrl: string;
    mobileUrl: string | null;
    alt: string;
    isActive: boolean;
  }[];
  showcase: {
    productId: string;
    productName: string;
    productSlug: string;
    imageUrl: string;
    linkUrl: string;
    isActive: boolean;
  }[];
  favorites: {
    productId: string;
    productName: string;
    productSlug: string;
    isActive: boolean;
  }[];
};

function homeDraftsFrom(response: AdminHomeResponse) {
  return {
    hero: response.hero.map((item, index) => ({
      key: `hero-${index}`,
      imageUrl: item.imageUrl,
      title: item.title,
      alt: item.alt,
      isActive: item.isActive,
    })) as HeroDraft[],
    banners: response.banners.map((item, index) => ({
      key: `banner-${index}`,
      desktopUrl: item.desktopUrl,
      mobileUrl: item.mobileUrl ?? "",
      alt: item.alt,
      isActive: item.isActive,
    })) as BannerDraft[],
    showcase: response.showcase.map((item, index) => ({
      key: `showcase-${index}`,
      productId: item.productId,
      imageUrl: item.imageUrl,
      linkUrl: item.linkUrl,
      isActive: item.isActive,
    })) as ShowcaseDraft[],
    favorites: response.favorites.map((item, index) => ({
      key: `favorite-${index}`,
      productId: item.productId,
      isActive: item.isActive,
    })) as FavoriteDraft[],
  };
}

function HomeTab() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [products, setProducts] = useState<AdminHomeProduct[]>([]);
  const [hero, setHero] = useState<HeroDraft[]>([]);
  const [banners, setBanners] = useState<BannerDraft[]>([]);
  const [showcase, setShowcase] = useState<ShowcaseDraft[]>([]);
  const [favorites, setFavorites] = useState<FavoriteDraft[]>([]);

  useEffect(() => {
    let cancelled = false;

    Promise.all([
      apiFetch<AdminHomeResponse>("/admin/home"),
      apiFetch<{ items: AdminHomeProduct[] }>("/admin/products?limit=60&ordenar=nome"),
    ])
      .then(([home, productList]) => {
        if (cancelled) return;
        const drafts = homeDraftsFrom(home);
        setHero(drafts.hero);
        setBanners(drafts.banners);
        setShowcase(drafts.showcase);
        setFavorites(drafts.favorites);
        setProducts(productList.items);
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          notifyError(errorText(caught, "Não foi possível carregar a Home."));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const productOptions = [
    { value: "", label: "Selecione um produto" },
    ...products.map((product) => ({ value: product.id, label: product.name })),
  ];

  async function uploadTo(
    key: string,
    file: File | undefined,
    mode: "default" | "cutout",
    apply: (url: string) => void,
  ) {
    if (!file) return;
    setUploadingKey(key);

    try {
      const uploaded = await uploadImage(file, mode);
      apply(uploaded.url);
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível enviar a imagem."));
    } finally {
      setUploadingKey(null);
    }
  }

  function handleProductChange(
    index: number,
    productId: string,
    area: "showcase" | "favorites",
  ) {
    const product = products.find((item) => item.id === productId);

    if (area === "favorites") {
      setFavorites((current) =>
        current.map((item, position) =>
          position === index ? { ...item, productId } : item,
        ),
      );
      return;
    }

    setShowcase((current) =>
      current.map((item, position) => {
        if (position !== index) return item;
        const keepCustomLink =
          item.linkUrl.trim() !== "" && !item.linkUrl.startsWith("/produto/");

        return {
          ...item,
          productId,
          linkUrl:
            keepCustomLink || !product
              ? item.linkUrl
              : `/produto/${product.slug}`,
        };
      }),
    );
  }

  async function save() {
    if (hero.some((item) => !item.imageUrl)) {
      notifyError("Todo slide do hero precisa de uma imagem.");
      return;
    }
    if (banners.some((item) => !item.desktopUrl)) {
      notifyError("Todo banner precisa da imagem desktop.");
      return;
    }
    if (showcase.some((item) => !item.productId || !item.imageUrl)) {
      notifyError("Cada lançamento precisa de produto e imagem cutout.");
      return;
    }
    if (favorites.some((item) => !item.productId)) {
      notifyError("Cada queridinho precisa de um produto.");
      return;
    }

    setSaving(true);

    try {
      const saved = await saveAdminHome<AdminHomeResponse>({
        hero: hero.map(({ imageUrl, title, alt, isActive }) => ({
          imageUrl,
          title,
          alt,
          isActive,
        })),
        banners: banners.map(({ desktopUrl, mobileUrl, alt, isActive }) => ({
          desktopUrl,
          mobileUrl: mobileUrl.trim() || null,
          alt,
          isActive,
        })),
        showcase: showcase.map(({ productId, imageUrl, linkUrl, isActive }) => ({
          productId,
          imageUrl,
          linkUrl: linkUrl.trim() || null,
          isActive,
        })),
        favorites: favorites.map(({ productId, isActive }) => ({
          productId,
          isActive,
        })),
      });
      const drafts = homeDraftsFrom(saved);
      setHero(drafts.hero);
      setBanners(drafts.banners);
      setShowcase(drafts.showcase);
      setFavorites(drafts.favorites);
      notifySuccess("Home salva e publicada.");
    } catch (caught) {
      notifyError(errorText(caught, "Não foi possível salvar a Home."));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="py-10 text-center text-sm text-foreground-muted">
        Carregando Home...
      </div>
    );
  }

  const heroDefault = hero.filter((item) => item.isActive).length === 0;
  const bannerDefault = banners.filter((item) => item.isActive).length === 0;
  const showcaseDefault =
    showcase.filter((item) => item.isActive).length === 0;
  const favoritesDefault =
    favorites.filter((item) => item.isActive).length === 0;

  return (
    <section aria-labelledby="admin-home-title" className="flex flex-col gap-10">
      <div>
        <h2 id="admin-home-title" className="text-[0.72rem] uppercase tracking-[0.18em]">
          Home
        </h2>
        <p className="mt-2 text-xs text-foreground-muted">
          Seções fixas, Lançamentos e Queridinhos dos seguidores. Sem itens ativos, o site usa o padrão.
        </p>
      </div>

      <section aria-labelledby="admin-home-hero-title">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div>
            <h3 id="admin-home-hero-title" className="text-[0.68rem] uppercase tracking-[0.18em]">
              Hero / carrossel principal
            </h3>
            <p className="mt-1 text-xs text-foreground-muted">
              {heroDefault ? "Usando padrão do site." : `${hero.filter((item) => item.isActive).length} slide(s) ativo(s).`}
            </p>
          </div>
          <button
            className={outlineButton}
            type="button"
            disabled={hero.length >= 5}
            onClick={() =>
              setHero((current) => [
                ...current,
                { key: draftKey("hero"), imageUrl: "", title: "", alt: "", isActive: true },
              ])
            }
          >
            <IconPlus className="size-4" stroke={1.75} aria-hidden="true" />
            Slide
          </button>
        </div>
        <div className="mt-4 flex flex-col gap-3">
          {hero.map((item, index) => (
            <div key={item.key} className="flex flex-col gap-3 rounded-sm border border-border p-3 sm:flex-row sm:items-start">
              <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-sm border border-border bg-foreground/5 sm:w-48">
                {item.imageUrl ? (
                  <Image src={publicImageSrc(item.imageUrl)} alt={item.alt || "Slide"} fill sizes="192px" className="object-cover" />
                ) : (
                  <span className="grid h-full place-items-center text-[0.58rem] uppercase tracking-[0.16em] text-foreground-muted">
                    Sem imagem
                  </span>
                )}
              </div>
              <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                <input className={inputClass} placeholder="Título" aria-label="Título do slide" value={item.title} maxLength={160} onChange={(e) => setHero((current) => current.map((row, position) => position === index ? { ...row, title: e.target.value } : row))} />
                <input className={inputClass} placeholder="Texto alternativo" aria-label="Texto alternativo do slide" value={item.alt} maxLength={160} onChange={(e) => setHero((current) => current.map((row, position) => position === index ? { ...row, alt: e.target.value } : row))} />
                <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                  <label className={`${outlineButton} ${uploadingKey === item.key ? "pointer-events-none opacity-40" : ""}`}>
                    <IconUpload className="size-4" stroke={1.75} aria-hidden="true" />
                    {uploadingKey === item.key ? "Enviando..." : "Enviar imagem"}
                    <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; void uploadTo(item.key, file, "default", (url) => setHero((current) => current.map((row, position) => position === index ? { ...row, imageUrl: url } : row))); }} />
                  </label>
                  <label className="flex items-center gap-2 text-xs">
                    <input className="size-4 accent-foreground" type="checkbox" checked={item.isActive} onChange={(e) => setHero((current) => current.map((row, position) => position === index ? { ...row, isActive: e.target.checked } : row))} />
                    Ativo
                  </label>
                  <div className="ml-auto flex items-center gap-1">
                    <button className={smallButton} type="button" aria-label="Mover slide para cima" disabled={index === 0} onClick={() => setHero((current) => moveAt(current, index, -1))}><IconChevronUp className="size-4" stroke={1.75} aria-hidden="true" /></button>
                    <button className={smallButton} type="button" aria-label="Mover slide para baixo" disabled={index === hero.length - 1} onClick={() => setHero((current) => moveAt(current, index, 1))}><IconChevronDown className="size-4" stroke={1.75} aria-hidden="true" /></button>
                    <button className={smallButton} type="button" aria-label="Remover slide" onClick={() => setHero((current) => current.filter((_, position) => position !== index))}><IconTrash className="size-4" stroke={1.75} aria-hidden="true" /></button>
                  </div>
                </div>
              </div>
            </div>
          ))}
          {hero.length === 0 ? (
            <p className="rounded-sm border border-dashed border-border py-6 text-center text-xs text-foreground-muted">
              Nenhum slide configurado. O site mostra os 5 slides padrão.
            </p>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="admin-home-banners-title">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div>
            <h3 id="admin-home-banners-title" className="text-[0.68rem] uppercase tracking-[0.18em]">
              Banners horizontais
            </h3>
            <p className="mt-1 text-xs text-foreground-muted">
              {bannerDefault ? "Usando padrão do site." : `${banners.filter((item) => item.isActive).length} banner(s) ativo(s).`}
            </p>
          </div>
          <button
            className={outlineButton}
            type="button"
            disabled={banners.length >= 5}
            onClick={() =>
              setBanners((current) => [
                ...current,
                { key: draftKey("banner"), desktopUrl: "", mobileUrl: "", alt: "", isActive: true },
              ])
            }
          >
            <IconPlus className="size-4" stroke={1.75} aria-hidden="true" />
            Banner
          </button>
        </div>
        <div className="mt-4 flex flex-col gap-3">
          {banners.map((item, index) => (
            <div key={item.key} className="flex flex-col gap-3 rounded-sm border border-border p-3 sm:flex-row sm:items-start">
              <div className="flex shrink-0 gap-2">
                <div className="relative aspect-video w-32 overflow-hidden rounded-sm border border-border bg-foreground/5 sm:w-44">
                  {item.desktopUrl ? (
                    <Image src={publicImageSrc(item.desktopUrl)} alt={item.alt || "Banner desktop"} fill sizes="176px" className="object-cover" />
                  ) : (
                    <span className="grid h-full place-items-center text-[0.55rem] uppercase tracking-[0.12em] text-foreground-muted">Desktop</span>
                  )}
                </div>
                <div className="relative aspect-780/347 w-20 overflow-hidden rounded-sm border border-border bg-foreground/5 sm:w-24">
                  {item.mobileUrl ? (
                    <Image src={publicImageSrc(item.mobileUrl)} alt={item.alt || "Banner mobile"} fill sizes="96px" className="object-cover" />
                  ) : (
                    <span className="grid h-full place-items-center text-[0.55rem] uppercase tracking-[0.12em] text-foreground-muted">Mobile</span>
                  )}
                </div>
              </div>
              <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                <input className={`${inputClass} sm:col-span-2`} placeholder="Texto alternativo" aria-label="Texto alternativo do banner" value={item.alt} maxLength={160} onChange={(e) => setBanners((current) => current.map((row, position) => position === index ? { ...row, alt: e.target.value } : row))} />
                <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                  <label className={`${outlineButton} ${uploadingKey === `${item.key}-desktop` ? "pointer-events-none opacity-40" : ""}`}>
                    <IconUpload className="size-4" stroke={1.75} aria-hidden="true" />
                    {uploadingKey === `${item.key}-desktop` ? "Enviando..." : "Desktop"}
                    <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; void uploadTo(`${item.key}-desktop`, file, "default", (url) => setBanners((current) => current.map((row, position) => position === index ? { ...row, desktopUrl: url } : row))); }} />
                  </label>
                  <label className={`${outlineButton} ${uploadingKey === `${item.key}-mobile` ? "pointer-events-none opacity-40" : ""}`}>
                    <IconUpload className="size-4" stroke={1.75} aria-hidden="true" />
                    {uploadingKey === `${item.key}-mobile` ? "Enviando..." : "Mobile (opcional)"}
                    <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; void uploadTo(`${item.key}-mobile`, file, "default", (url) => setBanners((current) => current.map((row, position) => position === index ? { ...row, mobileUrl: url } : row))); }} />
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
                  <label className="flex items-center gap-2 text-xs">
                    <input className="size-4 accent-foreground" type="checkbox" checked={item.isActive} onChange={(e) => setBanners((current) => current.map((row, position) => position === index ? { ...row, isActive: e.target.checked } : row))} />
                    Ativo
                  </label>
                  <div className="ml-auto flex items-center gap-1">
                    <button className={smallButton} type="button" aria-label="Mover banner para cima" disabled={index === 0} onClick={() => setBanners((current) => moveAt(current, index, -1))}><IconChevronUp className="size-4" stroke={1.75} aria-hidden="true" /></button>
                    <button className={smallButton} type="button" aria-label="Mover banner para baixo" disabled={index === banners.length - 1} onClick={() => setBanners((current) => moveAt(current, index, 1))}><IconChevronDown className="size-4" stroke={1.75} aria-hidden="true" /></button>
                    <button className={smallButton} type="button" aria-label="Remover banner" onClick={() => setBanners((current) => current.filter((_, position) => position !== index))}><IconTrash className="size-4" stroke={1.75} aria-hidden="true" /></button>
                  </div>
                </div>
              </div>
            </div>
          ))}
          {banners.length === 0 ? (
            <p className="rounded-sm border border-dashed border-border py-6 text-center text-xs text-foreground-muted">
              Nenhum banner configurado. O site mostra os 3 banners padrão.
            </p>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="admin-home-showcase-title">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div>
            <h3 id="admin-home-showcase-title" className="text-[0.68rem] uppercase tracking-[0.18em]">
              Lançamentos (vitrine circular)
            </h3>
            <p className="mt-1 text-xs text-foreground-muted">
              {showcaseDefault ? "Usando padrão do site." : `${showcase.filter((item) => item.isActive).length} item(ns) ativo(s).`} Use PNG sem fundo (cutout).
            </p>
          </div>
          <button
            className={outlineButton}
            type="button"
            disabled={showcase.length >= 5}
            onClick={() =>
              setShowcase((current) => [
                ...current,
                { key: draftKey("showcase"), productId: "", imageUrl: "", linkUrl: "", isActive: true },
              ])
            }
          >
            <IconPlus className="size-4" stroke={1.75} aria-hidden="true" />
            Lançamento
          </button>
        </div>
        <div className="mt-4 flex flex-col gap-3">
          {showcase.map((item, index) => {
            const selectedProduct = products.find((product) => product.id === item.productId);

            return (
              <div key={item.key} className="flex flex-col gap-3 rounded-sm border border-border p-3 sm:flex-row sm:items-start">
                <div className="flex shrink-0 items-end gap-2">
                  <div className="relative size-28 overflow-hidden rounded-sm border border-border bg-[repeating-conic-gradient(#0000_0%_25%,var(--color-foreground)_0%_50%)] bg-[length:16px_16px] bg-foreground/5">
                    {item.imageUrl ? (
                      <Image src={publicImageSrc(item.imageUrl)} alt="Cutout do lançamento" fill sizes="112px" className="object-contain" />
                    ) : (
                      <span className="grid h-full place-items-center text-center text-[0.55rem] uppercase tracking-[0.12em] text-foreground-muted">
                        Cutout
                      </span>
                    )}
                  </div>
                  {selectedProduct?.imageUrl ? (
                    <div className="relative size-16 overflow-hidden rounded-sm border border-border bg-foreground/5">
                      <Image src={publicImageSrc(selectedProduct.imageUrl)} alt={selectedProduct.name} fill sizes="64px" className="object-contain" />
                    </div>
                  ) : null}
                </div>
                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <AdminSelect
                      ariaLabel="Produto do lançamento"
                      value={item.productId}
                      options={productOptions}
                      onChange={(value) => handleProductChange(index, value, "showcase")}
                    />
                  </div>
                  <input className={inputClass} placeholder="/produto/slug ou https://..." aria-label="Link do lançamento" value={item.linkUrl} maxLength={500} onChange={(e) => setShowcase((current) => current.map((row, position) => position === index ? { ...row, linkUrl: e.target.value } : row))} />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className={`${outlineButton} ${uploadingKey === item.key ? "pointer-events-none opacity-40" : ""}`}>
                      <IconUpload className="size-4" stroke={1.75} aria-hidden="true" />
                      {uploadingKey === item.key ? "Enviando..." : "Enviar cutout"}
                      <input className="sr-only" type="file" accept="image/png,image/webp" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; void uploadTo(item.key, file, "cutout", (url) => setShowcase((current) => current.map((row, position) => position === index ? { ...row, imageUrl: url } : row))); }} />
                    </label>
                    <label className="flex items-center gap-2 text-xs">
                      <input className="size-4 accent-foreground" type="checkbox" checked={item.isActive} onChange={(e) => setShowcase((current) => current.map((row, position) => position === index ? { ...row, isActive: e.target.checked } : row))} />
                      Ativo
                    </label>
                  </div>
                  <div className="flex items-center gap-1 sm:col-span-2">
                    <button className={smallButton} type="button" aria-label="Mover lançamento para cima" disabled={index === 0} onClick={() => setShowcase((current) => moveAt(current, index, -1))}><IconChevronUp className="size-4" stroke={1.75} aria-hidden="true" /></button>
                    <button className={smallButton} type="button" aria-label="Mover lançamento para baixo" disabled={index === showcase.length - 1} onClick={() => setShowcase((current) => moveAt(current, index, 1))}><IconChevronDown className="size-4" stroke={1.75} aria-hidden="true" /></button>
                    <button className={smallButton} type="button" aria-label="Remover lançamento" onClick={() => setShowcase((current) => current.filter((_, position) => position !== index))}><IconTrash className="size-4" stroke={1.75} aria-hidden="true" /></button>
                  </div>
                </div>
              </div>
            );
          })}
          {showcase.length === 0 ? (
            <p className="rounded-sm border border-dashed border-border py-6 text-center text-xs text-foreground-muted">
              Nenhum lançamento configurado. O site usa destaques e recentes com as imagens padrão.
            </p>
          ) : null}
        </div>
      </section>

      <section aria-labelledby="admin-home-favorites-title">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <div>
            <h3 id="admin-home-favorites-title" className="text-[0.68rem] uppercase tracking-[0.18em]">
              Queridinhos dos seguidores
            </h3>
            <p className="mt-1 text-xs text-foreground-muted">
              {favoritesDefault ? "Usando padrão do site." : `${favorites.filter((item) => item.isActive).length} item(ns) ativo(s).`} Até 3 produtos.
            </p>
          </div>
          <button
            className={outlineButton}
            type="button"
            disabled={favorites.length >= 3}
            onClick={() =>
              setFavorites((current) => [
                ...current,
                { key: draftKey("favorite"), productId: "", isActive: true },
              ])
            }
          >
            <IconPlus className="size-4" stroke={1.75} aria-hidden="true" />
            Produto
          </button>
        </div>
        <div className="mt-4 flex flex-col gap-3">
          {favorites.map((item, index) => {
            const selectedProduct = products.find((product) => product.id === item.productId);

            return (
              <div key={item.key} className="flex flex-col gap-3 rounded-sm border border-border p-3 sm:flex-row sm:items-center">
                {selectedProduct?.imageUrl ? (
                  <div className="relative size-16 shrink-0 overflow-hidden rounded-sm border border-border bg-foreground/5">
                    <Image src={publicImageSrc(selectedProduct.imageUrl)} alt={selectedProduct.name} fill sizes="64px" className="object-cover" />
                  </div>
                ) : null}
                <div className="min-w-0 flex-1">
                  <AdminSelect
                    ariaLabel="Produto queridinho"
                    value={item.productId}
                    options={productOptions}
                    onChange={(value) => handleProductChange(index, value, "favorites")}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2 text-xs">
                    <input className="size-4 accent-foreground" type="checkbox" checked={item.isActive} onChange={(e) => setFavorites((current) => current.map((row, position) => position === index ? { ...row, isActive: e.target.checked } : row))} />
                    Ativo
                  </label>
                  <div className="ml-auto flex items-center gap-1">
                    <button className={smallButton} type="button" aria-label="Mover queridinho para cima" disabled={index === 0} onClick={() => setFavorites((current) => moveAt(current, index, -1))}><IconChevronUp className="size-4" stroke={1.75} aria-hidden="true" /></button>
                    <button className={smallButton} type="button" aria-label="Mover queridinho para baixo" disabled={index === favorites.length - 1} onClick={() => setFavorites((current) => moveAt(current, index, 1))}><IconChevronDown className="size-4" stroke={1.75} aria-hidden="true" /></button>
                    <button className={smallButton} type="button" aria-label="Remover queridinho" onClick={() => setFavorites((current) => current.filter((_, position) => position !== index))}><IconTrash className="size-4" stroke={1.75} aria-hidden="true" /></button>
                  </div>
                </div>
              </div>
            );
          })}
          {favorites.length === 0 ? (
            <p className="rounded-sm border border-dashed border-border py-6 text-center text-xs text-foreground-muted">
              Nenhum queridinho configurado. O site usa os produtos em destaque.
            </p>
          ) : null}
        </div>
      </section>

      <div className="flex flex-wrap gap-2 border-t border-border pt-6">
        <button className={primaryButton} type="button" disabled={saving || uploadingKey !== null} onClick={() => void save()}>
          {saving ? "Salvando..." : "Salvar Home"}
        </button>
      </div>
    </section>
  );
}

const TABS: { value: AdminTab; label: string; Icon: typeof IconShirt }[] = [
  { value: "products", label: "Produtos", Icon: IconShirt },
  { value: "home", label: "Home", Icon: IconHome },
  { value: "orders", label: "Pedidos", Icon: IconPackage },
  { value: "returns", label: "Devoluções", Icon: IconTruckReturn },
  { value: "coupons", label: "Cupons", Icon: IconTicket },
  { value: "newsletter", label: "Newsletter", Icon: IconMail },
  { value: "account", label: "Conta", Icon: IconUser },
];

type OpenOrderRequest = { id: string; token: number };

function initialAdminView(): {
  tab: AdminTab;
  openOrder: OpenOrderRequest | null;
} {
  if (typeof window === "undefined") return { tab: "products", openOrder: null };

  const params = new URLSearchParams(window.location.search);
  const tabParam = params.get("tab");
  const orderParam = params.get("order");
  const validTab = TABS.some((item) => item.value === tabParam)
    ? (tabParam as AdminTab)
    : null;

  if (orderParam) {
    return {
      tab: "orders",
      openOrder: { id: orderParam, token: 1 },
    };
  }

  return { tab: validTab ?? "products", openOrder: null };
}

export default function AdminPanel() {
  const { user } = useAuth();
  const [initial] = useState(initialAdminView);
  const [tab, setTab] = useState<AdminTab>(initial.tab);
  const [openOrder, setOpenOrder] = useState<OpenOrderRequest | null>(
    initial.openOrder,
  );

  useEffect(() => {
    function onOpenOrder(event: Event) {
      const detail = (event as CustomEvent<{ orderId?: string }>).detail;

      if (!detail?.orderId) return;

      setTab("orders");
      setOpenOrder({ id: detail.orderId, token: Date.now() });
    }

    window.addEventListener("zenphi:admin-open-order", onOpenOrder);

    return () => window.removeEventListener("zenphi:admin-open-order", onOpenOrder);
  }, []);

  if (!user) return null;

  const activeIndex = TABS.findIndex((item) => item.value === tab);

  return (
    <div className="flex flex-col gap-6 text-left sm:gap-8">
      <div
        className="relative grid grid-cols-7 gap-1 rounded-md border border-border p-1"
        role="tablist"
        aria-label="Seções do painel administrativo"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1 bottom-1 left-1 z-0 w-[calc((100%_-_2rem)/7)] rounded-sm bg-foreground transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
          style={{ transform: `translateX(calc(${activeIndex * 100}% + ${activeIndex * 0.25}rem))` }}
        />
        {TABS.map(({ value, label, Icon }) => (
          <button
            key={value}
            id={`admin-tab-${value}`}
            className={`relative z-10 flex min-h-11 min-w-0 cursor-pointer items-center justify-center gap-1 rounded-sm px-1 text-[0.58rem] uppercase tracking-[0.08em] transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
              tab === value ? "text-background" : "text-foreground-muted hover:text-foreground"
            }`}
            type="button"
            role="tab"
            aria-label={label}
            aria-selected={tab === value}
            aria-controls={`admin-panel-${value}`}
            onClick={() => setTab(value)}
          >
            <Icon className="size-4 shrink-0" stroke={1.75} aria-hidden="true" />
            <span className="hidden whitespace-nowrap min-[1024px]:inline">{label}</span>
          </button>
        ))}
      </div>

      <div id={`admin-panel-${tab}`} role="tabpanel" aria-labelledby={`admin-tab-${tab}`}>
        {tab === "products" ? <ProductsTab /> : null}
        {tab === "home" ? <HomeTab /> : null}
        {tab === "orders" ? <OrdersTab openOrder={openOrder} /> : null}
        {tab === "returns" ? <ReturnsTab /> : null}
        {tab === "coupons" ? <CouponsTab /> : null}
        {tab === "newsletter" ? <NewsletterTab /> : null}
        {tab === "account" ? (
          <>
            <AdminWhatsappCard />
            <AccountDetails />
          </>
        ) : null}
      </div>
    </div>
  );
}
