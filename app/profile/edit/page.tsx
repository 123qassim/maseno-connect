"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/src/lib/useAuth";
import { supabase } from "@/src/lib/supabase";

type ProfileForm = {
  full_name: string;
  phone: string;
  course: string;
};

type ProfileField = keyof ProfileForm;

type FieldErrors = Partial<Record<ProfileField, string>>;

export default function EditProfilePage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [form, setForm] = useState<ProfileForm>({ full_name: "", phone: "", course: "" });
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
          .select("full_name, phone, course")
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
        setSuccess("Profile updated successfully.");
      }
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Your profile could not be saved.");
    } finally {
      setSaving(false);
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
          <p className="mt-2 text-sm leading-6 text-slate-500">Keep your contact and course details up to date.</p>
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
      </section>
    </main>
  );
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
