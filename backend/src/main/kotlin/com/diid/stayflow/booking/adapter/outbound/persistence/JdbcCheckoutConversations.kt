package com.diid.stayflow.booking.adapter.outbound.persistence

import com.diid.stayflow.booking.domain.model.CheckoutConversation
import com.diid.stayflow.booking.domain.port.outbound.CheckoutConversations
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.jdbc.core.RowMapper
import java.sql.Timestamp
import java.time.Instant

class JdbcCheckoutConversations(
    private val jdbc: JdbcTemplate,
) : CheckoutConversations {
    override fun find(
        accommodationId: String,
        reservationId: String,
        requestedAt: Instant,
    ): CheckoutConversation? =
        jdbc
            .query(
                "SELECT * FROM booking_checkout_conversations WHERE accommodation_id = ? AND reservation_id = ? AND requested_at = ?",
                ROW,
                accommodationId,
                reservationId,
                Timestamp.from(requestedAt),
            ).singleOrNull()

    override fun findChannel(
        accommodationId: String,
        channelId: String,
    ): CheckoutConversation? =
        jdbc
            .query(
                "SELECT * FROM booking_checkout_conversations WHERE accommodation_id = ? AND channel_id = ?",
                ROW,
                accommodationId,
                channelId,
            ).singleOrNull()

    override fun insert(conversation: CheckoutConversation) {
        jdbc.update(
            "INSERT INTO booking_checkout_conversations (accommodation_id, reservation_id, requested_at, channel_id, receptionist_staff_id) VALUES (?, ?, ?, ?, ?)",
            conversation.accommodationId,
            conversation.reservationId,
            Timestamp.from(conversation.requestedAt),
            conversation.channelId,
            conversation.receptionistStaffId,
        )
    }

    companion object {
        private val ROW =
            RowMapper { rs, _ ->
                CheckoutConversation(
                    rs.getString("accommodation_id"),
                    rs.getString("reservation_id"),
                    rs.getTimestamp("requested_at").toInstant(),
                    rs.getString("channel_id"),
                    rs.getString("receptionist_staff_id"),
                )
            }
    }
}
