import type { SellerRatingSummary } from "@/src/lib/useSellerRatings";

type SellerRatingBadgeProps = {
  summary?: SellerRatingSummary;
  loading?: boolean;
  error?: boolean;
};

export default function SellerRatingBadge({
  summary,
  loading = false,
  error = false,
}: SellerRatingBadgeProps) {
  const label = loading
    ? "Loading rating"
    : error
      ? "Rating unavailable"
      : summary
        ? `★ ${summary.averageRating.toFixed(1)} · ${summary.ratingCount} rating${summary.ratingCount === 1 ? "" : "s"}`
        : "☆ No ratings yet";

  return (
    <span
      aria-label={label}
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${
        summary && !loading && !error
          ? "bg-amber-50 text-amber-800"
          : "bg-slate-100 text-slate-600"
      }`}
    >
      {label}
    </span>
  );
}
