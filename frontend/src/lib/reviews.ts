import { apiFetch } from "./auth";

export type Review = {
  isMine: boolean;
  id: string;
  name: string;
  avatarUrl: string | null;
  rating: number;
  comment: string;
  images: string[];
  createdAt: string;
};

export type ReviewPage = {
  total: number;
  average: number;
  page: number;
  items: Review[];
};

export type EligiblePurchase = {
  id: string;
  code: string;
  size: string;
  colorName: string;
};

export function getReviews(slug: string, page = 1) {
  return apiFetch<ReviewPage>(`/product-reviews/${encodeURIComponent(slug)}?page=${page}`);
}

export function getEligiblePurchases(slug: string) {
  return apiFetch<EligiblePurchase[]>(`/product-reviews/${encodeURIComponent(slug)}/eligible`);
}

export function submitReview(slug: string, body: FormData) {
  return apiFetch<{ id: string }>(`/product-reviews/${encodeURIComponent(slug)}`, {
    method: "POST",
    body,
  });
}

export function updateReview(slug: string, id: string, body: FormData) {
  return apiFetch<Pick<Review, "id" | "rating" | "comment" | "images">>(
    `/product-reviews/${encodeURIComponent(slug)}/${encodeURIComponent(id)}`,
    { method: "PATCH", body },
  );
}

export function deleteReview(slug: string, id: string) {
  return apiFetch<{ id: string; rating: number }>(
    `/product-reviews/${encodeURIComponent(slug)}/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

export function deleteReviewAsAdmin(id: string) {
  return apiFetch<{ id: string; rating: number }>(
    `/admin/product-reviews/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

export function getProfilePhoto() {
  return apiFetch<{ avatarUrl: string | null }>("/profile-photo");
}

export function saveProfilePhoto(file: File) {
  const body = new FormData();
  body.append("file", file);
  return apiFetch<{ avatarUrl: string }>("/profile-photo", { method: "POST", body });
}

export function deleteProfilePhoto() {
  return apiFetch<{ avatarUrl: null }>("/profile-photo", { method: "DELETE" });
}
