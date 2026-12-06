"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/src/lib/useAuth";
import { supabase } from "@/src/lib/supabase";

const categories = [
  { value: "water/electricity", label: "Water / electricity" },
  { value: "security", label: "Security" },
  { value: "maintenance/repairs", label: "Maintenance / repairs" },
  { value: "academic/admin", label: "Academic / admin" },
  { value: "other", label: "Other" },
] as const;

const statuses = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In progress" },
  { value: "resolved", label: "Resolved" },
] as const;

type ReportStatus = (typeof statuses)[number]["value"];
type PulseReport = {
  id: string;
  reporter_id: string | null;
  category: string | null;
  description: string | null;
  location: string | null;
  status: string | null;
  created_at: string | null;
};
type PulseUpvote = {
  report_id: string;
  user_id: string;
};

function categoryLabel(value: string | null) {
  if (!value) return "Other";
  return categories.find((category) => category.value === value)?.label
    ?? value.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function statusLabel(value: string | null) {
  if (!value) return "Open";
  return statuses.find((status) => status.value === value)?.label
    ?? value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function statusStyle(value: string | null) {
  if (value === "resolved") return "bg-slate-100 text-slate-600";
  if (value === "in_progress") return "bg-amber-50 text-amber-800";
  return "bg-emerald-50 text-emerald-800";
}

function timeAgo(value: string | null) {
  if (!value) return "Time unavailable";
  const createdAt = new Date(value).getTime();
  if (!Number.isFinite(createdAt)) return "Time unavailable";

  const minutes = Math.max(0, Math.floor((Date.now() - createdAt) / 60_000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

export default function PulsePage() {
  const { user } = useAuth();
  const [reports, setReports] = useState<PulseReport[]>([]);
  const [upvotes, setUpvotes] = useState<PulseUpvote[]>([]);
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [upvoteError, setUpvoteError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [savingReportId, setSavingReportId] = useState<string | null>(null);
  const [savingUpvoteId, setSavingUpvoteId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadPulse() {
      try {
        const [reportResult, upvoteResult] = await Promise.all([
          supabase
            .from("pulse_reports")
            .select("id, reporter_id, category, description, location, status, created_at")
            .order("created_at", { ascending: false }),
          supabase.from("pulse_upvotes").select("report_id, user_id"),
        ]);

        if (!active) return;
        if (reportResult.error) setError(`Could not load reports: ${reportResult.error.message}`);
        else setReports((reportResult.data ?? []) as PulseReport[]);

        if (upvoteResult.error) setUpvoteError(`Could not load me-too counts: ${upvoteResult.error.message}`);
        else setUpvotes((upvoteResult.data ?? []) as PulseUpvote[]);
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? `Could not load Pulse: ${loadError.message}` : "Could not load Pulse.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadPulse();
    return () => {
      active = false;
    };
  }, []);

  const filteredReports = useMemo(() => reports.filter((report) => {
    const matchesCategory = categoryFilter === "all" || report.category === categoryFilter;
    const matchesStatus = statusFilter === "all" || report.status === statusFilter;
    return matchesCategory && matchesStatus;
  }), [categoryFilter, reports, statusFilter]);

  const upvoteCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const upvote of upvotes) {
      counts.set(upvote.report_id, (counts.get(upvote.report_id) ?? 0) + 1);
    }
    return counts;
  }, [upvotes]);

  const votedReportIds = useMemo(() => new Set(
    user ? upvotes.filter((upvote) => upvote.user_id === user.id).map((upvote) => upvote.report_id) : [],
  ), [upvotes, user]);

  async function updateStatus(reportId: string, nextStatus: ReportStatus) {
    if (!user) return;
    setActionError(null);
    setSavingReportId(reportId);
    try {
      const { data, error: updateError } = await supabase
        .from("pulse_reports")
        .update({ status: nextStatus })
        .eq("id", reportId)
        .eq("reporter_id", user.id)
        .select("id, status")
        .single();

      if (updateError) throw updateError;
      setReports((current) => current.map((report) =>
        report.id === data.id ? { ...report, status: data.status } : report,
      ));
    } catch (updateError) {
      setActionError(`Could not update report status: ${errorMessage(updateError)}`);
    } finally {
      setSavingReportId(null);
    }
  }

  async function toggleUpvote(reportId: string) {
    if (!user) return;
    setUpvoteError(null);
    setSavingUpvoteId(reportId);
    const alreadyVoted = votedReportIds.has(reportId);

    try {
      if (alreadyVoted) {
        const { error: deleteError } = await supabase
          .from("pulse_upvotes")
          .delete()
          .eq("report_id", reportId)
          .eq("user_id", user.id);
        if (deleteError) throw deleteError;
        setUpvotes((current) => current.filter((upvote) =>
          upvote.report_id !== reportId || upvote.user_id !== user.id,
        ));
      } else {
        const { data, error: insertError } = await supabase
          .from("pulse_upvotes")
          .insert({ report_id: reportId, user_id: user.id })
          .select("report_id, user_id")
          .single();
        if (insertError) throw insertError;
        setUpvotes((current) => [...current, data as PulseUpvote]);
      }
    } catch (voteError) {
      setUpvoteError(`Could not update your me-too vote: ${errorMessage(voteError)}`);
    } finally {
      setSavingUpvoteId(null);
    }
  }

  return (
    <main className="min-h-screen bg-[#f8faf9] px-5 pb-28 pt-8 text-slate-900">
      <section className="mx-auto max-w-5xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-emerald-700">Maseno Pulse</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Campus issues, together</h1>
            <p className="mt-2 text-sm leading-6 text-slate-500">See what students are reporting around campus.</p>
          </div>
          <Link href="/pulse/report" className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-emerald-700">Report an issue</Link>
        </header>

        <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2">
          <label className="text-sm font-semibold text-slate-700">
            Category
            <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className={inputClass}>
              <option value="all">All categories</option>
              {categories.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Status
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className={inputClass}>
              <option value="all">All statuses</option>
              {statuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
            </select>
          </label>
        </div>

        {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {upvoteError && <p role="alert" className="mt-5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">{upvoteError}</p>}
        {actionError && <p role="alert" className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{actionError}</p>}

        <div className="mb-4 mt-8">
          <h2 className="text-lg font-bold">{loading ? "Loading reports..." : `${filteredReports.length} report${filteredReports.length === 1 ? "" : "s"}`}</h2>
        </div>

        {!loading && !error && filteredReports.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
            No reports match those filters yet.
          </div>
        )}

        {!loading && filteredReports.length > 0 && (
          <div className="space-y-4">
            {filteredReports.map((report) => {
              const isReporter = Boolean(user && user.id === report.reporter_id);
              const canAdvance = report.status === "open" || report.status === "in_progress";
              const nextStatus: ReportStatus = report.status === "open" ? "in_progress" : "resolved";
              const voted = votedReportIds.has(report.id);
              const count = upvoteCounts.get(report.id) ?? 0;

              return (
                <article key={report.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">{categoryLabel(report.category)}</span>
                    <span className={`rounded-full px-3 py-1 text-xs font-bold ${statusStyle(report.status)}`}>{statusLabel(report.status)}</span>
                  </div>
                  <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-slate-700">{report.description || "No description provided."}</p>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
                    <span className="font-medium">{report.location || "Location not provided"}</span>
                    <time dateTime={report.created_at ?? undefined}>{timeAgo(report.created_at)}</time>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-semibold text-slate-600">{count} {count === 1 ? "student" : "students"} affected</span>
                      {user ? (
                        <button
                          type="button"
                          disabled={savingUpvoteId === report.id}
                          onClick={() => void toggleUpvote(report.id)}
                          className={`rounded-full px-3 py-1.5 text-xs font-bold transition disabled:opacity-60 ${voted ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700 hover:bg-emerald-50 hover:text-emerald-800"}`}
                        >
                          {savingUpvoteId === report.id ? "Saving..." : voted ? "Me too ✓" : "Me too"}
                        </button>
                      ) : (
                        <Link href="/signin" className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800">Sign in to say me too</Link>
                      )}
                    </div>

                    {isReporter && canAdvance && (
                      <button
                        type="button"
                        disabled={savingReportId === report.id}
                        onClick={() => void updateStatus(report.id, nextStatus)}
                        className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-emerald-500 hover:text-emerald-700 disabled:opacity-60"
                      >
                        {savingReportId === report.id
                          ? "Updating..."
                          : nextStatus === "in_progress" ? "Mark in progress" : "Mark resolved"}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}

const inputClass = "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10";

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "Unexpected error.";
}
