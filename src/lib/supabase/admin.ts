import { createClient } from "@supabase/supabase-js";

/**
 * WARNING: This client uses service_role key and BYPASSES all RLS policies.
 * NEVER import this in app/ components or pages — only use in scripts/.
 * For app code, use createServerClient() from ./server.ts instead.
 */
export function createAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  return createClient(supabaseUrl, serviceRoleKey);
}
