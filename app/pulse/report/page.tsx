"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/src/lib/useAuth";
import { supabase } from "@/src/lib/supabase";

const categories = [
  { value: "water/electricity", label: "Water / electricity" },
  { value: "security", label: "Security" },
  { value: "maintenance/repairs", label: "Maintenance / repairs" },
  { value: "academic/admin", label: "Academic / admin" },
  { value: "other", label: "Other" },
] as const;

type ReportCategory = (typeof categories)[number]["value"];

export default function PulseReportPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [category, setCategory] = useState<ReportCategory>("water/electricity");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) router.replace("/signin");
  }, [authLoading, router, user]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      router.replace("/signin");
      return;
    }

    const reportDescription = description.trim();
    const reportLocation = location.trim();
    if (!reportDescription) {
      setError("Please enter a description.");
      return;
    }
    if (!reportLocation) {
      setError("Please enter a location.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const { error: insertError } = await supabase.from("pulse_reports").insert({
        reporter_id: user.id,
        category,
        description: reportDescription,
        location: reportLocation,
        status: "open",
      });

      if (insertError) throw insertError;
      router.push("/pulse");
    } catch (insertError) {
      setError(`Could not submit report: ${errorMessage(insertError)}`);
      setSubmitting(false);
    }
  }

  if (authLoading || !user) {
    return <main className="grid min-h-screen place-items-center bg-[#f8faf9] text-sm text-slate-500">Checking your account...</main>;
  }

  return (
    <main className="min-h-screen bg-[#f8faf9] px-5 pb-28 pt-8 text-slate-900">
      <section className="mx-auto w-full max-w-2xl">
        <Link href="/pulse" className="text-sm font-semibold text-emerald-700">← Back to Pulse</Link>
        <div className="mb-8 mt-5">
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-emerald-700">Maseno Pulse</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight">Report a campus issue</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">Share a clear description and location so students can follow the issue.</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          <label className="block text-sm font-semibold text-slate-700">
            Category
            <select value={category} onChange={(event) => setCategory(event.target.value as ReportCategory)} className={inputClass}>
              {categories.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>

          <label className="block text-sm font-semibold text-slate-700">
            Description
            <textarea value={description} onChange={(event) => setDescription(event.target.value)} required maxLength={1500} rows={5} placeholder="What happened, and how is it affecting students?" className={`${inputClass} resize-none`} />
          </label>

          <label className="block text-sm font-semibold text-slate-700">
            Location
            <input value={location} onChange={(event) => setLocation(event.target.value)} required maxLength={160} placeholder="e.g. Hostel block C or Lab 5 corridor" className={inputClass} />
          </label>

          {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-sm leading-5 text-red-700">{error}</p>}

          <button type="submit" disabled={submitting} className="w-full rounded-xl bg-emerald-600 px-4 py-3.5 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60">
            {submitting ? "Submitting report..." : "Submit report"}
          </button>
        </form>
      </section>
    </main>
  );
}

const inputClass = "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm font-normal outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10";

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return "Unexpected error.";
}
