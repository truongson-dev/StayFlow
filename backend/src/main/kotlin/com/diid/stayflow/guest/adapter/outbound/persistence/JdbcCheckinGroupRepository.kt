package com.diid.stayflow.guest.adapter.outbound.persistence

import com.diid.stayflow.guest.domain.model.CheckinGroup
import com.diid.stayflow.guest.domain.model.CheckinGroupStatus
import com.diid.stayflow.guest.domain.model.GroupPaymentMode
import com.diid.stayflow.guest.domain.model.OtaSource
import com.diid.stayflow.guest.domain.model.RoomPreference
import com.diid.stayflow.guest.domain.model.StayPurpose
import com.diid.stayflow.guest.domain.port.outbound.CheckinGroupRepository
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.PreparedStatementSetter
import org.springframework.jdbc.core.RowMapper
import java.sql.Date
import java.sql.Timestamp
import java.time.Instant

class JdbcCheckinGroupRepository(
    private val jdbc: JdbcTemplate,
) : CheckinGroupRepository {
    override fun find(
        accommodationId: String,
        id: String,
        lock: Boolean,
    ): CheckinGroup? = one("accommodation_id = ? AND id = ?", lock, accommodationId, id)

    override fun findByCode(
        accommodationId: String,
        code: String,
        lock: Boolean,
    ): CheckinGroup? = one("accommodation_id = ? AND code = ?", lock, accommodationId, code)

    override fun findByToken(
        accommodationId: String,
        tokenHash: String,
        lock: Boolean,
    ): CheckinGroup? = one("accommodation_id = ? AND token_hash = ?", lock, accommodationId, tokenHash)

    override fun findAll(
        accommodationId: String,
        ids: Collection<String>,
    ): List<CheckinGroup> {
        if (ids.isEmpty()) return emptyList()
        return jdbc.query(
            "$SELECT WHERE accommodation_id = ? AND id = ANY(?)",
            PreparedStatementSetter { statement ->
                statement.setString(1, accommodationId)
                statement.setArray(2, statement.connection.createArrayOf("text", ids.toTypedArray()))
            },
            GROUP,
        )
    }

    override fun lockCodes(accommodationId: String) {
        jdbc.query("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", { _, _ -> Unit }, "guest-group-code:$accommodationId")
    }

    override fun codeExists(
        accommodationId: String,
        code: String,
    ): Boolean =
        jdbc.queryForObject(
            "SELECT EXISTS (SELECT 1 FROM guest_checkin_groups WHERE accommodation_id = ? AND code = ?)",
            Boolean::class.java,
            accommodationId,
            code,
        ) == true

    override fun insert(group: CheckinGroup) {
        jdbc.update(
            "INSERT INTO guest_checkin_groups(status, token_hash, updated_at, id, accommodation_id, code, " +
                "check_in_date, check_out_date, purpose, room_preference, ota_source, expires_at, created_at, " +
                "preferred_room_type_id, preferred_room_type_name, payment_mode) " +
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            group.status.name,
            group.tokenHash,
            Timestamp.from(group.updatedAt),
            group.id,
            group.accommodationId,
            group.code,
            Date.valueOf(group.checkInDate),
            Date.valueOf(group.checkOutDate),
            group.purpose.wire,
            group.roomPreference?.wire,
            group.otaSource?.wire,
            Timestamp.from(group.expiresAt),
            Timestamp.from(group.createdAt),
            group.preferredRoomTypeId,
            group.preferredRoomTypeName,
            group.paymentMode?.name,
        )
    }

    /** Only lifecycle fields change after creation. */
    override fun update(group: CheckinGroup) {
        jdbc.update(
            "UPDATE guest_checkin_groups SET status = ?, token_hash = ?, updated_at = ? " +
                "WHERE accommodation_id = ? AND id = ?",
            group.status.name,
            group.tokenHash,
            Timestamp.from(group.updatedAt),
            group.accommodationId,
            group.id,
        )
    }

    override fun markDeskOpened(
        accommodationId: String,
        id: String,
        at: Instant,
    ) {
        stampOnce("desk_opened_at", accommodationId, id, at)
    }

    override fun markCorrected(
        accommodationId: String,
        id: String,
        at: Instant,
    ) {
        stampOnce("corrected_at", accommodationId, id, at)
    }

    /** [column] is one of this repository's own constants, never caller input. */
    private fun stampOnce(
        column: String,
        accommodationId: String,
        id: String,
        at: Instant,
    ) {
        jdbc.update(
            "UPDATE guest_checkin_groups SET $column = ? WHERE accommodation_id = ? AND id = ? AND $column IS NULL",
            Timestamp.from(at),
            accommodationId,
            id,
        )
    }

    override fun lockExpired(
        now: Instant,
        limit: Int,
    ): List<CheckinGroup> =
        jdbc.query(
            "$SELECT WHERE status = 'SUBMITTED' AND expires_at <= ? ORDER BY expires_at, id LIMIT ? FOR UPDATE SKIP LOCKED",
            GROUP,
            Timestamp.from(now),
            limit,
        )

    private fun one(
        where: String,
        lock: Boolean,
        vararg args: Any,
    ): CheckinGroup? = jdbc.query("$SELECT WHERE $where${if (lock) " FOR UPDATE" else ""}", GROUP, *args).singleOrNull()

    private companion object {
        const val SELECT =
            "SELECT id, accommodation_id, code, check_in_date, check_out_date, purpose, room_preference, ota_source, status, " +
                "token_hash, expires_at, created_at, updated_at, preferred_room_type_id, preferred_room_type_name, desk_opened_at, " +
                "corrected_at, payment_mode FROM guest_checkin_groups"
        val GROUP =
            RowMapper { row, _ ->
                CheckinGroup(
                    row.getString("id"),
                    row.getString("accommodation_id"),
                    row.getString("code"),
                    row.getDate("check_in_date").toLocalDate(),
                    row.getDate("check_out_date").toLocalDate(),
                    StayPurpose.entries.first { it.wire == row.getString("purpose") },
                    row.getString("room_preference")?.let { value -> RoomPreference.entries.first { it.wire == value } },
                    row.getString("ota_source")?.let { value -> OtaSource.entries.first { it.wire == value } },
                    CheckinGroupStatus.valueOf(row.getString("status")),
                    row.getString("token_hash"),
                    row.getTimestamp("expires_at").toInstant(),
                    row.getTimestamp("created_at").toInstant(),
                    row.getTimestamp("updated_at").toInstant(),
                    row.getString("preferred_room_type_id"),
                    row.getString("preferred_room_type_name"),
                    row.getTimestamp("desk_opened_at")?.toInstant(),
                    row.getTimestamp("corrected_at")?.toInstant(),
                    row.getString("payment_mode")?.let(GroupPaymentMode::valueOf),
                )
            }
    }
}
