-- 0.1.24 an assistant user may stop a question while it is still being answered (owner decision 2026-11-02). Stopping marks
-- the request; the next model call or the final save sees the mark and ends the request as failed, so nothing more is charged
-- or saved. A request that already finished is not touched.
ALTER TABLE chatbot_requests ADD COLUMN cancel_requested_at timestamptz;
