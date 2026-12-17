"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";

import type { ProductSize } from "../../lib/api";
import { ApiError, useAuth } from "../../lib/auth";
import { SIZE_ORDER } from "../../lib/catalog";
import {
  loadFavorites,
  resetFavorites,
  setFavorite,
  useFavoriteIds,
} from "../../lib/favorites";

export type ProductVariantOption = {
  id: string;
  size: ProductSize;
  colorName: string;
  colorHex: string | null;
  stockQuantity: number;
};

type ProductColorValue = {
  colorName: string | null;
  setColorName: (name: string | null) => void;
  size: ProductSize | null;
  sizes: ProductSize[];
  colors: ProductVariantOption[];
  selected: ProductVariantOption | null;
  pickSize: (size: ProductSize) => void;
  favorited: boolean;
  favoriteBusy: boolean;
  favoriteMessage: string | null;
  toggleFavorite: () => Promise<void>;
};

const ProductColorContext = createContext<ProductColorValue | null>(null);

type ProductColorProviderProps = {
  initialColorName: string | null;
  variants: ProductVariantOption[];
  children: ReactNode;
};

function firstAvailable(variants: ProductVariantOption[]) {
  return (
    variants.find((variant) => variant.stockQuantity > 0) ??
    variants[0] ??
    null
  );
}

export function ProductColorProvider({
  initialColorName,
  variants,
  children,
}: ProductColorProviderProps) {
  const { status } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const favoriteIds = useFavoriteIds();

  const [pickedColorName, setPickedColorName] = useState<string | null>(null);
  const [pickedSize, setPickedSize] = useState<ProductSize | null>(null);
  const [locked, setLocked] = useState(false);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [favoriteMessage, setFavoriteMessage] = useState<string | null>(null);

  useEffect(() => {
    if (status === "authenticated") {
      void loadFavorites();
    } else if (status === "anonymous") {
      resetFavorites();
    }
  }, [status]);

  const initial = firstAvailable(variants);
  // When the product opens with a favorited variant, it is selected until the
  // user chooses another one or adds/removes the favorite.
  const favoriteVariant =
    status === "authenticated" && !locked
      ? variants.find(
          (variant) =>
            variant.stockQuantity > 0 && favoriteIds.has(variant.id),
        )
      : undefined;

  const size = pickedSize ?? favoriteVariant?.size ?? initial?.size ?? null;
  const colorName =
    pickedColorName ??
    favoriteVariant?.colorName ??
    initial?.colorName ??
    initialColorName;

  const sizes = SIZE_ORDER.filter((item) =>
    variants.some((variant) => variant.size === item),
  );
  const colors = variants.filter((variant) => variant.size === size);
  const selected =
    variants.find(
      (variant) =>
        variant.size === size &&
        variant.colorName === colorName &&
        variant.stockQuantity > 0,
    ) ?? null;
  const favorited =
    status === "authenticated" && selected
      ? favoriteIds.has(selected.id)
      : false;

  function setColorName(next: string | null) {
    setLocked(true);
    setPickedColorName(next);
    setFavoriteMessage(null);
  }

  function pickSize(next: ProductSize) {
    setLocked(true);
    setPickedSize(next);
    setFavoriteMessage(null);

    const forSize = variants.filter((variant) => variant.size === next);
    const current = forSize.find(
      (variant) =>
        variant.colorName === colorName && variant.stockQuantity > 0,
    );
    const fallback = firstAvailable(forSize);

    setPickedColorName(current?.colorName ?? fallback?.colorName ?? null);
  }

  async function toggleFavorite() {
    if (!selected || favoriteBusy) return;

    if (status !== "authenticated") {
      router.push(`/entrar?next=${encodeURIComponent(pathname)}`);
      return;
    }

    // Keeps the current variant selected after adding or removing the favorite.
    setLocked(true);
    setPickedSize(selected.size);
    setPickedColorName(selected.colorName);
    setFavoriteBusy(true);
    setFavoriteMessage(null);

    try {
      await setFavorite(selected.id, !favorited);
      setFavoriteMessage(
        favorited ? "Removido dos favoritos." : "Adicionado aos favoritos.",
      );
    } catch (caught) {
      setFavoriteMessage(
        caught instanceof ApiError
          ? caught.message
          : "Não foi possível atualizar os favoritos.",
      );
    } finally {
      setFavoriteBusy(false);
    }
  }

  const value = useMemo(
    () => ({
      colorName,
      setColorName,
      size,
      sizes,
      colors,
      selected,
      pickSize,
      favorited,
      favoriteBusy,
      favoriteMessage,
      toggleFavorite,
    }),
    // The functions use only the current state and derived values above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      colorName,
      size,
      sizes,
      colors,
      selected,
      favorited,
      favoriteBusy,
      favoriteMessage,
    ],
  );

  return (
    <ProductColorContext.Provider value={value}>
      {children}
    </ProductColorContext.Provider>
  );
}

export function useProductColor(): ProductColorValue | null {
  return useContext(ProductColorContext);
}
