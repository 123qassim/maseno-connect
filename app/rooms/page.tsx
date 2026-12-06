"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/src/lib/supabase";
import SellerRatingBadge from "@/src/components/SellerRatingBadge";
import PublicProfileIdentity from "@/src/components/PublicProfileIdentity";
import { useSellerRatings } from "@/src/lib/useSellerRatings";
import { usePublicProfiles } from "@/src/lib/usePublicProfiles";

const roomTypes = ["bedsitter", "single room", "shared", "hostel"] as const;
const amenities = [
  { value: "wifi", label: "Wi-Fi" },
  { value: "furnished", label: "Furnished" },
  { value: "shared/private", label: "Shared/private" },
  { value: "water included", label: "Water included" },
  { value: "electricity included", label: "Electricity included" },
];

type RoomDetails = {
  room_type: string | null;
  amenities: string[];
};

type RoomListing = {
  id: string;
  owner_id: string | null;
  title: string;
  description: string | null;
  price: number | null;
  images: string[] | null;
  location: string | null;
  details: unknown;
};

function readRoomDetails(value: unknown): RoomDetails {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { room_type: null, amenities: [] };
  }

  const details = value as Record<string, unknown>;
  return {
    room_type: typeof details.room_type === "string" ? details.room_type : null,
    amenities: Array.isArray(details.amenities)
      ? details.amenities.filter((amenity): amenity is string => typeof amenity === "string")
      : [],
  };
}

function formatRoomType(value: string) {
  return value.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function RoomsPage() {
  const [listings, setListings] = useState<RoomListing[]>([]);
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [roomType, setRoomType] = useState("all");
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadRooms() {
      const { data, error: queryError } = await supabase
        .from("listings")
        .select("id, owner_id, title, description, price, images, location, details")
        .eq("type", "room")
        .eq("status", "active")
        .order("created_at", { ascending: false });

      if (queryError) setError(`Could not load rooms: ${queryError.message}`);
      else setListings((data ?? []) as RoomListing[]);
      setLoading(false);
    }

    void loadRooms();
  }, []);

  const { ratings: sellerRatings, loading: ratingsLoading, error: ratingsError } = useSellerRatings(
    listings.map((listing) => listing.owner_id),
  );
  const publicProfiles = usePublicProfiles(listings.map((listing) => listing.owner_id));

  const filteredListings = useMemo(() => {
    const minimum = minPrice ? Number(minPrice) : null;
    const maximum = maxPrice ? Number(maxPrice) : null;

    return listings.filter((listing) => {
      const details = readRoomDetails(listing.details);
      const matchesMin = minimum === null || (listing.price !== null && listing.price >= minimum);
      const matchesMax = maximum === null || (listing.price !== null && listing.price <= maximum);
      const matchesType = roomType === "all" || details.room_type === roomType;
      const matchesAmenities = selectedAmenities.every((amenity) => details.amenities.includes(amenity));
      return matchesMin && matchesMax && matchesType && matchesAmenities;
    });
  }, [listings, maxPrice, minPrice, roomType, selectedAmenities]);

  function toggleAmenity(amenity: string) {
    setSelectedAmenities((current) => current.includes(amenity)
      ? current.filter((item) => item !== amenity)
      : [...current, amenity]);
  }

  return (
    <main className="min-h-screen bg-[#f8faf9] px-5 pb-28 pt-8 text-slate-900">
      <section className="mx-auto max-w-6xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-[0.18em] text-emerald-700">RoomFinder</p>
            <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Find a room near campus</h1>
            <p className="mt-2 text-sm leading-6 text-slate-500">Browse student-friendly rooms, rent, and amenities around Maseno.</p>
          </div>
          <Link href="/rooms/post" className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-emerald-700">Post a room</Link>
        </header>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-sm font-semibold text-slate-700">
              Room type
              <select value={roomType} onChange={(event) => setRoomType(event.target.value)} className={inputClass}>
                <option value="all">All room types</option>
                {roomTypes.map((type) => <option key={type} value={type}>{formatRoomType(type)}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-700">
              Minimum monthly rent (KSh)
              <input type="number" min="0" value={minPrice} onChange={(event) => setMinPrice(event.target.value)} placeholder="No minimum" className={inputClass} />
            </label>
            <label className="text-sm font-semibold text-slate-700">
              Maximum monthly rent (KSh)
              <input type="number" min="0" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} placeholder="No maximum" className={inputClass} />
            </label>
          </div>
          <fieldset className="mt-4">
            <legend className="text-sm font-semibold text-slate-700">Amenities</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {amenities.map((amenity) => (
                <label key={amenity.value} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-600">
                  <input
                    type="checkbox"
                    checked={selectedAmenities.includes(amenity.value)}
                    onChange={() => toggleAmenity(amenity.value)}
                    className="accent-emerald-600"
                  />
                  {amenity.label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        <div className="mb-4 mt-8">
          <h2 className="text-lg font-bold">{loading ? "Loading rooms..." : `${filteredListings.length} room${filteredListings.length === 1 ? "" : "s"}`}</h2>
        </div>

        {error && <p role="alert" className="rounded-2xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {loading && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[1, 2, 3].map((item) => <div key={item} className="h-80 animate-pulse rounded-2xl bg-slate-200/70" />)}</div>}
        {!loading && !error && filteredListings.length === 0 && <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">No rooms match those filters yet.</div>}
        {!loading && !error && filteredListings.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredListings.map((listing) => {
              const details = readRoomDetails(listing.details);
              return (
                <Link key={listing.id} href={`/listing/${listing.id}`} className="group block overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                  <div className="relative aspect-[1.55] overflow-hidden bg-emerald-50">
                    {listing.images?.[0]
                      ? <Image src={listing.images[0]} alt="" fill unoptimized className="object-cover transition duration-300 group-hover:scale-105" />
                      : <div className="grid size-full place-items-center text-4xl">🏠</div>}
                    {details.room_type && <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-slate-700">{formatRoomType(details.room_type)}</span>}
                  </div>
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-bold leading-5">{listing.title}</h3>
                      <span className="shrink-0 text-sm font-bold text-emerald-700">
                        {listing.price === null ? "Price on request" : `KSh ${new Intl.NumberFormat("en-KE").format(listing.price)}/mo`}
                      </span>
                    </div>
                    <p className="mt-2 truncate text-sm text-slate-500">{listing.location ?? "Maseno campus"}</p>
                    <div className="mt-3">
                      <SellerRatingBadge summary={listing.owner_id ? sellerRatings[listing.owner_id] : undefined} loading={ratingsLoading} error={ratingsError} />
                    </div>
                    <div className="mt-3">
                      <PublicProfileIdentity profile={listing.owner_id ? publicProfiles[listing.owner_id] : undefined} compact />
                    </div>
                    {details.amenities.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {details.amenities.slice(0, 3).map((amenity) => (
                          <span key={amenity} className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800">{amenity}</span>
                        ))}
                        {details.amenities.length > 3 && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">+{details.amenities.length - 3}</span>}
                      </div>
                    )}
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
