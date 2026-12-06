import { NextResponse } from "next/server";
import { createSupabaseAdmin, getRequestUser, isModerator } from "@/src/lib/server/supabase-admin";

const statuses = ["open", "in_review", "resolved", "dismissed"] as const;

export async function GET(request: Request) {
  const admin = createSupabaseAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Moderation is not configured." }, { status: 503 });
  }

  const user = await getRequestUser(request, admin);
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!isModerator(user.id)) return NextResponse.json({ error: "Moderator access required." }, { status: 403 });

  const { data, error } = await admin
    .from("abuse_reports")
    .select("id, reporter_id, reported_listing_id, reported_user_id, reason, details, status, moderator_note, reviewed_by, reviewed_at, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return NextResponse.json({ error: "Could not load reports." }, { status: 500 });
  return NextResponse.json({ reports: data });
}

export async function PATCH(request: Request) {
  const admin = createSupabaseAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Moderation is not configured." }, { status: 503 });
  }

  const user = await getRequestUser(request, admin);
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!isModerator(user.id)) return NextResponse.json({ error: "Moderator access required." }, { status: 403 });

  const body: unknown = await request.json().catch(() => null);
  if (!isReviewRequest(body)) {
    return NextResponse.json({ error: "Review details are invalid." }, { status: 400 });
  }
  if (!statuses.includes(body.status)) {
    return NextResponse.json({ error: "Choose a valid report status." }, { status: 400 });
  }

  const moderatorNote = body.moderatorNote?.trim() || null;
  if (moderatorNote && moderatorNote.length > 1000) {
    return NextResponse.json({ error: "Moderator notes must be 1,000 characters or fewer." }, { status: 400 });
  }

  const isOpen = body.status === "open";
  const { data, error } = await admin
    .from("abuse_reports")
    .update({
      status: body.status,
      moderator_note: moderatorNote,
      reviewed_by: isOpen ? null : user.id,
      reviewed_at: isOpen ? null : new Date().toISOString(),
    })
    .eq("id", body.reportId)
    .select("id, status, moderator_note, reviewed_by, reviewed_at")
    .maybeSingle();

  if (error) return NextResponse.json({ error: "Could not update the report." }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Report not found." }, { status: 404 });
  return NextResponse.json({ report: data });
}

function isReviewRequest(value: unknown): value is {
  reportId: string;
  status: (typeof statuses)[number];
  moderatorNote?: string;
} {
  if (typeof value !== "object" || value === null) return false;
  const body = value as Record<string, unknown>;
  return (
    typeof body.reportId === "string"
    && body.reportId.length <= 64
    && typeof body.status === "string"
    && statuses.some((status) => status === body.status)
    && (body.moderatorNote === undefined || typeof body.moderatorNote === "string")
  );
}
