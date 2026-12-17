"use client";

import { useEffect } from "react";

import { bootstrapAuth, useAuth } from "../../lib/auth";
import { loadFavorites, resetFavorites } from "../../lib/favorites";

export default function AuthProvider() {
  const { status } = useAuth();

  useEffect(() => {
    void bootstrapAuth();
  }, []);

  // Keeps the shared favorites aligned with the current session.
  useEffect(() => {
    if (status === "anonymous") {
      resetFavorites();
    } else if (status === "authenticated") {
      void loadFavorites();
    }
  }, [status]);

  return null;
}
