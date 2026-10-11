-- Booking contacts remain encrypted in Guest. Historical bookings deliberately keep
-- staying_guest_id NULL: the booker was not necessarily the person arriving.
ALTER TABLE bookings
    ADD COLUMN booking_for_other boolean NOT NULL DEFAULT false,
    ADD COLUMN staying_guest_id text,
    ADD CONSTRAINT bookings_staying_guest_fk FOREIGN KEY (staying_guest_id, accommodation_id)
        REFERENCES guests (id, accommodation_id) ON DELETE RESTRICT,
    ADD CONSTRAINT bookings_staying_guest_required CHECK (NOT booking_for_other OR staying_guest_id IS NOT NULL);
CREATE INDEX bookings_staying_guest ON bookings (accommodation_id, staying_guest_id)
    WHERE staying_guest_id IS NOT NULL;
