-- ============================================================
-- Security Hardening
-- 1. Enable RLS on entity_merge_log (was missing)
-- 2. Add RPC for anonymous whistleblower tracking lookup
-- ============================================================

-- 1. entity_merge_log: Enable RLS, public read only
ALTER TABLE entity_merge_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read merge log" ON entity_merge_log FOR SELECT USING (true);
-- No insert/update/delete policies for anon/authenticated — only service_role (scripts) can write

-- 2. Whistleblower tracking: secure RPC that returns only status + updated_at
-- This avoids exposing the full table to anon while allowing tracking code lookups
CREATE OR REPLACE FUNCTION check_tracking_status(tracking_code_input TEXT)
RETURNS TABLE(status TEXT, updated_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
STABLE
AS $$
BEGIN
  -- Only return status and updated_at, no other columns
  RETURN QUERY
    SELECT wr.status, wr.updated_at
    FROM public.whistleblower_reports wr
    WHERE wr.tracking_code = tracking_code_input
    LIMIT 1;
END;
$$;

-- Grant execute to anon so the tracking page works without auth
GRANT EXECUTE ON FUNCTION check_tracking_status(TEXT) TO anon;
GRANT EXECUTE ON FUNCTION check_tracking_status(TEXT) TO authenticated;
