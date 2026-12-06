"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useAuth } from "@/src/lib/useAuth";
import { supabase } from "@/src/lib/supabase";

type ProfileForm = {
  full_name: string;
  phone: string;
  course: string;
};

type ProfileField = keyof ProfileForm;

type FieldErrors = Partial<Record<ProfileField, string>>;
type DocumentType = "maseno_student_id" | "national_id";
type VerificationRequest = {
  id: string;
  document_type: DocumentType;
  status: "pending" | "ai_matched" | "approved" | "rejected";
  moderator_note: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export default function EditProfilePage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [form, setForm] = useState<ProfileForm>({ full_name: "", phone: "", course: "" });
  const [avatarPath, setAvatarPath] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [admissionNumber, setAdmissionNumber] = useState("");
  const [documentType, setDocumentType] = useState<DocumentType>("maseno_student_id");
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [verificationRequest, setVerificationRequest] = useState<VerificationRequest | null>(null);
  const [verificationLoading, setVerificationLoading] = useState(true);
  const [verificationBusy, setVerificationBusy] = useState(false);
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileExists, setProfileExists] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) router.replace("/signin");
  }, [authLoading, router, user]);

  useEffect(() => {
    if (!user) return;
    const currentUser = user;
    let active = true;

    async function loadProfile() {
      try {
        const { data, error: profileError } = await supabase
          .from("profiles")
          .select("full_name, phone, course, avatar_path, admission_number")
          .eq("id", currentUser.id)
          .maybeSingle();

        if (!active) return;
        if (profileError) {
          setError(`Your profile could not be loaded: ${profileError.message}`);
        } else if (!data) {
          setError("Your profile could not be found. Please return to your dashboard and try again.");
        } else {
          setForm({
            full_name: data.full_name ?? "",
            phone: data.phone ?? "",
            course: data.course ?? "",
          });
          setAvatarPath(data.avatar_path ?? null);
          setAdmissionNumber(data.admission_number ?? "");
          setProfileExists(true);
        }
      } catch (profileError) {
        if (active) {
          setError(profileError instanceof Error ? profileError.message : "Your profile could not be loaded.");
        }
      } finally {
        if (active) setProfileLoading(false);
      }
    }

    void loadProfile();
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let active = true;

    async function loadVerificationStatus() {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        if (!token) throw new Error("Sign in again to check your ID verification status.");

        const response = await fetch("/api/identity-verification", {
          headers: { Authorization: `Bearer ${token}` },
        });
        const result: unknown = await response.json().catch(() => null);
        if (!response.ok) throw new Error(readApiError(result, "Your ID verification status could not be loaded."));
        if (!active) return;
        setVerificationRequest(readVerificationRequest(result));
      } catch (loadError) {
        if (active) setVerificationError(loadError instanceof Error ? loadError.message : "Your ID verification status could not be loaded.");
      } finally {
        if (active) setVerificationLoading(false);
      }
    }

    void loadVerificationStatus();
    return () => {
      active = false;
    };
  }, [user]);

  function updateField(field: ProfileField, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
    setError(null);
    setSuccess(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !profileExists) return;

    const fullName = form.full_name.trim();
    const phone = form.phone.trim();
    const course = form.course.trim();
    const nextFieldErrors: FieldErrors = {};

    if (!fullName) nextFieldErrors.full_name = "Enter your full name.";
    if (phone && (!/^\+?\d[\d\s()-]*$/.test(phone) || phone.replace(/\D/g, "").length < 7 || phone.replace(/\D/g, "").length > 15)) {
      nextFieldErrors.phone = "Enter a valid phone number with 7 to 15 digits.";
    }
    if (!course) nextFieldErrors.course = "Enter your course.";

    setFieldErrors(nextFieldErrors);
    setError(null);
    setSuccess(null);
    if (Object.keys(nextFieldErrors).length > 0) return;

    setSaving(true);
    try {
      const { data, error: updateError } = await supabase
        .from("profiles")
        .update({
          full_name: fullName,
          phone: phone || null,
          course,
        })
        .eq("id", user.id)
        .select("full_name, phone, course")
        .maybeSingle();

      if (updateError) {
        setError(`Your profile could not be saved: ${updateError.message}`);
      } else if (!data) {
        setError("Your profile could not be found. Please refresh and try again.");
      } else {
        setForm({
          full_name: data.full_name ?? "",
          phone: data.phone ?? "",
          course: data.course ?? "",
        });
        window.dispatchEvent(new Event("profile-updated"));
        setSuccess("Profile updated successfully.");
      }
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Your profile could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  function chooseAvatar(event: ChangeEvent<HTMLInputElement>) {
    setAvatarError(null);
    setAvatarFile(event.target.files?.[0] ?? null);
  }

  async function uploadAvatar() {
    if (!user || !avatarFile) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(avatarFile.type) || avatarFile.size === 0 || avatarFile.size > 5 * 1024 * 1024) {
      setAvatarError("Choose a JPEG, PNG, or WebP image up to 5 MB.");
      return;
    }

    setAvatarBusy(true);
    setAvatarError(null);
    const path = `${user.id}/profile`;
    const { error: uploadError } = await supabase.storage.from("avatars").upload(path, avatarFile, {
      cacheControl: "3600",
      contentType: avatarFile.type,
      upsert: true,
    });
    if (uploadError) {
      setAvatarError(`Your profile photo could not be uploaded: ${uploadError.message}`);
      setAvatarBusy(false);
      return;
    }

    const { error: updateError } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", user.id);
    if (updateError) {
      setAvatarError(`Your photo uploaded, but your profile could not be updated: ${updateError.message}`);
    } else {
      setAvatarPath(path);
      setAvatarFile(null);
      window.dispatchEvent(new Event("profile-updated"));
    }
    setAvatarBusy(false);
  }

  async function submitVerification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !documentFile) {
      setVerificationError("Choose an ID image before submitting.");
      return;
    }
    if (documentType === "maseno_student_id" && !admissionNumber.trim()) {
      setVerificationError("Enter the admission number shown on your student ID.");
      return;
    }
    if (!consent) {
      setVerificationError("Confirm the ID processing and storage notice before submitting.");
      return;
    }

    setVerificationBusy(true);
    setVerificationError(null);
    setVerificationMessage(null);
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setVerificationError("Sign in again to submit your ID.");
      setVerificationBusy(false);
      return;
    }

    const body = new FormData();
    body.set("documentType", documentType);
    body.set("document", documentFile);
    body.set("consent", "true");
    if (documentType === "maseno_student_id") body.set("admissionNumber", admissionNumber.trim());

    try {
      const response = await fetch("/api/identity-verification", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body,
      });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setVerificationError(readApiError(result, "Your ID verification request could not be submitted."));
      } else {
        setVerificationRequest(readVerificationRequest(result));
        setVerificationMessage(readApiMessage(result, "Your ID verification request was submitted."));
        setDocumentFile(null);
        setConsent(false);
      }
    } catch (submitError) {
      setVerificationError(submitError instanceof Error ? submitError.message : "Your ID verification request could not be submitted.");
    } finally {
      setVerificationBusy(false);
    }
  }

  async function deleteVerificationEvidence() {
    if (!user || !window.confirm("Delete your stored ID images, verification records, and admission number? This removes any public ID badge.")) return;

    setVerificationBusy(true);
    setVerificationError(null);
    setVerificationMessage(null);
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setVerificationError("Sign in again to delete your ID evidence.");
      setVerificationBusy(false);
      return;
    }

    try {
      const response = await fetch("/api/identity-verification", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setVerificationError(readApiError(result, "Your ID evidence could not be deleted."));
      } else {
        setVerificationRequest(null);
        setAdmissionNumber("");
        setVerificationMessage(readApiMessage(result, "Your stored ID evidence was deleted."));
        window.dispatchEvent(new Event("profile-updated"));
      }
    } catch (deleteError) {
      setVerificationError(deleteError instanceof Error ? deleteError.message : "Your ID evidence could not be deleted.");
    } finally {
      setVerificationBusy(false);
    }
  }

  if (authLoading || !user || profileLoading) {
    return <main className="grid min-h-screen place-items-center bg-[#f8faf9] text-sm text-slate-500">Loading your profile...</main>;
  }

  return (
    <main className="min-h-screen bg-[#f8faf9] px-5 pb-28 pt-8 text-slate-900">
      <section className="mx-auto w-full max-w-2xl">
        <Link href="/dashboard" className="text-sm font-semibold text-emerald-700">← Back to dashboard</Link>
        <div className="mb-7 mt-5">
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-emerald-700">Your account</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight">Edit profile</h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">Keep your details current and manage your public profile photo and ID review.</p>
        </div>

        {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>}
        {success && <p role="status" className="mb-4 rounded-xl bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">{success}</p>}

        <form onSubmit={handleSubmit} className="space-y-5 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8">
          <Field
            id="full_name"
            label="Full name"
            value={form.full_name}
            error={fieldErrors.full_name}
            onChange={(value) => updateField("full_name", value)}
          />
          <Field
            id="phone"
            label="Phone (optional)"
            type="tel"
            value={form.phone}
            error={fieldErrors.phone}
            onChange={(value) => updateField("phone", value)}
          />
          <Field
            id="course"
            label="Course"
            value={form.course}
            error={fieldErrors.course}
            onChange={(value) => updateField("course", value)}
          />

          <button
            type="submit"
            disabled={saving || !profileExists}
            className="w-full rounded-xl bg-emerald-600 px-4 py-3.5 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? "Saving profile..." : "Save changes"}
          </button>
        </form>

        <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8" aria-labelledby="photo-heading">
          <h2 id="photo-heading" className="text-xl font-bold">Profile photo</h2>
          <p className="mt-1 text-sm leading-6 text-slate-500">Your photo is public and can appear beside your listings.</p>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            {avatarPath ? (
              <Image
                src={`${supabase.storage.from("avatars").getPublicUrl(avatarPath).data.publicUrl}?v=${encodeURIComponent(avatarPath)}`}
                alt="Current profile photo"
                width={72}
                height={72}
                unoptimized
                className="size-18 rounded-full object-cover"
              />
            ) : (
              <span className="grid size-[72px] place-items-center rounded-full bg-emerald-100 text-xl font-bold text-emerald-700">
                {(form.full_name.trim()[0] ?? "M").toUpperCase()}
              </span>
            )}
            <label className="min-w-0 flex-1 text-sm font-semibold text-slate-700">
              Choose a photo
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseAvatar} className="mt-2 block w-full text-sm font-normal text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:font-semibold file:text-emerald-700" />
              <span className="mt-1 block text-xs font-normal text-slate-500">JPEG, PNG, or WebP; maximum 5 MB.</span>
            </label>
          </div>
          {avatarError && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-700">{avatarError}</p>}
          <button type="button" onClick={() => void uploadAvatar()} disabled={!avatarFile || avatarBusy} className="mt-4 w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto">
            {avatarBusy ? "Uploading photo..." : "Save photo"}
          </button>
        </section>

        <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8" aria-labelledby="verification-heading">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-700">Trust &amp; safety</p>
            <h2 id="verification-heading" className="mt-1 text-xl font-bold">ID review</h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Student IDs get an automated text comparison and moderator review when uncertain. National IDs are reviewed by an existing moderator. Neither process checks an official university or government registry.
            </p>
          </div>

          {verificationLoading ? (
            <p className="mt-4 text-sm text-slate-500">Loading ID review status...</p>
          ) : verificationRequest ? (
            <div className="mt-4 rounded-2xl bg-slate-50 p-4">
              <p className="font-semibold text-slate-800">{verificationStatusLabel(verificationRequest.status, verificationRequest.document_type)}</p>
              <p className="mt-1 text-sm text-slate-600">{verificationStatusDescription(verificationRequest.status)}</p>
              {verificationRequest.moderator_note && <p className="mt-2 text-sm text-slate-600">Moderator note: {verificationRequest.moderator_note}</p>}
            </div>
          ) : null}

          {verificationError && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-3 py-2.5 text-sm text-red-700">{verificationError}</p>}
          {verificationMessage && <p role="status" className="mt-4 rounded-xl bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">{verificationMessage}</p>}

          {verificationRequest?.status !== "pending" && verificationRequest?.status !== "ai_matched" && verificationRequest?.status !== "approved" && (
            <form onSubmit={submitVerification} className="mt-5 space-y-4">
              <label className="block text-sm font-semibold text-slate-700">
                ID type
                <select value={documentType} onChange={(event) => setDocumentType(event.target.value as DocumentType)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 font-normal outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10">
                  <option value="maseno_student_id">Maseno University student ID</option>
                  <option value="national_id">National ID (non-student)</option>
                </select>
              </label>
              {documentType === "maseno_student_id" && (
                <label className="block text-sm font-semibold text-slate-700">
                  Admission number
                  <input value={admissionNumber} onChange={(event) => setAdmissionNumber(event.target.value)} maxLength={40} autoComplete="off" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 font-normal outline-none focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10" />
                  <span className="mt-1 block text-xs font-normal text-slate-500">Stored privately on your account and never shown publicly.</span>
                </label>
              )}
              <label className="block text-sm font-semibold text-slate-700">
                ID image
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setDocumentFile(event.target.files?.[0] ?? null)} className="mt-1.5 block w-full text-sm font-normal text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:font-semibold file:text-slate-700" />
                <span className="mt-1 block text-xs font-normal text-slate-500">JPEG, PNG, or WebP; maximum 5 MB. Do not upload documents belonging to someone else.</span>
              </label>
              <label className="flex items-start gap-2 text-sm leading-5 text-slate-600">
                <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1 accent-emerald-600" />
                <span>
                  I agree to private storage of this image until I delete it and moderator access for review.
                  {documentType === "maseno_student_id" && " If automated text matching is available, the image is sent to Google Gemini; paid API requests may be temporarily retained for abuse monitoring. A text match does not prove authenticity or enrollment."}
                  {documentType === "national_id" && " National ID images are not sent to Gemini in this flow."}
                </span>
              </label>
              <button type="submit" disabled={verificationBusy || verificationLoading} className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
                {verificationBusy ? "Submitting ID..." : "Submit ID for review"}
              </button>
            </form>
          )}

          {verificationRequest && (
            <button type="button" onClick={() => void deleteVerificationEvidence()} disabled={verificationBusy} className="mt-4 w-full rounded-xl border border-red-200 px-4 py-3 text-sm font-semibold text-red-700 disabled:opacity-50">
              {verificationBusy ? "Please wait..." : "Delete my stored ID evidence"}
            </button>
          )}
        </section>
      </section>
    </main>
  );
}

