"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/src/lib/supabase";
import SellerRatingBadge from "@/src/components/SellerRatingBadge";
import PublicProfileIdentity from "@/src/components/PublicProfileIdentity";
import { useSellerRatings } from "@/src/lib/useSellerRatings";
import { usePublicProfiles } from "@/src/lib/usePublicProfiles";

const placeTypes = [
  { value: "hotel", label: "Hotel" },
  { value: "guesthouse", label: "Guesthouse" },
  { value: "airbnb-style", label: "Airbnb-style" },
  { value: "hostel/dorm-style", label: "Hostel / dorm-style" },
] as const;

const amenityLabels: Record<string, string> = {
  wifi: "Wi-Fi",
  breakfast_included: "Breakfast included",
  parking: "Parking",
  hot_water: "Hot water",
  security: "Security",
};

type PlaceDetails = {
  placeType: string | null;
  amenities: string[];
  maxGuests: number | null;
};

type PlaceListing = {
  id: string;
  owner_id: string | null;
  title: string;
  description: string | null;
  price: number | null;
  images: string[] | null;
  location: string | null;
  details: unknown;
};

function readPlaceDetails(value: unknown): PlaceDetails {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { placeType: null, amenities: [], maxGuests: null };
  }

  const details = value as Record<string, unknown>;
  const maxGuests = details.max_guests;
  return {
    placeType: typeof details.place_type === "string" ? details.place_type : null,
    amenities: Array.isArray(details.amenities)
      ? details.amenities.filter((amenity): amenity is string => typeof amenity === "string")
      : [],
    maxGuests: typeof maxGuests === "number" && Number.isInteger(maxGuests) && maxGuests > 0
      ? maxGuests
      : null,
  };
}

function formatPlaceType(value: string) {
  const labels: Record<string, string> = {
    hotel: "Hotel",
    guesthouse: "Guesthouse",
    "airbnb-style": "Airbnb-style",
    "hostel/dorm-style": "Hostel / dorm-style",
  };
  return labels[value] ?? value.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function PlacesPage() {
  const [listings, setListings] = useState<PlaceListing[]>([]);
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [placeType, setPlaceType] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadPlaces() {
      const { data, error: queryError } = await supabase
        .from("listings")
        .select("id, owner_id, title, description, price, images, location, details")
        .eq("type", "place")
        .eq("status", "active")
        .order("created_at", { ascending: false });

      if (queryError) setError(`Could not load places: ${queryError.message}`);
      else setListings((data ?? []) as PlaceListing[]);
      setLoading(false);
    }

    void loadPlaces();
  }, []);

  const { ratings: sellerRatings, loading: ratingsLoading, error: ratingsError } = useSellerRatings(
    listings.map((listing) => listing.owner_id),
  );
  const publicProfiles = usePublicProfiles(listings.map((listing) => listing.owner_id));

  const filteredListings = useMemo(() => {
    const minimum = minPrice ? Number(minPrice) : null;
    const maximum = maxPrice ? Number(maxPrice) : null;

    return listings.filter((listing) => {
      const details = readPlaceDetails(listing.details);
      const matchesMin = minimum === null || (listing.price !== null && listing.price >= minimum);
      const matchesMax = maximum === null || (listing.price !== null && listing.price <= maximum);
      const matchesType = placeType === "all" || details.placeType === placeType;
      return matchesMin && matchesMax && matchesType;
    });
  }, [listings, maxPrice, minPrice, placeType]);

  return (
    <main className="min-h-screen bg-[#f8faf9] px-5 pb-28 pt-8 text-slate-900">
      <section className="mx-auto max-w-6xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-emerald-700">Places &amp; Stays</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Find a place to stay</h1>
            <p className="mt-2 text-sm leading-6 text-slate-500">Browse places around Maseno for a night or longer.</p>
          </div>
          <Link href="/places/post" className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-emerald-700">Post a place</Link>
        </header>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm font-semibold text-slate-700">
              Place type
              <select value={placeType} onChange={(event) => setPlaceType(event.target.value)} className={inputClass}>
                <option value="all">All place types</option>
                {placeTypes.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-700">
              Minimum price per night (KSh)
              <input type="number" min="0" value={minPrice} onChange={(event) => setMinPrice(event.target.value)} placeholder="No minimum" className={inputClass} />
            </label>
            <label className="text-sm font-semibold text-slate-700">
              Maximum price per night (KSh)
              <input type="number" min="0" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} placeholder="No maximum" className={inputClass} />
            </label>
          </div>
        </div>

        <div className="mb-4 mt-8">
          <h2 className="text-lg font-bold">{loading ? "Loading places..." : `${filteredListings.length} place${filteredListings.length === 1 ? "" : "s"}`}</h2>
        </div>

        {error && <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {loading && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[1, 2, 3].map((item) => <div key={item} className="h-80 animate-pulse rounded-2xl bg-slate-200/70" />)}</div>}
        {!loading && !error && filteredListings.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">No places match those filters yet.</div>}
        {!loading && !error && filteredListings.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredListings.map((listing) => {
              const details = readPlaceDetails(listing.details);
              return (
                <Link key={listing.id} href={`/listing/${listing.id}`} className="group block overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                  <div className="relative aspect-[1.55] overflow-hidden bg-emerald-50">
                    {listing.images?.[0]
                      ? <Image src={listing.images[0]} alt="" fill unoptimized className="object-cover transition duration-300 group-hover:scale-105" />
                      : <div className="grid size-full place-items-center text-4xl">🛏️</div>}
                    {details.placeType && <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold text-emerald-800">{formatPlaceType(details.placeType)}</span>}
                  </div>
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-bold leading-5">{listing.title}</h3>
                      <span className="shrink-0 text-right text-sm font-bold text-emerald-700">
                        {listing.price === null ? "Contact for price" : `KSh ${new Intl.NumberFormat("en-KE").format(listing.price)} / night`}
                      </span>
                    </div>
                    <p className="mt-2 truncate text-sm text-slate-500">{listing.location ?? "Maseno"}</p>
                    <div className="mt-3">
                      <SellerRatingBadge summary={listing.owner_id ? sellerRatings[listing.owner_id] : undefined} loading={ratingsLoading} error={ratingsError} />
                    </div>
                    <div className="mt-3">
                      <PublicProfileIdentity profile={listing.owner_id ? publicProfiles[listing.owner_id] : undefined} compact />
                    </div>
                    {details.amenities.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {details.amenities.slice(0, 3).map((amenity) => (
                          <span key={amenity} className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">{amenityLabels[amenity] ?? amenity}</span>
                        ))}
                        {details.amenities.length > 3 && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">+{details.amenities.length - 3}</span>}
                      </div>
                    )}
                    {details.maxGuests !== null && <p className="mt-3 text-xs font-medium text-slate-500">Up to {details.maxGuests} guests</p>}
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
