package com.diid.stayflow.authentication.adapter.outbound.persistence

import com.diid.stayflow.authentication.domain.model.GuestDeviceSession
import com.diid.stayflow.authentication.domain.port.outbound.GuestDeviceSessionRepository
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

class JdbcGuestDeviceSessionRepository(
    private val jdbc: JdbcTemplate,
) : GuestDeviceSessionRepository {
    override fun findByHash(
        hash: String,
        lock: Boolean,
    ): GuestDeviceSession? =
        jdbc
            .query(
                "select * from auth_guest_device_sessions where token_hash=?" + if (lock) " for update" else "",
                ::map,
                hash,
            ).singleOrNull()

    override fun findById(id: String): GuestDeviceSession? =
        jdbc.query("select * from auth_guest_device_sessions where id=?", ::map, id).singleOrNull()

    private fun map(
        row: java.sql.ResultSet,
        @Suppress("UNUSED_PARAMETER") index: Int,
    ) = GuestDeviceSession(
        row.getString("id"),
        row.getString("token_hash"),
        row.getString("reservation_id"),
        row.getString("accommodation_id"),
        row.getString("origin"),
        row.getTimestamp("token_issued_at")?.toInstant(),
        row.getTimestamp("token_expires_at").toInstant(),
        row.getTimestamp("expires_at").toInstant(),
        row.getTimestamp("created_at").toInstant(),
        row.getTimestamp("revoked_at")?.toInstant(),
    )

    override fun insert(session: GuestDeviceSession) {
        jdbc.update(
            "insert into auth_guest_device_sessions(id,token_hash,reservation_id,accommodation_id,origin,token_issued_at,token_expires_at,expires_at,created_at,revoked_at) values (?,?,?,?,?,?,?,?,?,?)",
            session.id,
            session.tokenHash,
            session.reservationId,
            session.accommodationId,
            session.origin,
            session.tokenIssuedAt?.let(Timestamp::from),
            Timestamp.from(session.tokenExpiresAt),
            Timestamp.from(session.expiresAt),
            Timestamp.from(session.createdAt),
            session.revokedAt?.let(Timestamp::from),
        )
    }

    override fun revoke(
        id: String,
        now: Instant,
    ) {
        jdbc.update("update auth_guest_device_sessions set revoked_at=? where id=? and revoked_at is null", Timestamp.from(now), id)
    }
}
