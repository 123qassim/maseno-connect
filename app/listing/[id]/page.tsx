"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/src/lib/useAuth";
import { supabase } from "@/src/lib/supabase";

type Listing = {
  id: string;
  owner_id: string;
  type: string;
  category: string | null;
  title: string;
  description: string | null;
  price: number | null;
  images: string[] | null;
  location: string | null;
  status: string;
  details: unknown;
  profiles: { phone: string | null; full_name: string | null }[] | null;
};
type Match = {
  lost_listing_id: string;
  confidence: number;
  reason: string;
  listing?: { id: string; title: string; description: string | null; location: string | null };
};
type ServiceDetails = {
  serviceCategory: string | null;
  priceMode: "fixed" | "hourly" | "varies" | null;
  availability: string | null;
  qualifications: string | null;
};
type PlaceDetails = {
  placeType: string | null;
  amenities: string[];
  maxGuests: number | null;
  contactNote: string | null;
};

export default function ListingPage() {
  return <Suspense fallback={<main className="grid min-h-screen place-items-center bg-[#f8faf9] text-sm text-slate-500">Loading listing...</main>}><ListingContent /></Suspense>;
}

function ListingContent() {
  const { id } = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();
  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [location, setLocation] = useState("");
  const matches = useMemo(() => {
    const rawMatches = searchParams.get("matches");
    if (!rawMatches) return [];
    try {
      const parsed: unknown = JSON.parse(rawMatches);
      return Array.isArray(parsed) ? parsed as Match[] : [];
    } catch {
      return [];
    }
  }, [searchParams]);
  const roomDetails = useMemo(() => readRoomDetails(listing?.details), [listing?.details]);
  const serviceDetails = useMemo(() => readServiceDetails(listing?.details, listing?.category), [listing?.category, listing?.details]);
  const placeDetails = useMemo(() => readPlaceDetails(listing?.details), [listing?.details]);

  useEffect(() => {
    async function loadListing() {
      const { data, error: queryError } = await supabase.from("listings").select("id, owner_id, type, category, title, description, price, images, location, status, details, profiles(phone, full_name)").eq("id", id).single();
      if (queryError) setError("Listing not found.");
      else {
        const nextListing = data as Listing;
        setListing(nextListing);
        setTitle(nextListing.title);
        setDescription(nextListing.description ?? "");
        setPrice(nextListing.price?.toString() ?? "");
        setLocation(nextListing.location ?? "");
      }
      setLoading(false);
    }
    if (id) void loadListing();
  }, [id]);

  const owner = Boolean(user && listing && user.id === listing.owner_id);
  const whatsappHref = useMemo(() => {
    const phone = listing?.profiles?.[0]?.phone?.replace(/[^\d+]/g, "").replace(/^\+/, "");
    const text = encodeURIComponent(`Hi, I'm interested in "${listing?.title ?? "this listing"}" on Maseno Connect.`);
    return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
  }, [listing]);

  async function updateListing(changes: Record<string, string | number | null>) {
    if (!listing) return;
    setSaving(true);
    const { data, error: updateError } = await supabase.from("listings").update(changes).eq("id", listing.id).select("id, owner_id, type, category, title, description, price, images, location, status, details, profiles(phone, full_name)").single();
    if (updateError) setError(updateError.message);
    else {
      const updated = data as Listing;
      setListing(updated);
      setEditing(false);
    }
    setSaving(false);
  }

  async function markSold() {
    await updateListing({ status: "sold" });
  }

  async function deleteListing() {
    if (!listing || !window.confirm("Delete this listing? This cannot be undone.")) return;
    setSaving(true);
    const { error: deleteError } = await supabase.from("listings").delete().eq("id", listing.id);
    if (deleteError) {
      setError(deleteError.message);
      setSaving(false);
    } else {
      router.replace("/browse");
    }
  }

  if (loading) return <main className="grid min-h-screen place-items-center bg-[#f8faf9] text-sm text-slate-500">Loading listing...</main>;
  if (error || !listing) return <main className="grid min-h-screen place-items-center bg-[#f8faf9] px-5 text-center"><div><h1 className="text-xl font-bold">{error ?? "Listing not found"}</h1><Link href="/browse" className="mt-3 inline-block text-sm font-semibold text-emerald-700">Back to browse</Link></div></main>;

  return (
    <main className="min-h-screen bg-[#f8faf9] px-5 pb-28 pt-8 text-slate-900">
      <article className="mx-auto max-w-3xl">
        <Link href="/browse" className="text-sm font-semibold text-emerald-700">← Back to browse</Link>
        <div className="mt-5 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          {listing.images?.length ? <div className="grid gap-1 bg-slate-100 sm:grid-cols-2">{listing.images.map((image, index) => <div key={image} className={`relative aspect-square ${index === 0 && listing.images && listing.images.length > 1 ? "sm:col-span-2 sm:aspect-[2/1]" : ""}`}><Image src={image} alt={`${listing.title} image ${index + 1}`} fill unoptimized className="object-cover" /></div>)}</div> : <div className="grid aspect-video place-items-center bg-emerald-50 text-5xl">✦</div>}
          <div className="p-6 sm:p-8">
            <span className="text-xs font-bold uppercase tracking-wide text-emerald-700">{listing.type}{listing.category ? ` · ${listing.category}` : ""}</span>
            {editing ? <input value={title} onChange={(event) => setTitle(event.target.value)} className={inputClass} /> : <h1 className="mt-2 text-3xl font-black tracking-tight">{listing.title}</h1>}
            {editing ? <input type="number" value={price} onChange={(event) => setPrice(event.target.value)} placeholder="Price" className={inputClass} /> : listing.type === "service" ? <p className="mt-3 text-xl font-bold text-emerald-700">{formatServicePrice(listing.price, serviceDetails.priceMode)}</p> : listing.type === "place" ? <p className="mt-3 text-xl font-bold text-emerald-700">{formatPlacePrice(listing.price)}</p> : listing.price !== null && <p className="mt-3 text-xl font-bold text-emerald-700">KSh {new Intl.NumberFormat("en-KE").format(listing.price)}</p>}
            {editing ? <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={4} className={`${inputClass} mt-4 resize-none`} /> : listing.description && <p className="mt-5 whitespace-pre-wrap text-sm leading-7 text-slate-600">{listing.description}</p>}
            {editing ? <input value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Location" className={inputClass} /> : <p className="mt-6 text-sm text-slate-500">{listing.location ?? "Maseno campus"}</p>}

            {listing.type === "service" && (
              <section className="mt-6 rounded-2xl bg-emerald-50/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-bold">Service details</h2>
                  {serviceDetails.serviceCategory && <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-emerald-800">{formatServiceCategory(serviceDetails.serviceCategory)}</span>}
                </div>
                <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                  {serviceDetails.availability && <div><dt className="text-slate-500">Availability</dt><dd className="mt-0.5 font-semibold">{serviceDetails.availability}</dd></div>}
                  {serviceDetails.qualifications && <div><dt className="text-slate-500">Experience / qualifications</dt><dd className="mt-0.5 font-semibold">{serviceDetails.qualifications}</dd></div>}
                </dl>
              </section>
            )}

            {listing.type === "place" && (
              <section className="mt-6 rounded-2xl bg-emerald-50/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-bold">Stay details</h2>
                  {placeDetails.placeType && <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-emerald-800">{formatPlaceType(placeDetails.placeType)}</span>}
                </div>
                <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                  {placeDetails.maxGuests !== null && <div><dt className="text-slate-500">Maximum guests</dt><dd className="mt-0.5 font-semibold">{placeDetails.maxGuests}</dd></div>}
                  {placeDetails.contactNote && <div><dt className="text-slate-500">Contact note</dt><dd className="mt-0.5 font-semibold">{placeDetails.contactNote}</dd></div>}
                </dl>
                {placeDetails.amenities.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {placeDetails.amenities.map((amenity) => (
                      <span key={amenity} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-emerald-800">{formatPlaceAmenity(amenity)}</span>
                    ))}
                  </div>
                )}
              </section>
            )}

            {listing.type === "room" && (
              <section className="mt-6 rounded-2xl bg-emerald-50/70 p-4">
                <h2 className="font-bold">Room details</h2>
                <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                  {roomDetails.roomType && <div><dt className="text-slate-500">Room type</dt><dd className="mt-0.5 font-semibold">{formatRoomType(roomDetails.roomType)}</dd></div>}
                  {roomDetails.deposit !== null && <div><dt className="text-slate-500">Deposit</dt><dd className="mt-0.5 font-semibold">KSh {new Intl.NumberFormat("en-KE").format(roomDetails.deposit)}</dd></div>}
                  {roomDetails.distanceFromCampus && <div><dt className="text-slate-500">Distance from campus</dt><dd className="mt-0.5 font-semibold">{roomDetails.distanceFromCampus}</dd></div>}
                </dl>
                {roomDetails.amenities.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {roomDetails.amenities.map((amenity) => (
                      <span key={amenity} className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-emerald-800">{formatAmenity(amenity)}</span>
                    ))}
                  </div>
                )}
              </section>
            )}

            {error && <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
            <div className="mt-7 flex flex-wrap gap-3">
              {!owner ? <a href={whatsappHref} target="_blank" rel="noreferrer" className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-700">Message on WhatsApp</a> : editing ? <><button disabled={saving} onClick={() => void updateListing({ title: title.trim(), description: description.trim() || null, price: price ? Number(price) : null, location: location.trim() || null })} className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60">{saving ? "Saving..." : "Save changes"}</button><button onClick={() => setEditing(false)} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold">Cancel</button></> : <><button onClick={() => setEditing(true)} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold">Edit</button>{listing.status === "active" && <button disabled={saving} onClick={() => void markSold()} className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">Mark sold</button>}<button disabled={saving} onClick={() => void deleteListing()} className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">Delete</button></>}
            </div>
          </div>
        </div>
        {listing.type === "found" && matches.length > 0 && (
          <section className="mt-5 rounded-3xl border border-emerald-200 bg-emerald-50 p-5 sm:p-7">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">AI-assisted matches</p>
            <h2 className="mt-2 text-xl font-black tracking-tight">Possible owners to contact</h2>
            <div className="mt-4 space-y-3">
              {matches.map((match) => (
                <Link key={match.lost_listing_id} href={`/listing/${match.lost_listing_id}`} className="block rounded-2xl border border-emerald-100 bg-white p-4 transition hover:border-emerald-400">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-bold">{match.listing?.title ?? "Lost listing"}</p>
                    <span className="text-sm font-bold text-emerald-700">{Math.round(match.confidence * 100)}%</span>
                  </div>
                  <p className="mt-1 text-sm leading-5 text-slate-600">{match.reason}</p>
                </Link>
              ))}
            </div>
          </section>
        )}
      </article>
    </main>
  );
}

const inputClass = "mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-3 text-sm outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10";

function readRoomDetails(value: unknown) {
  const details = typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const depositValue = details.deposit;

  return {
    roomType: typeof details.room_type === "string" ? details.room_type : null,
    deposit: typeof depositValue === "number" && Number.isFinite(depositValue) ? depositValue : null,
    distanceFromCampus: typeof details.distance_from_campus === "string" ? details.distance_from_campus : null,
    amenities: Array.isArray(details.amenities)
      ? details.amenities.filter((amenity): amenity is string => typeof amenity === "string")
      : [],
  };
}

function formatRoomType(value: string) {
  return value.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatAmenity(value: string) {
  const labels: Record<string, string> = {
    wifi: "Wi-Fi",
    furnished: "Furnished",
    "shared/private": "Shared/private",
    "water included": "Water included",
    "electricity included": "Electricity included",
  };
  return labels[value] ?? value;
}

function readServiceDetails(value: unknown, fallbackCategory: string | null = null): ServiceDetails {
  const details = typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const priceMode = details.price_mode;

  return {
    serviceCategory: typeof details.service_category === "string"
      ? details.service_category
      : fallbackCategory ? normalizeServiceCategory(fallbackCategory) : null,
    priceMode: priceMode === "fixed" || priceMode === "hourly" || priceMode === "varies" ? priceMode : null,
    availability: typeof details.availability === "string" ? details.availability : null,
    qualifications: typeof details.qualifications === "string" ? details.qualifications : null,
  };
}

function normalizeServiceCategory(value: string) {
  const normalized = value.trim().toLowerCase();
  const labels: Record<string, string> = {
    tutoring: "tutoring",
    design: "design",
    photography: "photography",
    "tech help / repairs": "tech help/repairs",
    "writing / editing": "writing/editing",
  };
  return labels[normalized] ?? normalized;
}

function formatServicePrice(price: number | null, priceMode: ServiceDetails["priceMode"]) {
  if (priceMode === "varies") return "Price varies";
  if (price === null) return "Contact for price";
  const amount = `KSh ${new Intl.NumberFormat("en-KE").format(price)}`;
  return priceMode === "hourly" ? `${amount} / hour` : amount;
}

function formatServiceCategory(value: string) {
  const labels: Record<string, string> = {
    tutoring: "Tutoring",
    design: "Design",
    photography: "Photography",
    "tech help/repairs": "Tech help / repairs",
    "writing/editing": "Writing / editing",
    other: "Other",
  };
  return labels[value] ?? value.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function readPlaceDetails(value: unknown): PlaceDetails {
  const details = typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
  const maxGuests = details.max_guests;

  return {
    placeType: typeof details.place_type === "string" ? details.place_type : null,
    amenities: Array.isArray(details.amenities)
      ? details.amenities.filter((amenity): amenity is string => typeof amenity === "string")
      : [],
    maxGuests: typeof maxGuests === "number" && Number.isInteger(maxGuests) && maxGuests > 0 ? maxGuests : null,
    contactNote: typeof details.contact_note === "string" ? details.contact_note : null,
  };
}

function formatPlacePrice(price: number | null) {
  return price === null
    ? "Contact for nightly rate"
    : `KSh ${new Intl.NumberFormat("en-KE").format(price)} / night`;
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

function formatPlaceAmenity(value: string) {
  const labels: Record<string, string> = {
    wifi: "Wi-Fi",
    breakfast_included: "Breakfast included",
    parking: "Parking",
    hot_water: "Hot water",
    security: "Security",
  };
  return labels[value] ?? value;
}
