-- 0.1.23 an assistant user may pin conversations (owner decision 2026-11-02, no limit on how many). Pinned ones are listed
-- first, newest pin on top; renaming reuses title_sealed. Neither changes updated_at, so the list order by last message stays.
ALTER TABLE chatbot_conversations ADD COLUMN pinned_at timestamptz;
