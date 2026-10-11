package com.diid.stayflow.communication.adapter.outbound.persistence

import com.diid.stayflow.communication.application.port.outbound.ChannelMessageMetric
import com.diid.stayflow.communication.application.port.outbound.ChannelMessageMetrics
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.PreparedStatementSetter

class JdbcChannelMessageMetrics(
    private val jdbc: JdbcTemplate,
) : ChannelMessageMetrics {
    override fun of(
        accommodationId: String,
        channelIds: Collection<String>,
    ): Map<String, ChannelMessageMetric> {
        if (channelIds.isEmpty()) return emptyMap()
        return jdbc
            .query(
                "select channel_id, count(*), max(created_at) from communication_messages " +
                    "where accommodation_id = ? and channel_id = any(?) group by channel_id",
                PreparedStatementSetter { statement ->
                    statement.setString(1, accommodationId)
                    statement.setArray(2, statement.connection.createArrayOf("text", channelIds.distinct().toTypedArray()))
                },
            ) { row, _ -> row.getString(1) to ChannelMessageMetric(row.getLong(2), row.getTimestamp(3)?.toInstant()) }
            .toMap()
    }
}
