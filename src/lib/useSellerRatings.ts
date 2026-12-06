"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/src/lib/supabase";

export type SellerRatingSummary = {
  averageRating: number;
  ratingCount: number;
};

type RatingSummaryRow = {
  seller_id: string;
  average_rating: number | string;
  rating_count: number | string;
};

type RatingLoadState = {
  sellerIdsKey: string;
  ratings: Record<string, SellerRatingSummary>;
  error: boolean;
};

export function useSellerRatings(sellerIds: Array<string | null | undefined>) {
  const sellerIdsKey = [...new Set(sellerIds.filter((id): id is string => Boolean(id)))].sort().join(",");
  const [loadState, setLoadState] = useState<RatingLoadState>({
    sellerIdsKey: "",
    ratings: {},
    error: false,
  });
  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    if (!sellerIdsKey) return;

    let active = true;
    async function loadRatings() {
      const { data, error } = await supabase.rpc("get_seller_rating_summaries", {
        p_seller_ids: sellerIdsKey.split(","),
      });

      if (!active) return;
      if (error) {
        console.error("Could not load seller ratings:", error);
        setLoadState({ sellerIdsKey, ratings: {}, error: true });
        return;
      }

      const summaries = (data ?? []) as RatingSummaryRow[];
      setLoadState({
        sellerIdsKey,
        ratings: Object.fromEntries(summaries.map((summary) => [
          summary.seller_id,
          {
            averageRating: Number(summary.average_rating),
            ratingCount: Number(summary.rating_count),
          },
        ])),
        error: false,
      });
    }

    void loadRatings();
    return () => {
      active = false;
    };
  }, [sellerIdsKey, refreshVersion]);

  return {
    ratings: loadState.sellerIdsKey === sellerIdsKey ? loadState.ratings : {},
    loading: Boolean(sellerIdsKey) && loadState.sellerIdsKey !== sellerIdsKey,
    error: loadState.sellerIdsKey === sellerIdsKey && loadState.error,
    refresh: () => setRefreshVersion((version) => version + 1),
  };
}
