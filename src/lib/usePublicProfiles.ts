"use client";

import { useEffect, useState } from "react";

export type PublicProfile = {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  verification_badge: "ai_matched" | "reviewed" | null;
  verification_type: "maseno_student_id" | "national_id" | null;
};

type PublicProfileState = {
  idsKey: string;
  profiles: Record<string, PublicProfile>;
};

export function usePublicProfiles(profileIds: Array<string | null | undefined>) {
  const idsKey = [...new Set(profileIds.filter((id): id is string => Boolean(id)))].sort().join(",");
  const [state, setState] = useState<PublicProfileState>({ idsKey: "", profiles: {} });

  useEffect(() => {
    if (!idsKey) return;

    let active = true;
    async function loadProfiles() {
      const ids = idsKey.split(",");
      const batches: string[][] = [];
      for (let index = 0; index < ids.length; index += 50) {
        batches.push(ids.slice(index, index + 50));
      }

      try {
        const responses = await Promise.all(batches.map(async (batch) => {
          const response = await fetch(`/api/public-profiles?ids=${encodeURIComponent(batch.join(","))}`);
          const result: unknown = await response.json().catch(() => null);
          if (!response.ok || !isProfileList(result)) {
            throw new Error(readError(result, "Could not load public profiles."));
          }
          return result.profiles;
        }));

        if (!active) return;
        setState({
          idsKey,
          profiles: Object.fromEntries(responses.flat().map((profile) => [profile.id, profile])),
        });
      } catch (error) {
        if (!active) return;
        console.error("Could not load public profiles:", error);
        setState({ idsKey, profiles: {} });
      }
    }

    void loadProfiles();
    window.addEventListener("profile-updated", loadProfiles);
    return () => {
      active = false;
      window.removeEventListener("profile-updated", loadProfiles);
    };
  }, [idsKey]);

  return state.idsKey === idsKey ? state.profiles : {};
}

function isProfileList(value: unknown): value is { profiles: PublicProfile[] } {
  return typeof value === "object" && value !== null && "profiles" in value && Array.isArray(value.profiles);
}

function readError(value: unknown, fallback: string) {
  if (typeof value !== "object" || value === null || !("error" in value)) return fallback;
  return typeof value.error === "string" ? value.error : fallback;
}
