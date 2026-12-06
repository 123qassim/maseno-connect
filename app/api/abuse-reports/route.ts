import { NextResponse } from "next/server";
import { createSupabaseAdmin, getRequestUser } from "@/src/lib/server/supabase-admin";

const reasons = ["scam", "harassment", "inappropriate", "unsafe", "other"] as const;

export async function POST(request: Request) {
  const admin = createSupabaseAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Reporting is not configured." }, { status: 503 });
  }

  const user = await getRequestUser(request, admin);
  if (!user) {
    return NextResponse.json({ error: "Sign in to submit a report." }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => null);
  if (!isReportRequest(body)) {
    return NextResponse.json({ error: "Complete the report details and try again." }, { status: 400 });
  }

  if (!reasons.includes(body.reason)) {
    return NextResponse.json({ error: "Choose a valid report reason." }, { status: 400 });
  }

  const details = body.details?.trim() || null;
  if (details && details.length > 1000) {
    return NextResponse.json({ error: "Details must be 1,000 characters or fewer." }, { status: 400 });
  }

  const { count, error: countError } = await admin
    .from("abuse_reports")
    .select("id", { count: "exact", head: true })
    .eq("reporter_id", user.id)
    .gte("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString());
  if (countError) return NextResponse.json({ error: "Could not submit the report." }, { status: 500 });
  if ((count ?? 0) >= 10) {
    return NextResponse.json({ error: "You’ve reached the report limit. Please try again later." }, { status: 429 });
  }

  if (body.target === "listing") {
    const { data: listing, error } = await admin
      .from("listings")
      .select("id, owner_id")
      .eq("id", body.targetId)
      .maybeSingle();

    if (error) return NextResponse.json({ error: "Could not verify the listing." }, { status: 500 });
    if (!listing) return NextResponse.json({ error: "Listing not found." }, { status: 404 });
    if (listing.owner_id === user.id) {
      return NextResponse.json({ error: "You cannot report your own listing." }, { status: 400 });
    }

    const result = await createReport(admin, {
      reporter_id: user.id,
      reported_listing_id: listing.id,
      reported_user_id: null,
      reason: body.reason,
      details,
    });
    if (result.error || !result.data) return NextResponse.json({ error: "Could not submit the report." }, { status: 500 });
    return NextResponse.json({ id: result.data.id }, { status: 201 });
  }

  if (body.target === "user") {
    if (body.targetId === user.id) {
      return NextResponse.json({ error: "You cannot report your own account." }, { status: 400 });
    }

    const { data: profile, error } = await admin
      .from("profiles")
      .select("id")
      .eq("id", body.targetId)
      .maybeSingle();

    if (error) return NextResponse.json({ error: "Could not verify the account." }, { status: 500 });
    if (!profile) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const result = await createReport(admin, {
      reporter_id: user.id,
      reported_listing_id: null,
      reported_user_id: profile.id,
      reason: body.reason,
      details,
    });
    if (result.error || !result.data) return NextResponse.json({ error: "Could not submit the report." }, { status: 500 });
    return NextResponse.json({ id: result.data.id }, { status: 201 });
  }

  return NextResponse.json({ error: "Choose a listing or account to report." }, { status: 400 });
}

function isReportRequest(value: unknown): value is {
  target: "listing" | "user";
  targetId: string;
  reason: (typeof reasons)[number];
  details?: string;
} {
  if (typeof value !== "object" || value === null) return false;
  const body = value as Record<string, unknown>;
  return (
    (body.target === "listing" || body.target === "user")
    && typeof body.targetId === "string"
    && body.targetId.length <= 64
    && typeof body.reason === "string"
    && reasons.some((reason) => reason === body.reason)
    && (body.details === undefined || typeof body.details === "string")
  );
}

async function createReport(
  admin: NonNullable<ReturnType<typeof createSupabaseAdmin>>,
  report: {
    reporter_id: string;
    reported_listing_id: string | null;
    reported_user_id: string | null;
    reason: (typeof reasons)[number];
    details: string | null;
  },
) {
  const { data, error } = await admin
    .from("abuse_reports")
    .insert(report)
    .select("id")
    .single();

  return { data, error };
}
