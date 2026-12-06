import Image from "next/image";
import type { PublicProfile } from "@/src/lib/usePublicProfiles";

export default function PublicProfileIdentity({
  profile,
  compact = false,
}: {
  profile?: PublicProfile;
  compact?: boolean;
}) {
  if (!profile) return null;

  const name = profile.full_name?.trim() || "Maseno Connect member";
  const initials = name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const badgeLabel = profile.verification_badge === "ai_matched"
    ? "Student ID text match"
    : profile.verification_badge === "reviewed"
      ? "ID reviewed"
      : null;

  return (
    <div className="flex min-w-0 items-center gap-2">
      {profile.avatar_url ? (
        <Image
          src={profile.avatar_url}
          alt=""
          width={compact ? 28 : 36}
          height={compact ? 28 : 36}
          unoptimized
          className={`${compact ? "size-7" : "size-9"} shrink-0 rounded-full object-cover`}
        />
      ) : (
        <span className={`${compact ? "size-7 text-[10px]" : "size-9 text-xs"} grid shrink-0 place-items-center rounded-full bg-emerald-100 font-bold text-emerald-700`}>
          {initials}
        </span>
      )}
      <span className="min-w-0">
        <span className="block truncate text-xs font-semibold text-slate-700">{name}</span>
        {badgeLabel && (
          <span className="mt-0.5 inline-flex rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
            {badgeLabel}
          </span>
        )}
      </span>
    </div>
  );
}
