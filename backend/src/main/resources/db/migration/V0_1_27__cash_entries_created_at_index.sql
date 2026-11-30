-- 0.1.27 the Console analytics page reads the cash book by the time a line was entered (a free date and time range), not by
-- its business date. This index serves that range read per hotel; the existing business-date index is left as it is.
CREATE INDEX cash_entries_created_at ON cash_entries (accommodation_id, created_at);
