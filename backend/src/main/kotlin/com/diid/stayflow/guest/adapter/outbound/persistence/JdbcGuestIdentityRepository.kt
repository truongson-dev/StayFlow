package com.diid.stayflow.guest.adapter.outbound.persistence

import com.diid.stayflow.guest.domain.exception.guestConflict
import com.diid.stayflow.guest.domain.model.AgeGroup
import com.diid.stayflow.guest.domain.model.Gender
import com.diid.stayflow.guest.domain.model.GuestIdentity
import com.diid.stayflow.guest.domain.model.IdentityRole
import com.diid.stayflow.guest.domain.model.PurgeCandidate
import com.diid.stayflow.guest.domain.model.SealedPersonalData
import com.diid.stayflow.guest.domain.port.outbound.GuestIdentityRepository
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.PreparedStatementSetter
import org.springframework.jdbc.core.RowMapper
import java.sql.PreparedStatement
import java.sql.Timestamp
import java.sql.Types
import java.time.Instant

class JdbcGuestIdentityRepository(
    private val jdbc: JdbcTemplate,
) : GuestIdentityRepository {
    override fun find(
        accommodationId: String,
        id: String,
        lock: Boolean,
    ): GuestIdentity? =
        jdbc
            .query(
                "$SELECT WHERE role IS NOT NULL AND accommodation_id = ? AND id = ?${if (lock) " FOR UPDATE OF c" else ""}",
                ROW,
                accommodationId,
                id,
            ).singleOrNull()

    override fun findByGroups(
        accommodationId: String,
        groupIds: Collection<String>,
    ): List<GuestIdentity> {
        if (groupIds.isEmpty()) return emptyList()
        return jdbc.query(
            "$SELECT WHERE role IS NOT NULL AND accommodation_id = ? AND checkin_group_id = ANY(?) ORDER BY created_at, id",
            PreparedStatementSetter { statement ->
                statement.setString(1, accommodationId)
                statement.setArray(2, statement.connection.createArrayOf("text", groupIds.toTypedArray()))
            },
            ROW,
        )
    }

    override fun findByBooking(
        accommodationId: String,
        bookingId: String,
    ): List<GuestIdentity> =
        jdbc.query(
            "$SELECT WHERE role IS NOT NULL AND accommodation_id = ? AND booking_id = ? ORDER BY created_at, id",
            ROW,
            accommodationId,
            bookingId,
        )

    override fun findByBookings(
        accommodationId: String,
        bookingIds: Collection<String>,
    ): List<GuestIdentity> {
        if (bookingIds.isEmpty()) return emptyList()
        return jdbc.query(
            "$SELECT WHERE role IS NOT NULL AND accommodation_id = ? AND booking_id = ANY(?) ORDER BY created_at, id",
            PreparedStatementSetter { statement ->
                statement.setString(1, accommodationId)
                statement.setArray(2, statement.connection.createArrayOf("text", bookingIds.toTypedArray()))
            },
            ROW,
        )
    }

    override fun findByGuest(
        accommodationId: String,
        guestId: String,
        lock: Boolean,
    ): List<GuestIdentity> =
        jdbc.query(
            "$SELECT WHERE role IS NOT NULL AND purged_at IS NULL AND accommodation_id = ? AND guest_id = ? ORDER BY id" +
                if (lock) " FOR UPDATE OF c" else "",
            ROW,
            accommodationId,
            guestId,
        )

    override fun bookingIdsForGuest(
        accommodationId: String,
        guestId: String,
    ): List<String> =
        jdbc
            .queryForList(
                "SELECT DISTINCT booking_id FROM guest_common WHERE accommodation_id = ? AND guest_id = ? AND reservation_id IS NOT NULL AND booking_id IS NOT NULL",
                String::class.java,
                accommodationId,
                guestId,
            ).filterNotNull()

    override fun findByReservation(
        accommodationId: String,
        reservationId: String,
    ): List<GuestIdentity> =
        jdbc.query(
            "$SELECT WHERE role IS NOT NULL AND accommodation_id = ? AND reservation_id = ? ORDER BY id",
            ROW,
            accommodationId,
            reservationId,
        )

    override fun findByReservations(
        accommodationId: String,
        reservationIds: Collection<String>,
    ): List<GuestIdentity> =
        if (reservationIds.isEmpty()) {
            emptyList()
        } else {
            jdbc.query(
                "$SELECT WHERE role IS NOT NULL AND accommodation_id = ? AND reservation_id = ANY(?) ORDER BY reservation_id,is_primary DESC,id",
                ROW,
                accommodationId,
                reservationIds.toTypedArray(),
            )
        }

    override fun recognizedGuestId(
        accommodationId: String,
        identityHash: String,
    ): String? =
        jdbc
            .queryForList(
                "SELECT guest_id FROM guest_common WHERE accommodation_id = ? AND identity_hash = ? AND guest_id IS NOT NULL " +
                    "ORDER BY updated_at DESC, id LIMIT 1",
                String::class.java,
                accommodationId,
                identityHash,
            ).singleOrNull()

    override fun insert(identity: GuestIdentity) {
        jdbc.update(
            "INSERT INTO guest_common(guest_id, checkin_group_id, booking_id, role, age_group, gender, birth_year, nationality, " +
                "identity_hash, purge_after, purged_at, updated_at, reservation_id, is_primary, anonymised_at, created_at, " +
                "accommodation_id, id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ) { statement -> bind(statement, identity, insert = true) }
        storeSensitive(identity)
    }

    override fun update(identity: GuestIdentity) {
        val changed =
            jdbc.update(
                "UPDATE guest_common SET guest_id = ?, checkin_group_id = ?, booking_id = ?, role = ?, age_group = ?, gender = ?, " +
                    "birth_year = ?, nationality = ?, identity_hash = ?, purge_after = ?, purged_at = ?, updated_at = ?, " +
                    "reservation_id = ?, is_primary = ?, anonymised_at = ? " +
                    "WHERE accommodation_id = ? AND id = ? AND purged_at IS NULL",
            ) { statement -> bind(statement, identity, insert = false) }
        if (changed != 1) guestConflict("GUEST_IDENTITY_PURGED", "The personal data has been deleted")
        storeSensitive(identity)
    }

    private fun storeSensitive(identity: GuestIdentity) {
        val sealed = identity.sealed
        if (sealed == null) {
            jdbc.update("DELETE FROM guest_sensitive WHERE common_id = ?", identity.id)
        } else {
            jdbc.update(
                "INSERT INTO guest_sensitive(common_id, key_id, nonce, ciphertext) VALUES (?, ?, ?, ?) " +
                    "ON CONFLICT (common_id) DO UPDATE SET key_id = EXCLUDED.key_id, nonce = EXCLUDED.nonce, ciphertext = EXCLUDED.ciphertext",
                identity.id,
                sealed.keyId,
                sealed.nonce,
                sealed.ciphertext,
            )
        }
    }

    override fun linkedBookingIds(
        accommodationId: String,
        guestIds: Collection<String>,
    ): Map<String, Set<String>> {
        if (guestIds.isEmpty()) return emptyMap()
        return jdbc
            .query(
                "SELECT DISTINCT guest_id, booking_id FROM guest_common WHERE accommodation_id = ? AND guest_id = ANY(?) " +
                    "AND role IS NOT NULL AND booking_id IS NOT NULL",
                PreparedStatementSetter { statement ->
                    statement.setString(1, accommodationId)
                    statement.setArray(2, statement.connection.createArrayOf("text", guestIds.distinct().toTypedArray()))
                },
                RowMapper { row, _ -> row.getString("guest_id") to row.getString("booking_id") },
            ).groupBy({ it.first }, { it.second })
            .mapValues { it.value.toSet() }
    }

    override fun lockDue(
        now: Instant,
        limit: Int,
    ): List<PurgeCandidate> =
        jdbc.query(
            "SELECT id, accommodation_id, booking_id, COALESCE(id = guest_id, false) AS profile FROM guest_common " +
                "WHERE purged_at IS NULL AND purge_after IS NOT NULL AND purge_after <= ? " +
                "ORDER BY purge_after, id LIMIT ? FOR UPDATE SKIP LOCKED",
            { row, _ ->
                PurgeCandidate(
                    row.getString("id"),
                    row.getString("accommodation_id"),
                    row.getString("booking_id"),
                    row.getBoolean("profile"),
                )
            },
            Timestamp.from(now),
            limit,
        )

    /** Deletes sensitive data separately while retaining the declaration and its common attributes. */
    override fun purge(
        candidate: PurgeCandidate,
        now: Instant,
    ) {
        val profileIds =
            jdbc
                .queryForList(
                    "SELECT guest_id FROM guest_common WHERE accommodation_id = ? AND id = ? FOR UPDATE",
                    String::class.java,
                    candidate.accommodationId,
                    candidate.id,
                ).filterNotNull()
        (profileIds + candidate.id).distinct().sorted().forEach { id ->
            purgeScheduled(PurgeCandidate(id, candidate.accommodationId), now)
        }
    }

    override fun schedulePurge(
        candidate: PurgeCandidate,
        dueAt: Instant,
        now: Instant,
    ) {
        jdbc.update(
            "UPDATE guest_common SET purge_after = LEAST(COALESCE(purge_after, ?), ?), updated_at = ? " +
                "WHERE accommodation_id = ? AND id = ? AND purged_at IS NULL",
            Timestamp.from(dueAt),
            Timestamp.from(dueAt),
            Timestamp.from(now),
            candidate.accommodationId,
            candidate.id,
        )
    }

    override fun reschedule(
        candidate: PurgeCandidate,
        dueAt: Instant,
        now: Instant,
    ) {
        jdbc.update(
            "UPDATE guest_common SET purge_after = ?, updated_at = ? WHERE accommodation_id = ? AND id = ? AND purged_at IS NULL",
            Timestamp.from(dueAt),
            Timestamp.from(now),
            candidate.accommodationId,
            candidate.id,
        )
    }

    override fun purgeScheduled(
        candidate: PurgeCandidate,
        now: Instant,
    ) {
        jdbc.query(
            "SELECT id FROM guest_common WHERE accommodation_id = ? AND id = ? FOR UPDATE",
            { _, _ -> Unit },
            candidate.accommodationId,
            candidate.id,
        )
        jdbc.update(
            "DELETE FROM guest_sensitive WHERE common_id IN (SELECT id FROM guest_common WHERE accommodation_id = ? AND id = ?)",
            candidate.accommodationId,
            candidate.id,
        )
        jdbc.update(
            "UPDATE guest_common SET identity_hash = NULL, purged_at = COALESCE(purged_at, ?), updated_at = ? " +
                "WHERE accommodation_id = ? AND id = ? AND purged_at IS NULL",
            Timestamp.from(now),
            Timestamp.from(now),
            candidate.accommodationId,
            candidate.id,
        )
        jdbc.update(
            "UPDATE guests SET phone_hash = NULL, email_hash = NULL WHERE accommodation_id = ? AND id = ?",
            candidate.accommodationId,
            candidate.id,
        )
    }

    override fun countOverdue(now: Instant): Long =
        jdbc.queryForObject(
            "SELECT count(*) FROM guest_common WHERE purged_at IS NULL AND purge_after IS NOT NULL AND purge_after <= ?",
            Long::class.java,
            Timestamp.from(now),
        ) ?: 0L

    private fun bind(
        statement: PreparedStatement,
        identity: GuestIdentity,
        insert: Boolean,
    ) {
        statement.setString(1, identity.guestId)
        statement.setString(2, identity.checkinGroupId)
        statement.setString(3, identity.bookingId)
        statement.setString(4, identity.role.name)
        statement.setString(5, identity.ageGroup.name)
        statement.setString(6, identity.gender?.wire)
        if (identity.birthYear == null) statement.setNull(7, Types.INTEGER) else statement.setInt(7, identity.birthYear)
        statement.setString(8, identity.nationality)
        statement.setString(9, identity.identityHash)
        statement.setTimestamp(10, identity.purgeAfter?.let(Timestamp::from))
        statement.setTimestamp(11, identity.purgedAt?.let(Timestamp::from))
        statement.setTimestamp(12, Timestamp.from(identity.updatedAt))
        statement.setString(13, identity.reservationId)
        statement.setBoolean(14, identity.isPrimary)
        statement.setTimestamp(15, identity.anonymisedAt?.let(Timestamp::from))
        if (insert) {
            statement.setTimestamp(16, Timestamp.from(identity.createdAt))
            statement.setString(17, identity.accommodationId)
            statement.setString(18, identity.id)
        } else {
            statement.setString(16, identity.accommodationId)
            statement.setString(17, identity.id)
        }
    }

    private companion object {
        const val SELECT =
            "SELECT id, accommodation_id, guest_id, checkin_group_id, booking_id, role, age_group, gender, birth_year, nationality, " +
                "key_id, nonce, ciphertext, identity_hash, purge_after, purged_at, created_at, updated_at, reservation_id, is_primary, " +
                "anonymised_at FROM guest_common c LEFT JOIN guest_sensitive s ON s.common_id = c.id"

        val ROW =
            RowMapper { row, _ ->
                val keyId = row.getString("key_id")
                GuestIdentity(
                    row.getString("id"),
                    row.getString("accommodation_id"),
                    row.getString("guest_id"),
                    row.getString("checkin_group_id"),
                    row.getString("booking_id"),
                    IdentityRole.valueOf(row.getString("role")),
                    AgeGroup.valueOf(row.getString("age_group")),
                    row.getString("gender")?.let { requireNotNull(Gender.fromWire(it)) },
                    row.getObject("birth_year") as Int?,
                    row.getString("nationality"),
                    keyId?.let { SealedPersonalData(it, row.getString("nonce"), row.getString("ciphertext")) },
                    row.getString("identity_hash"),
                    row.getTimestamp("purge_after")?.toInstant(),
                    row.getTimestamp("purged_at")?.toInstant(),
                    row.getTimestamp("created_at").toInstant(),
                    row.getTimestamp("updated_at").toInstant(),
                    row.getString("reservation_id"),
                    row.getBoolean("is_primary"),
                    row.getTimestamp("anonymised_at")?.toInstant(),
                )
            }
    }
}
