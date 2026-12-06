import { NextResponse } from "next/server";
import { createSupabaseAdmin, getRequestUser, isModerator } from "@/src/lib/server/supabase-admin";

const reviewStatuses = ["approved", "rejected"] as const;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const admin = createSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Moderation is not configured." }, { status: 503 });

  const user = await getRequestUser(request, admin);
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!isModerator(user.id)) return NextResponse.json({ error: "Moderator access required." }, { status: 403 });

  const { data, error } = await admin
    .from("identity_verification_requests")
    .select("id, user_id, document_type, status, moderator_note, created_at, document_path, profiles!identity_verification_requests_user_id_fkey(full_name, admission_number)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    console.error("Could not load the identity review queue.");
    return NextResponse.json({ error: "The identity review queue could not be loaded." }, { status: 500 });
  }

  const requests = [];
  for (const item of data ?? []) {
    const { data: signedUrl, error: signedUrlError } = await admin.storage
      .from("identity-documents")
      .createSignedUrl(item.document_path, 60);
    if (signedUrlError || !signedUrl?.signedUrl) {
      console.error("Could not create a temporary ID document link.");
      return NextResponse.json({ error: "An ID document could not be opened securely." }, { status: 500 });
    }

    const profile = Array.isArray(item.profiles) ? item.profiles[0] : item.profiles;
    requests.push({
      id: item.id,
      user_id: item.user_id,
      document_type: item.document_type,
      status: item.status,
      moderator_note: item.moderator_note,
      created_at: item.created_at,
      document_url: signedUrl.signedUrl,
      full_name: profile?.full_name ?? null,
      admission_number: profile?.admission_number ?? null,
    });
  }

  return NextResponse.json({ requests });
}

export async function PATCH(request: Request) {
  const admin = createSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Moderation is not configured." }, { status: 503 });

  const user = await getRequestUser(request, admin);
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!isModerator(user.id)) return NextResponse.json({ error: "Moderator access required." }, { status: 403 });

  const body: unknown = await request.json().catch(() => null);
  if (!isReviewRequest(body) || !reviewStatuses.includes(body.status)) {
    return NextResponse.json({ error: "Choose an ID request and a valid review decision." }, { status: 400 });
  }

  const moderatorNote = body.moderatorNote?.trim() || null;
  if (moderatorNote && moderatorNote.length > 1000) {
    return NextResponse.json({ error: "Moderator notes must be 1,000 characters or fewer." }, { status: 400 });
  }

  const { data, error } = await admin
    .from("identity_verification_requests")
    .update({
      status: body.status,
      moderator_note: moderatorNote,
      reviewed_by: user.id,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", body.requestId)
    .in("status", ["pending", "ai_matched"])
    .select("id, user_id, document_type, status, moderator_note, reviewed_at")
    .maybeSingle();

  if (error) {
    console.error("Could not save the ID verification review.");
    return NextResponse.json({ error: "The ID review could not be saved." }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "ID verification request not found." }, { status: 404 });
  return NextResponse.json({ request: data });
}

function isReviewRequest(value: unknown): value is {
  requestId: string;
  status: (typeof reviewStatuses)[number];
  moderatorNote?: string;
} {
  if (typeof value !== "object" || value === null) return false;
  const body = value as Record<string, unknown>;
  return typeof body.requestId === "string"
    && uuidPattern.test(body.requestId)
    && typeof body.status === "string"
    && reviewStatuses.some((status) => status === body.status)
    && (body.moderatorNote === undefined || typeof body.moderatorNote === "string");
}
