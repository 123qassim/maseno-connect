"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/src/lib/supabase";
import SellerRatingBadge from "@/src/components/SellerRatingBadge";
import PublicProfileIdentity from "@/src/components/PublicProfileIdentity";
import { useSellerRatings } from "@/src/lib/useSellerRatings";
import { usePublicProfiles } from "@/src/lib/usePublicProfiles";

const serviceCategories = [
  { value: "tutoring", label: "Tutoring" },
  { value: "design", label: "Design" },
  { value: "photography", label: "Photography" },
  { value: "tech help/repairs", label: "Tech help / repairs" },
  { value: "writing/editing", label: "Writing / editing" },
  { value: "other", label: "Other" },
] as const;

type ServiceDetails = {
  serviceCategory: string | null;
  priceMode: string | null;
};

type ServiceListing = {
  id: string;
  owner_id: string | null;
  category: string | null;
  title: string;
  description: string | null;
  price: number | null;
  images: string[] | null;
  location: string | null;
  details: unknown;
};

function readServiceDetails(value: unknown, fallbackCategory: string | null = null): ServiceDetails {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {
      serviceCategory: fallbackCategory ? normalizeServiceCategory(fallbackCategory) : null,
      priceMode: null,
    };
  }

  const details = value as Record<string, unknown>;
  return {
    serviceCategory: typeof details.service_category === "string"
      ? details.service_category
      : fallbackCategory ? normalizeServiceCategory(fallbackCategory) : null,
    priceMode: typeof details.price_mode === "string" ? details.price_mode : null,
  };
}

function normalizeServiceCategory(value: string) {
  const normalized = value.trim().toLowerCase();
  return serviceCategories.find((category) =>
    category.value.toLowerCase() === normalized || category.label.toLowerCase() === normalized
  )?.value ?? value.trim();
}

function formatServiceCategory(value: string) {
  return serviceCategories.find((category) => category.value === value)?.label
    ?? value.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatServicePrice(listing: ServiceListing, priceMode: string | null) {
  if (priceMode === "varies") return "Price varies";
  if (listing.price === null) return "Contact for price";
  const amount = `KSh ${new Intl.NumberFormat("en-KE").format(listing.price)}`;
  return priceMode === "hourly" ? `${amount} / hour` : amount;
}

export default function ServicesPage() {
  const [listings, setListings] = useState<ServiceListing[]>([]);
  const [category, setCategory] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadServices() {
      const { data, error: queryError } = await supabase
        .from("listings")
        .select("id, owner_id, category, title, description, price, images, location, details")
        .eq("type", "service")
        .eq("status", "active")
        .order("created_at", { ascending: false });

      if (queryError) setError(`Could not load services: ${queryError.message}`);
      else setListings((data ?? []) as ServiceListing[]);
      setLoading(false);
    }

    void loadServices();
  }, []);

  const { ratings: sellerRatings, loading: ratingsLoading, error: ratingsError } = useSellerRatings(
    listings.map((listing) => listing.owner_id),
  );
  const publicProfiles = usePublicProfiles(listings.map((listing) => listing.owner_id));

  const filteredListings = useMemo(() => listings.filter((listing) => {
    if (category === "all") return true;
    return readServiceDetails(listing.details, listing.category).serviceCategory === category;
  }), [category, listings]);

  return (
    <main className="min-h-screen bg-[#f8faf9] px-5 pb-28 pt-8 text-slate-900">
      <section className="mx-auto max-w-6xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-emerald-700">Services directory</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Find help from students</h1>
            <p className="mt-2 text-sm leading-6 text-slate-500">Discover skills and services available around Maseno.</p>
          </div>
          <Link href="/services/post" className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-emerald-700">Offer a service</Link>
        </header>

        <div className="max-w-sm rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <label className="text-sm font-semibold text-slate-700">
            Service category
            <select value={category} onChange={(event) => setCategory(event.target.value)} className={inputClass}>
              <option value="all">All services</option>
              {serviceCategories.map((serviceCategory) => (
                <option key={serviceCategory.value} value={serviceCategory.value}>{serviceCategory.label}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="mb-4 mt-8">
          <h2 className="text-lg font-bold">{loading ? "Loading services..." : `${filteredListings.length} service${filteredListings.length === 1 ? "" : "s"}`}</h2>
        </div>

        {error && <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {loading && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[1, 2, 3].map((item) => <div key={item} className="h-80 animate-pulse rounded-2xl bg-slate-200/70" />)}</div>}
        {!loading && !error && filteredListings.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">No services match that category yet.</div>}
        {!loading && !error && filteredListings.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredListings.map((listing) => {
              const details = readServiceDetails(listing.details, listing.category);
              return (
                <Link key={listing.id} href={`/listing/${listing.id}`} className="group block overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                  <div className="relative aspect-[1.55] overflow-hidden bg-emerald-50">
                    {listing.images?.[0]
                      ? <Image src={listing.images[0]} alt="" fill unoptimized className="object-cover transition duration-300 group-hover:scale-105" />
                      : <div className="grid size-full place-items-center text-4xl">🧰</div>}
                    {details.serviceCategory && <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold text-emerald-800">{formatServiceCategory(details.serviceCategory)}</span>}
                  </div>
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-bold leading-5">{listing.title}</h3>
                      <span className="shrink-0 text-right text-sm font-bold text-emerald-700">{formatServicePrice(listing, details.priceMode)}</span>
                    </div>
                    {listing.description && <p className="mt-2 line-clamp-2 text-sm leading-5 text-slate-500">{listing.description}</p>}
                    <p className="mt-4 truncate text-sm text-slate-500">{listing.location ?? "Maseno campus"}</p>
                    <div className="mt-3">
                      <SellerRatingBadge summary={listing.owner_id ? sellerRatings[listing.owner_id] : undefined} loading={ratingsLoading} error={ratingsError} />
                    </div>
                    <div className="mt-3">
                      <PublicProfileIdentity profile={listing.owner_id ? publicProfiles[listing.owner_id] : undefined} compact />
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}

const inputClass = "mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10";
