"use client";

import { redirect, useParams } from "next/navigation";
import { Suspense } from "react";

export default function LegacyListingDetailPage() {
  return (
    <Suspense fallback={<main className="grid min-h-screen place-items-center bg-[#f8faf9] text-sm text-slate-500">Loading listing...</main>}>
      <RedirectToListing />
    </Suspense>
  );
}

function RedirectToListing() {
  const { id } = useParams<{ id: string }>();
  return redirect(`/listing/${id}`);
}
