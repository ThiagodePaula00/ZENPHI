"use client";

import { useEffect, useRef } from "react";

import { apiFetch } from "../../lib/auth";

/** Records one product view per mount. Failures are silent. */
export default function RecentlyViewedTracker({ slug }: { slug: string }) {
  const sent = useRef<string | null>(null);

  useEffect(() => {
    if (sent.current === slug) return;
    sent.current = slug;

    void apiFetch(`/products/${encodeURIComponent(slug)}/view`, {
      method: "POST",
      body: {},
    }).catch(() => {
      // Tracking must never break the product page.
    });
  }, [slug]);

  return null;
}
