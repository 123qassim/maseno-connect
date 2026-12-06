import "server-only";

import { createClient } from "@supabase/supabase-js";

type AdminClient = NonNullable<ReturnType<typeof createSupabaseAdmin>>;

export function createSupabaseAdmin() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) return null;

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function getRequestUser(request: Request, admin: AdminClient) {
  const accessToken = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!accessToken) return null;

  const { data, error } = await admin.auth.getUser(accessToken);
  return error ? null : data.user;
}

export function isModerator(userId: string) {
  const allowedIds = (process.env.MODERATOR_USER_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  return allowedIds.includes(userId);
}
