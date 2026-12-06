"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState, type FormEvent } from "react";
import { useAuth } from "@/src/lib/useAuth";
import { supabase } from "@/src/lib/supabase";
import SellerRatingBadge from "@/src/components/SellerRatingBadge";
import PublicProfileIdentity from "@/src/components/PublicProfileIdentity";
import { useSellerRatings } from "@/src/lib/useSellerRatings";
import { usePublicProfiles } from "@/src/lib/usePublicProfiles";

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

function isRateableListing(type: string): boolean {
  return type === "item" || type === "room" || type === "service" || type === "place";
}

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
  const [ownerBlocked, setOwnerBlocked] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reportTarget, setReportTarget] = useState<"listing" | "user">("listing");
  const [reportReason, setReportReason] = useState("scam");
  const [reportDetails, setReportDetails] = useState("");
  const [safetyBusy, setSafetyBusy] = useState(false);
  const [safetyMessage, setSafetyMessage] = useState<string | null>(null);
  const [startingChat, setStartingChat] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [ratingStatus, setRatingStatus] = useState<"checking" | "no-chat" | "can-rate" | "rated" | "error">("checking");
  const [myRating, setMyRating] = useState<number | null>(null);
  const [selectedRating, setSelectedRating] = useState(0);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [ratingMessage, setRatingMessage] = useState<string | null>(null);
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

  const rateableListing = listing !== null && isRateableListing(listing.type);
  const { ratings: sellerRatings, loading: ratingsLoading, error: ratingsError, refresh: refreshSellerRatings } = useSellerRatings(
    rateableListing && listing ? [listing.owner_id] : [],
  );
  const publicProfiles = usePublicProfiles(listing ? [listing.owner_id] : []);
  const sellerRating = listing ? sellerRatings[listing.owner_id] : undefined;

  useEffect(() => {
    async function loadListing() {
      const { data, error: queryError } = await supabase
        .from("listings")
        .select("id, owner_id, type, category, title, description, price, images, location, status, details, profiles!listings_owner_id_fkey(phone, full_name)")
        .eq("id", id)
        .single();
      if (queryError) {
        console.error("Could not load listing:", queryError);
        setError(queryError.code === "PGRST116" ? "Listing not found." : "We couldn't load this listing. Please try again.");
      } else {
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

  useEffect(() => {
    if (!user || !listing || owner || !isRateableListing(listing.type)) return;
    const listingId = listing.id;
    const userId = user.id;
    let active = true;

    async function loadRatingEligibility() {
      const [conversationResult, ratingResult] = await Promise.all([
        supabase
          .from("conversations")
          .select("id")
          .eq("listing_id", listingId)
          .eq("buyer_id", userId)
          .maybeSingle(),
        supabase
          .from("seller_ratings")
          .select("rating")
          .eq("listing_id", listingId)
          .eq("reviewer_id", userId)
          .maybeSingle(),
      ]);

      if (!active) return;
      if (conversationResult.error || ratingResult.error) {
        if (conversationResult.error) console.error("Could not check rating eligibility:", conversationResult.error);
        if (ratingResult.error) console.error("Could not load your seller rating:", ratingResult.error);
        setRatingStatus("error");
        return;
      }

      if (ratingResult.data) {
        setMyRating(ratingResult.data.rating);
        setRatingStatus("rated");
      } else {
        setMyRating(null);
        setRatingStatus(conversationResult.data ? "can-rate" : "no-chat");
      }
    }

    void loadRatingEligibility();
    return () => {
      active = false;
    };
  }, [listing, owner, user]);

  useEffect(() => {
    if (!user || !listing || owner) return;
    let active = true;
    void supabase.from("user_blocks")
      .select("blocked_user_id")
      .eq("blocker_id", user.id)
      .eq("blocked_user_id", listing.owner_id)
      .maybeSingle()
      .then(({ data, error: blockError }) => {
        if (!active) return;
        if (blockError) setSafetyMessage("Block controls are unavailable right now.");
        else setOwnerBlocked(Boolean(data));
      });
    return () => {
      active = false;
    };
  }, [listing, owner, user]);

  const whatsappHref = useMemo(() => {
    const phone = listing?.profiles?.[0]?.phone?.replace(/[^\d+]/g, "").replace(/^\+/, "");
    const text = encodeURIComponent(`Hi, I'm interested in "${listing?.title ?? "this listing"}" on Maseno Connect.`);
    return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
  }, [listing]);

  async function updateListing(changes: Record<string, string | number | null>) {
    if (!listing) return;
    setSaving(true);
    const { data, error: updateError } = await supabase
      .from("listings")
      .update(changes)
      .eq("id", listing.id)
      .select("id, owner_id, type, category, title, description, price, images, location, status, details, profiles!listings_owner_id_fkey(phone, full_name)")
      .single();
    if (updateError) setError(updateError.message);
    else {
      const updated = data as Listing;
      setListing(updated);
      setEditing(false);
    }
    setSaving(false);
  }

  async function markComplete() {
    if (!listing) return;
    await updateListing({ status: listing.type === "lost" || listing.type === "found" ? "resolved" : "sold" });
  }

  async function startChat() {
    if (!listing) return;
    if (!user) {
      router.push(`/signin?next=${encodeURIComponent(`/listing/${listing.id}`)}`);
      return;
    }

    setStartingChat(true);
    setChatError(null);
    const { data: conversationId, error: chatStartError } = await supabase.rpc(
      "create_or_get_listing_conversation",
      { p_listing_id: listing.id },
    );

    if (chatStartError) {
      setChatError("We couldn't start this chat. The listing may be unavailable, or this account may be blocked.");
      setStartingChat(false);
      return;
    }

    if (typeof conversationId !== "string") {
      setChatError("We couldn't start this chat. Please try again.");
      setStartingChat(false);
      return;
    }

    router.push(`/messages/${conversationId}`);
  }

  async function submitSellerRating(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !listing || !rateableListing || ratingStatus !== "can-rate" || selectedRating < 1) return;

    setRatingBusy(true);
    setRatingMessage(null);
    const { error: ratingError } = await supabase.from("seller_ratings").insert({
      listing_id: listing.id,
      reviewer_id: user.id,
      seller_id: listing.owner_id,
      rating: selectedRating,
    });

    if (ratingError) {
      console.error("Could not submit seller rating:", ratingError);
      setRatingMessage(ratingError.code === "23505"
        ? "You’ve already rated this seller for this listing."
        : "Your rating couldn't be submitted. Please try again.");
    } else {
      setMyRating(selectedRating);
      setRatingStatus("rated");
      setRatingMessage("Thanks for rating this seller.");
      refreshSellerRatings();
    }
    setRatingBusy(false);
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

  async function blockOwner() {
    if (!user) {
      router.push("/signin");
      return;
    }
    if (!listing || owner || ownerBlocked || !window.confirm("Block this account? Their listings will no longer appear to you.")) return;
    setSafetyBusy(true);
    setSafetyMessage(null);
    const { error: blockError } = await supabase.from("user_blocks").insert({
      blocker_id: user.id,
      blocked_user_id: listing.owner_id,
    });
    if (blockError) setSafetyMessage("We couldn't block this account. Please try again.");
    else {
      setOwnerBlocked(true);
      setSafetyMessage("Account blocked. Its listings will no longer appear to you.");
    }
    setSafetyBusy(false);
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      router.push("/signin");
      return;
    }
    if (!listing) return;
    setSafetyBusy(true);
    setSafetyMessage(null);
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setSafetyMessage("Please sign in again before submitting a report.");
      setSafetyBusy(false);
      return;
    }

    const response = await fetch("/api/abuse-reports", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        target: reportTarget,
        targetId: reportTarget === "listing" ? listing.id : listing.owner_id,
        reason: reportReason,
        details: reportDetails,
      }),
    });
    const result: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      setSafetyMessage(readApiError(result, "We couldn't submit your report. Please try again."));
    } else {
      setReporting(false);
      setReportDetails("");
      setSafetyMessage("Thanks. Your report was sent for review.");
    }
    setSafetyBusy(false);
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

            <section className="mt-6 border-t border-slate-100 pt-4" aria-label="Seller profile">
              <PublicProfileIdentity profile={publicProfiles[listing.owner_id]} />
            </section>

            {rateableListing && (
              <section className="mt-6 rounded-2xl border border-amber-100 bg-amber-50/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-bold">Seller rating</h2>
                    <p className="mt-1 text-xs text-slate-600">Aggregate from eligible listings by this seller.</p>
                  </div>
                  <SellerRatingBadge summary={sellerRating} loading={ratingsLoading} error={ratingsError} />
                </div>

                {!owner && !ownerBlocked && (
                  <div className="mt-4 border-t border-amber-100 pt-4">
                    {!user && <p className="text-sm text-slate-600"><Link href={`/signin?next=${encodeURIComponent(`/listing/${listing.id}`)}`} className="font-semibold text-emerald-700 underline">Sign in</Link> and chat with the seller before rating.</p>}
                    {user && ratingStatus === "checking" && <p className="text-sm text-slate-500">Checking rating eligibility...</p>}
                    {user && ratingStatus === "no-chat" && <p className="text-sm text-slate-600">Start an in-app chat with this seller before leaving a rating.</p>}
                    {user && ratingStatus === "can-rate" && (
                      <form onSubmit={submitSellerRating}>
                        <fieldset>
                          <legend className="text-sm font-semibold text-slate-700">How was your experience?</legend>
                          <div className="mt-2 flex gap-1">
                            {[1, 2, 3, 4, 5].map((score) => (
                              <button
                                key={score}
                                type="button"
                                aria-label={`${score} out of 5 stars`}
                                aria-pressed={selectedRating === score}
                                onClick={() => setSelectedRating(score)}
                                className={`rounded-lg px-2 py-1 text-2xl leading-none ${selectedRating >= score ? "text-amber-500" : "text-slate-300"}`}
                              >
                                ★
                              </button>
                            ))}
                          </div>
                        </fieldset>
                        <button type="submit" disabled={ratingBusy || selectedRating === 0} className="mt-3 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
                          {ratingBusy ? "Submitting..." : "Submit rating"}
                        </button>
                      </form>
                    )}
                    {user && ratingStatus === "rated" && <p className="text-sm font-medium text-slate-700">You rated this seller {myRating} out of 5 stars.</p>}
                    {user && ratingStatus === "error" && <p role="alert" className="text-sm text-red-700">We could not check your rating eligibility. Please refresh the page.</p>}
                    {ratingMessage && <p role="status" className="mt-3 text-sm text-slate-700">{ratingMessage}</p>}
                  </div>
                )}
              </section>
            )}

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
              {!owner && !ownerBlocked ? <><button disabled={startingChat} onClick={() => void startChat()} className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60">{startingChat ? "Opening chat..." : "Chat in app"}</button><a href={whatsappHref} target="_blank" rel="noreferrer" className="rounded-xl border border-emerald-200 px-4 py-3 text-sm font-bold text-emerald-800 hover:bg-emerald-50">Message on WhatsApp</a></> : owner ? editing ? <><button disabled={saving} onClick={() => void updateListing({ title: title.trim(), description: description.trim() || null, price: price ? Number(price) : null, location: location.trim() || null })} className="rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-60">{saving ? "Saving..." : "Save changes"}</button><button onClick={() => setEditing(false)} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold">Cancel</button></> : <><button onClick={() => setEditing(true)} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold">Edit</button>{listing.status === "active" && <button disabled={saving} onClick={() => void markComplete()} className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">{listing.type === "lost" || listing.type === "found" ? "Mark resolved" : "Mark sold"}</button>}<button disabled={saving} onClick={() => void deleteListing()} className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">Delete</button></> : <p className="rounded-xl bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-600">You blocked this account.</p>}
              {chatError && <p role="status" className="w-full rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{chatError}</p>}
            </div>
            {!owner && (
              <section className="mt-5 border-t border-slate-100 pt-4">
                <div className="flex flex-wrap gap-4 text-sm">
                  <button disabled={safetyBusy || ownerBlocked} onClick={() => void blockOwner()} className="font-semibold text-slate-600 underline disabled:opacity-50">{ownerBlocked ? "Account blocked" : "Block account"}</button>
                  <button onClick={() => { setReporting((current) => !current); setSafetyMessage(null); }} className="font-semibold text-red-700 underline">{reporting ? "Cancel report" : "Report listing or account"}</button>
                </div>
                {safetyMessage && <p role="status" className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">{safetyMessage}</p>}
                {reporting && (
                  <form onSubmit={submitReport} className="mt-4 grid gap-3 rounded-2xl bg-slate-50 p-4">
                    <label className="text-sm font-semibold">Report
                      <select value={reportTarget} onChange={(event) => setReportTarget(event.target.value === "user" ? "user" : "listing")} className={inputClass}>
                        <option value="listing">This listing</option>
                        <option value="user">This account</option>
                      </select>
                    </label>
                    <label className="text-sm font-semibold">Reason
                      <select value={reportReason} onChange={(event) => setReportReason(event.target.value)} className={inputClass}>
                        <option value="scam">Scam or misleading</option>
                        <option value="harassment">Harassment</option>
                        <option value="inappropriate">Inappropriate content</option>
                        <option value="unsafe">Unsafe behavior</option>
                        <option value="other">Other</option>
                      </select>
                    </label>
                    <label className="text-sm font-semibold">Additional details (optional)
                      <textarea value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} maxLength={1000} rows={3} className={`${inputClass} resize-y`} />
                    </label>
                    <button disabled={safetyBusy} className="w-fit rounded-xl bg-red-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">{safetyBusy ? "Sending..." : "Submit report"}</button>
                  </form>
                )}
              </section>
            )}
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

function readApiError(value: unknown, fallback: string) {
  if (typeof value !== "object" || value === null || !("error" in value)) return fallback;
  return typeof value.error === "string" ? value.error : fallback;
}