function readVerificationRequest(value: unknown): VerificationRequest | null {
  if (typeof value !== "object" || value === null || !("request" in value)) return null;
  const request = value.request;
  if (typeof request !== "object" || request === null) return null;
  const candidate = request as Record<string, unknown>;
  if (
    typeof candidate.id !== "string"
    || (candidate.document_type !== "maseno_student_id" && candidate.document_type !== "national_id")
    || (candidate.status !== "pending" && candidate.status !== "ai_matched" && candidate.status !== "approved" && candidate.status !== "rejected")
    || typeof candidate.created_at !== "string"
  ) return null;
  return {
    id: candidate.id,
    document_type: candidate.document_type,
    status: candidate.status,
    moderator_note: typeof candidate.moderator_note === "string" ? candidate.moderator_note : null,
    created_at: candidate.created_at,
    reviewed_at: typeof candidate.reviewed_at === "string" ? candidate.reviewed_at : null,
  };
}

function readApiError(value: unknown, fallback: string) {
  if (typeof value !== "object" || value === null || !("error" in value)) return fallback;
  return typeof value.error === "string" ? value.error : fallback;
}

function readApiMessage(value: unknown, fallback: string) {
  if (typeof value !== "object" || value === null || !("message" in value)) return fallback;
  return typeof value.message === "string" ? value.message : fallback;
}

function verificationStatusLabel(status: VerificationRequest["status"], type: DocumentType) {
  if (status === "ai_matched") return "Student ID text match (not institution-verified)";
  if (status === "approved") return "ID reviewed by a moderator";
  if (status === "rejected") return "ID review needs another submission";
  return type === "national_id" ? "Waiting for moderator review" : "Waiting for text match or moderator review";
}

function verificationStatusDescription(status: VerificationRequest["status"]) {
  if (status === "ai_matched") return "The visible student ID text matched your profile. This is not confirmation from Maseno University.";
  if (status === "approved") return "A moderator reviewed the submitted ID image. No government registry was consulted.";
  if (status === "rejected") return "You can submit a new image. Your previous evidence remains private until you delete it.";
  return "Your document is stored privately and is visible only to authorized moderators.";
}

function Field({
  id,
  label,
  value,
  error,
  type = "text",
  onChange,
}: {
  id: ProfileField;
  label: string;
  value: string;
  error?: string;
  type?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label htmlFor={id} className="block text-sm font-semibold text-slate-700">
      {label}
      <input
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 font-normal outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10"
      />
      {error && <span id={`${id}-error`} className="mt-1 block text-xs font-normal text-red-600">{error}</span>}
    </label>
  );
}
