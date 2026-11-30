package com.diid.stayflow.communication.adapter.outbound.persistence
import com.diid.stayflow.communication.domain.model.VoiceEndReason
import com.diid.stayflow.communication.domain.model.VoiceSession
import com.diid.stayflow.communication.domain.port.outbound.VoiceSessionRepository
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.ResultSet
import java.sql.Timestamp

class JdbcVoiceSessionRepository(
    private val jdbc: JdbcTemplate,
) : VoiceSessionRepository {
    private fun row(r: ResultSet) =
        VoiceSession.rehydrate(
            r.getString("id"),
            r.getString("accommodation_id"),
            r.getString("channel_id"),
            r.getString("staff_id"),
            r.getTimestamp("joined_at").toInstant(),
            r.getTimestamp("left_at")?.toInstant(),
            r.getTimestamp("last_seen_at").toInstant(),
            r.getString("provider_identity") ?: r.getString("id"),
            r.getTimestamp("token_expires_at")?.toInstant() ?: r.getTimestamp("joined_at").toInstant(),
            r.getTimestamp("removed_at")?.toInstant(),
            r.getString("owner_id"),
            r.getString("end_reason")?.let(VoiceEndReason::valueOf),
        )

    override fun find(id: String) = jdbc.query("select * from voice_sessions where id=?", { r, _ -> row(r) }, id).firstOrNull()

    override fun active(
        channelId: String,
        staffId: String,
    ) = jdbc
        .query(
            "select * from voice_sessions where channel_id=? and staff_id=? and left_at is null",
            { r, _ -> row(r) },
            channelId,
            staffId,
        ).firstOrNull()

    override fun save(session: VoiceSession): VoiceSession {
        jdbc.update(
            """insert into voice_sessions(id,accommodation_id,channel_id,staff_id,joined_at,left_at,last_seen_at,provider_identity,token_expires_at,removed_at,owner_id,end_reason)
   values (?,?,?,?,?,?,?,?,?,?,?,?) on conflict(id) do update set left_at=excluded.left_at,last_seen_at=excluded.last_seen_at,token_expires_at=excluded.token_expires_at,removed_at=excluded.removed_at,end_reason=excluded.end_reason""",
            session.id,
            session.accommodationId,
            session.channelId,
            session.staffId,
            Timestamp.from(session.joinedAt),
            session.leftAt?.let(Timestamp::from),
            Timestamp.from(session.lastSeenAt),
            session.providerIdentity,
            Timestamp.from(session.tokenExpiresAt),
            session.removedAt?.let(Timestamp::from),
            session.ownerId,
            session.endReason?.name,
        )
        return session
    }

    override fun history(
        channelId: String,
        before: String?,
        limit: Int,
    ) = jdbc.query(
        "select * from voice_sessions where channel_id=? and (?::text is null or (joined_at," +
            "id)<(select joined_at,id from voice_sessions where channel_id=? and id=?)) order by " +
            "joined_at desc,id desc limit ?",
        { r, _ -> row(r) },
        channelId,
        before,
        channelId,
        before,
        limit,
    )

    override fun activeInChannel(channelId: String) =
        jdbc.query("select * from voice_sessions where channel_id=? and left_at is null", { r, _ -> row(r) }, channelId)

    override fun channelIds(
        after: String?,
        limit: Int,
    ) = jdbc
        .queryForList(
            "select distinct channel_id from voice_sessions where (?::text is null or channel_id>?) order by channel_id limit ?",
            String::class.java,
            after,
            after,
            limit,
        ).map { requireNotNull(it) }
}
