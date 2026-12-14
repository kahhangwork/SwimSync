export const CLOCK_STATE_SQL =
  "SELECT coalesce(current_setting('swimsync.now', true), '') || '|' || extract(epoch FROM app_now()) || '|' || " +
  "CASE WHEN to_regclass('private.clock_api_pin_enabled') IS NOT NULL THEN 't' ELSE 'f' END";
export const API_ROWS_SQL = "SELECT count(*) FROM private.clock_api_pin_enabled";
