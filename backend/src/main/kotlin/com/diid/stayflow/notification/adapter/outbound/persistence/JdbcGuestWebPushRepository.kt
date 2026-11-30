package com.diid.stayflow.notification.adapter.outbound.persistence

import com.diid.stayflow.notification.domain.model.GuestWebPushDelivery
import com.diid.stayflow.notification.domain.model.GuestWebPushDevice
import com.diid.stayflow.notification.domain.port.outbound.GuestWebPushRepository
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant

/** All writes run in the caller's transaction. Lock devices before their deliveries. */
class JdbcGuestWebPushRepository(
    private val jdbc: JdbcTemplate,
) : GuestWebPushRepository {
    override fun device(
        sessionId: String,
        lock: Boolean,
    ): GuestWebPushDevice? =
        jdbc
            .query(
                "select * from notification_guest_web_push_devices where session_id=?" + if (lock) " for update" else "",
                { row, _ -> device(row) },
                sessionId,
            ).firstOrNull()

    override fun saveDevice(device: GuestWebPushDevice) {
        // Registration can move an endpoint between sessions. Serialize registrations before locking
        // either row so two endpoint swaps cannot deadlock or leave an endpoint on two sessions.
        jdbc.queryForList("select pg_advisory_xact_lock(hashtext('notification_guest_web_push_registration'))")
        val previous =
            jdbc.query(
                "select * from notification_guest_web_push_devices where session_id=? or endpoint_hash=? order by session_id for update",
                { row, _ -> device(row) },
                device.sessionId,
                device.endpointHash,
            )
        previous.forEach { old ->
            if (old.sessionId != device.sessionId || old.endpointHash != device.endpointHash ||
                old.accommodationId != device.accommodationId || old.reservationId != device.reservationId
            ) {
                cancelPending(old.sessionId)
                jdbc.update("delete from notification_guest_web_push_acknowledgements where session_id=?", old.sessionId)
            }
            if (old.sessionId != device.sessionId) {
                jdbc.update("delete from notification_guest_web_push_devices where session_id=?", old.sessionId)
            }
        }
        jdbc.update(
            """insert into notification_guest_web_push_devices
                (session_id,accommodation_id,reservation_id,endpoint_hash,sealed_subscription,language)
                values(?,?,?,?,?,?) on conflict(session_id) do update set
                accommodation_id=excluded.accommodation_id,reservation_id=excluded.reservation_id,
                endpoint_hash=excluded.endpoint_hash,sealed_subscription=excluded.sealed_subscription,language=excluded.language""",
            device.sessionId,
            device.accommodationId,
            device.reservationId,
            device.endpointHash,
            device.sealedSubscription,
            device.language,
        )
    }

    override fun removeDevice(sessionId: String) {
        device(sessionId, true) ?: return
        cancelPending(sessionId)
        jdbc.update("delete from notification_guest_web_push_acknowledgements where session_id=?", sessionId)
        jdbc.update("delete from notification_guest_web_push_devices where session_id=?", sessionId)
    }

    override fun devices(
        accommodationId: String,
        reservationId: String,
    ): List<GuestWebPushDevice> =
        jdbc.query(
            "select * from notification_guest_web_push_devices where accommodation_id=? and reservation_id=? order by session_id",
            { row, _ -> device(row) },
            accommodationId,
            reservationId,
        )

    override fun enqueue(delivery: GuestWebPushDelivery) {
        val device = device(delivery.sessionId, true) ?: return
        if (device.accommodationId != delivery.accommodationId || device.reservationId != delivery.reservationId) return
        jdbc.update(
            """insert into notification_guest_web_push_deliveries
                (id,session_id,accommodation_id,reservation_id,channel_id,message_id,created_at,not_before,expires_at,attempts,status)
                select ?,?,?,?,?,?,?,?,?,?,? where not exists
                (select 1 from notification_guest_web_push_acknowledgements where session_id=? and message_id=? and expires_at>?)
                on conflict(message_id,session_id) do nothing""",
            delivery.id,
            delivery.sessionId,
            delivery.accommodationId,
            delivery.reservationId,
            delivery.channelId,
            delivery.messageId,
            Timestamp.from(delivery.createdAt),
            Timestamp.from(delivery.notBefore),
            Timestamp.from(delivery.expiresAt),
            delivery.attempts,
            delivery.status,
            delivery.sessionId,
            delivery.messageId,
            Timestamp.from(delivery.createdAt),
        )
    }

    override fun dueIds(
        now: Instant,
        limit: Int,
    ): List<String> =
        jdbc
            .queryForList(
                "select id from notification_guest_web_push_deliveries where status='PENDING' and not_before<=? order by not_before,id limit ?",
                String::class.java,
                Timestamp.from(now),
                limit,
            ).map { requireNotNull(it) }

    override fun delivery(
        id: String,
        lock: Boolean,
    ): GuestWebPushDelivery? =
        jdbc
            .query(
                "select * from notification_guest_web_push_deliveries where id=?" + if (lock) " for update skip locked" else "",
                { row, _ -> delivery(row) },
                id,
            ).firstOrNull()

    override fun finish(
        id: String,
        status: String,
    ) {
        jdbc.update("update notification_guest_web_push_deliveries set status=? where id=? and status='PENDING'", status, id)
    }

    override fun retry(
        id: String,
        notBefore: Instant,
    ) {
        jdbc.update(
            "update notification_guest_web_push_deliveries set attempts=attempts+1,not_before=? where id=? and status='PENDING'",
            Timestamp.from(notBefore),
            id,
        )
    }

    override fun acknowledge(
        sessionId: String,
        messageIds: Set<String>,
        now: Instant,
    ) {
        device(sessionId, true) ?: return
        messageIds.forEach { messageId ->
            jdbc.update(
                """insert into notification_guest_web_push_acknowledgements(session_id,message_id,expires_at) values(?,?,?)
                    on conflict(session_id,message_id) do update set expires_at=greatest(notification_guest_web_push_acknowledgements.expires_at,excluded.expires_at)""",
                sessionId,
                messageId,
                Timestamp.from(now.plusSeconds(300)),
            )
            jdbc.update(
                "update notification_guest_web_push_deliveries set status='ACKNOWLEDGED' where session_id=? and message_id=? and status='PENDING'",
                sessionId,
                messageId,
            )
        }
    }

    override fun prune(now: Instant) {
        // Pending expired work is first handled by the dispatcher; pruning never silently drops it.
        jdbc.update(
            "delete from notification_guest_web_push_deliveries where status<>'PENDING' and expires_at<?",
            Timestamp.from(now.minusSeconds(86400)),
        )
        jdbc.update("delete from notification_guest_web_push_acknowledgements where expires_at<=?", Timestamp.from(now))
    }

    private fun cancelPending(sessionId: String) {
        jdbc.update(
            "update notification_guest_web_push_deliveries set status='CANCELLED' where session_id=? and status='PENDING'",
            sessionId,
        )
    }

    private fun device(row: ResultSet) =
        GuestWebPushDevice(
            row.getString("session_id"),
            row.getString("accommodation_id"),
            row.getString("reservation_id"),
            row.getString("endpoint_hash"),
            row.getString("sealed_subscription"),
            row.getString("language"),
        )

    private fun delivery(row: ResultSet) =
        GuestWebPushDelivery(
            row.getString("id"),
            row.getString("session_id"),
            row.getString("accommodation_id"),
            row.getString("reservation_id"),
            row.getString("channel_id"),
            row.getString("message_id"),
            row.getTimestamp("created_at").toInstant(),
            row.getTimestamp("not_before").toInstant(),
            row.getTimestamp("expires_at").toInstant(),
            row.getInt("attempts"),
            row.getString("status"),
        )
}
