"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/src/lib/useAuth";
import { supabase } from "@/src/lib/supabase";

type Report = {
  id: string;
  reporter_id: string;
  reported_listing_id: string | null;
  reported_user_id: string | null;
  reason: string;
  details: string | null;
  status: "open" | "in_review" | "resolved" | "dismissed";
  moderator_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
};

const statusLabels: Record<Report["status"], string> = {
  open: "Open",
  in_review: "In review",
  resolved: "Resolved",
  dismissed: "Dismissed",
};

export default function ModerationReportsPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [reports, setReports] = useState<Report[]>([]);
  const [filter, setFilter] = useState("open");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) router.replace("/signin");
  }, [authLoading, router, user]);

  useEffect(() => {
    if (!user) return;
    let active = true;

    async function loadReports() {
      setLoading(true);
      setError(null);
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        if (active) {
          setError("Sign in again to view moderation reports.");
          setLoading(false);
        }
        return;
      }

      const response = await fetch("/api/moderation/reports", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const result: unknown = await response.json().catch(() => null);
      if (!active) return;
      if (!response.ok) {
        setError(readError(result, "Could not load reports."));
      } else {
        const nextReports = isReportList(result) ? result.reports : [];
        setReports(nextReports);
        setNotes(Object.fromEntries(nextReports.map((report) => [report.id, report.moderator_note ?? ""])));
      }
      setLoading(false);
    }

    void loadReports();
    return () => {
      active = false;
    };
  }, [user]);

  const visibleReports = useMemo(
    () => reports.filter((report) => filter === "all" || report.status === filter),
    [filter, reports],
  );

  async function saveReview(reportId: string, status: Report["status"]) {
    setBusyId(reportId);
    setError(null);
    setNotice(null);
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setError("Sign in again to update this report.");
      setBusyId(null);
      return;
    }

    const response = await fetch("/api/moderation/reports", {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ reportId, status, moderatorNote: notes[reportId] ?? "" }),
    });
    const result: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      setError(readError(result, "Could not update the report."));
    } else {
      setReports((current) => current.map((report) => report.id === reportId
        ? { ...report, status, moderator_note: notes[reportId]?.trim() || null, reviewed_by: user?.id ?? null }
        : report));
      setNotice("Report review saved.");
    }
    setBusyId(null);
  }

  return (
    <main className="min-h-screen bg-[#f8faf9] px-5 pb-28 pt-8 text-slate-900">
      <section className="mx-auto max-w-4xl">
        <Link href="/dashboard" className="text-sm font-semibold text-emerald-700">← Dashboard</Link>
        <header className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">Trust &amp; safety</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight">Report queue</h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/admin/verifications" className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-emerald-700">ID reviews</Link>
            <label className="text-sm font-semibold text-slate-600">
              Show
              <select value={filter} onChange={(event) => setFilter(event.target.value)} className="ml-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
                <option value="open">Open</option>
                <option value="in_review">In review</option>
                <option value="resolved">Resolved</option>
                <option value="dismissed">Dismissed</option>
                <option value="all">All</option>
              </select>
            </label>
          </div>
        </header>

        {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {notice && <p role="status" className="mt-5 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

        {loading ? <p className="mt-8 text-sm text-slate-500">Loading reports...</p>
          : visibleReports.length === 0 ? <p className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">No reports in this queue.</p>
            : <div className="mt-6 space-y-4">
              {visibleReports.map((report) => (
                <article key={report.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">{report.reason.replaceAll("_", " ")}</p>
                      <p className="mt-1 text-xs text-slate-500">Submitted {formatTimestamp(report.created_at)} · Reporter {report.reporter_id.slice(0, 8)}</p>
                      <p className="mt-3 text-sm font-semibold">
                        Target: {report.reported_listing_id ? "Listing" : "Account"}
                        {report.reported_listing_id && <Link href={`/listing/${report.reported_listing_id}`} className="ml-2 text-emerald-700 underline">Open listing</Link>}
                        {report.reported_user_id && <span className="ml-2 font-mono text-xs text-slate-500">{report.reported_user_id}</span>}
                      </p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold">{statusLabels[report.status]}</span>
                  </div>
                  {report.details && <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate-700">{report.details}</p>}
                  <label className="mt-4 block text-sm font-semibold">
                    Moderator note
                    <textarea value={notes[report.id] ?? ""} onChange={(event) => setNotes((current) => ({ ...current, [report.id]: event.target.value }))} maxLength={1000} rows={2} className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal outline-none focus:border-emerald-500" />
                  </label>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {(["in_review", "resolved", "dismissed", "open"] as const).map((status) => (
                      <button key={status} disabled={busyId === report.id || status === report.status} onClick={() => void saveReview(report.id, status)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40">
                        {busyId === report.id ? "Saving..." : `Set ${statusLabels[status]}`}
                      </button>
                    ))}
                  </div>
                </article>
              ))}
            </div>}
      </section>
    </main>
  );
}

function isReportList(value: unknown): value is { reports: Report[] } {
  return typeof value === "object" && value !== null && "reports" in value && Array.isArray(value.reports);
}

function readError(value: unknown, fallback: string) {
  if (typeof value !== "object" || value === null || !("error" in value)) return fallback;
  return typeof value.error === "string" ? value.error : fallback;
}

function formatTimestamp(value: string) {
  return `${value.slice(0, 16).replace("T", " ")} UTC`;
}
