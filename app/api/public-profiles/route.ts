import { NextResponse } from "next/server";
import { createSupabaseAdmin } from "@/src/lib/server/supabase-admin";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const admin = createSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Public profiles are unavailable." }, { status: 503 });

  const rawIds = new URL(request.url).searchParams.get("ids")?.split(",") ?? [];
  const ids = [...new Set(rawIds.map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0 || ids.length > 50 || ids.some((id) => !uuidPattern.test(id))) {
    return NextResponse.json({ error: "Provide between 1 and 50 valid profile IDs." }, { status: 400 });
  }

  const { data: profiles, error: profileError } = await admin
    .from("profiles")
    .select("id, full_name, avatar_path")
    .in("id", ids);
  if (profileError) {
    console.error("Could not load public profile metadata.");
    return NextResponse.json({ error: "Public profiles could not be loaded." }, { status: 500 });
  }

  const { data: requests, error: requestError } = await admin
    .from("identity_verification_requests")
    .select("user_id, document_type, status, created_at")
    .in("user_id", ids)
    .in("status", ["ai_matched", "approved"])
    .order("created_at", { ascending: false });
  if (requestError) {
    console.error("Could not load public verification badges.");
    return NextResponse.json({ error: "Public profiles could not be loaded." }, { status: 500 });
  }

  const latestVerification = new Map<string, { status: string; document_type: string }>();
  for (const verification of requests ?? []) {
    if (!latestVerification.has(verification.user_id)) {
      latestVerification.set(verification.user_id, {
        status: verification.status,
        document_type: verification.document_type,
      });
    }
  }

  const result = (profiles ?? []).map((profile) => {
    const verification = latestVerification.get(profile.id);
    const avatarPath = profile.avatar_path === `${profile.id}/profile` ? profile.avatar_path : null;
    return {
      id: profile.id,
      full_name: profile.full_name,
      avatar_url: avatarPath ? admin.storage.from("avatars").getPublicUrl(avatarPath).data.publicUrl : null,
      verification_badge: verification?.status === "ai_matched"
        ? "ai_matched"
        : verification?.status === "approved" ? "reviewed" : null,
      verification_type: verification?.document_type ?? null,
    };
  });

  return NextResponse.json({ profiles: result }, {
    headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" },
  });
}
