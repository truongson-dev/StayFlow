package com.diid.stayflow.communication.adapter.outbound.persistence
import com.diid.stayflow.communication.domain.port.outbound.ChannelMembershipRepository
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

class JdbcChannelMembershipRepository(
    private val jdbc: JdbcTemplate,
) : ChannelMembershipRepository {
    override fun joined(
        accommodationId: String,
        channelId: String,
        staffId: String,
    ) = jdbc.queryForObject(
        "select exists(select 1 from communication_channel_memberships where " +
            "accommodation_id=? and channel_id=? and staff_id=? and left_at is null)",
        Boolean::class.java,
        accommodationId,
        channelId,
        staffId,
    ) == true

    override fun members(
        accommodationId: String,
        channelId: String,
    ) = jdbc
        .queryForList(
            "select staff_id from communication_channel_memberships where accommodation_id=? and " +
                "channel_id=? and left_at is null order by staff_id",
            String::class.java,
            accommodationId,
            channelId,
        ).map { requireNotNull(it) }
        .toSet()

    override fun join(
        accommodationId: String,
        channelId: String,
        staffId: String,
        now: Instant,
    ) {
        jdbc.update(
            """insert into communication_channel_memberships(accommodation_id,channel_id,staff_id,joined_at,left_at)
            values(?,?,?,?,null) on conflict(channel_id,staff_id) do update set joined_at=excluded.joined_at,left_at=null
            where communication_channel_memberships.left_at is not null""",
            accommodationId,
            channelId,
            staffId,
            Timestamp.from(now),
        )
    }

    override fun leave(
        accommodationId: String,
        channelId: String,
        staffId: String,
        now: Instant,
    ) {
        jdbc.update(
            "update communication_channel_memberships set left_at=? where accommodation_id=? and " +
                "channel_id=? and staff_id=? and left_at is null",
            Timestamp.from(now),
            accommodationId,
            channelId,
            staffId,
        )
    }
}
