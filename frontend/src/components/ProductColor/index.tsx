"use client";

import { createContext, useContext, useMemo, useState } from "react";
import type { ReactNode } from "react";

type ProductColorValue = {
  colorName: string | null;
  setColorName: (name: string | null) => void;
};

const ProductColorContext = createContext<ProductColorValue | null>(null);

type ProductColorProviderProps = {
  initialColorName: string | null;
  children: ReactNode;
};

export function ProductColorProvider({
  initialColorName,
  children,
}: ProductColorProviderProps) {
  const [colorName, setColorName] = useState<string | null>(initialColorName);
  const value = useMemo(() => ({ colorName, setColorName }), [colorName]);

  return (
    <ProductColorContext.Provider value={value}>
      {children}
    </ProductColorContext.Provider>
  );
}

export function useProductColor(): ProductColorValue | null {
  return useContext(ProductColorContext);
}
