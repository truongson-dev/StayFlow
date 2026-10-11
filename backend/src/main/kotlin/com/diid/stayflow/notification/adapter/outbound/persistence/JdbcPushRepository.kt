package com.diid.stayflow.notification.adapter.outbound.persistence
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.NotificationPushStatus
import com.diid.stayflow.notification.domain.model.PushDelivery
import com.diid.stayflow.notification.domain.model.PushDeliveryStatus
import com.diid.stayflow.notification.domain.model.PushDevice
import com.diid.stayflow.notification.domain.port.outbound.PushRepository
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant

class JdbcPushRepository(
    private val jdbc: JdbcTemplate,
    audience: NotificationAudience = NotificationAudience.STAFF,
) : PushRepository {
    private val t = NotificationTables.of(audience)
    private val other = NotificationTables.of(NotificationAudience.HOTEL.first { it != audience })

    private fun device(r: ResultSet) =
        PushDevice.rehydrate(
            r.getString("id"),
            r.getString("accommodation_id"),
            r.getString("recipient_id"),
            r.getString("device_id"),
            r.getString("token"),
            r.getBoolean("is_active"),
            r.getTimestamp("created_at").toInstant(),
            r.getTimestamp("updated_at").toInstant(),
            r.getString("language"),
        )

    private fun intent(r: ResultSet) =
        Notification.rehydrate(
            r.getString("id"),
            r.getString("accommodation_id"),
            r.getString("request_id"),
            r.getString("recipient_id"),
            r.getString("event_id"),
            r.getString("kind"),
            r.getString("title"),
            r.getString("body"),
            NotificationPushStatus.valueOf(r.getString("push_status")),
            r.getTimestamp("expires_at").toInstant(),
            r.getTimestamp("next_attempt_at").toInstant(),
            r.getTimestamp("created_at").toInstant(),
            r.getTimestamp("read_at")?.toInstant(),
            r.getString("channel_id"),
            r.getString("message_id"),
            r.getString("process_id"),
            t.audience,
            NotificationParamsJson.read(r.getString("params")),
            r.getString("ticket_id"),
        )

    private fun delivery(r: ResultSet) =
        PushDelivery.rehydrate(
            r.getString("id"),
            r.getString("notification_id"),
            r.getString("device_id"),
            PushDeliveryStatus.valueOf(r.getString("status")),
            r.getInt("attempts"),
            r.getString("provider_message_id"),
            r.getString("error_code"),
            r.getTimestamp("updated_at").toInstant(),
        )

    override fun register(
        device: PushDevice,
        keepLanguage: Boolean,
    ): PushDevice {
        jdbc.queryForList("select pg_advisory_xact_lock(hashtext(?))", device.token)
        // A token can belong to one signed-in identity/device only. Retain the old row for delivery history.
        jdbc.update(
            "update ${t.devices} set token='revoked:' || id,is_active=false,updated_at=? where " +
                "token=? and (${t.recipient}<>? or device_id<>?)",
            Timestamp.from(device.updatedAt),
            device.token,
            device.recipientId,
            device.deviceId,
        )
        jdbc.update(
            "update ${other.devices} set token='revoked:' || id,is_active=false,updated_at=? where token=?",
            Timestamp.from(device.updatedAt),
            device.token,
        )
        jdbc.update(
            """insert into ${t.devices}(id,accommodation_id,${t.recipient},device_id,token,is_active,created_at,updated_at,language) values(?,?,?,?,?,?,?,?,?)
   on conflict(${t.deviceConflict}) do update set token=excluded.token,is_active=true,updated_at=excluded.updated_at,
   language=case when ? then ${t.devices}.language else excluded.language end""",
            device.id,
            device.accommodationId,
            device.recipientId,
            device.deviceId,
            device.token,
            device.active,
            Timestamp.from(device.createdAt),
            Timestamp.from(device.updatedAt),
            device.language,
            keepLanguage,
        )
        return devices(device.recipientId, device.accommodationId).first { it.deviceId == device.deviceId }
    }

    override fun revoke(
        recipientId: String,
        accommodationId: String,
        deviceId: String,
        now: Instant,
    ) {
        jdbc.update(
            "update ${t.devices} set is_active=false,updated_at=? where ${t.recipient}=? and accommodation_id=? and device_id=?",
            Timestamp.from(now),
            recipientId,
            accommodationId,
            deviceId,
        )
    }

    override fun revokeToken(
        id: String,
        now: Instant,
    ) {
        jdbc.update("update ${t.devices} set is_active=false,updated_at=? where id=?", Timestamp.from(now), id)
    }

    override fun devices(
        recipientId: String,
        accommodationId: String,
    ) = jdbc.query(
        "select *,${t.recipient} as recipient_id from ${t.devices} where ${t.recipient}=? and accommodation_id=? and is_active=true",
        { r, _ -> device(r) },
        recipientId,
        accommodationId,
    )

    override fun enqueue(intent: Notification) {
        if (t.audience ==
            NotificationAudience.OWNER
        ) {
            jdbc.update(
                """insert into ${t.notifications}(id,accommodation_id,${t.recipient},event_id,kind,title,body,push_status,expires_at,next_attempt_at,created_at,process_id,ticket_id,params)
 values(?,?,?,?,?,?,?,?,?,?,?,?,?,cast(? as jsonb)) on conflict(event_id,${t.recipient}) do nothing""",
                intent.id,
                intent.accommodationId,
                intent.recipientId,
                intent.eventId,
                intent.kind,
                intent.title,
                intent.body,
                intent.pushStatus.name,
                Timestamp.from(intent.expiresAt),
                Timestamp.from(intent.nextAttemptAt),
                Timestamp.from(intent.createdAt),
                intent.processId,
                intent.ticketId,
                NotificationParamsJson.write(intent.params),
            )
        } else {
            jdbc.update(
                """insert into ${t.notifications}(id,accommodation_id,request_id,${t.recipient},event_id,kind,title,body,push_status,expires_at,next_attempt_at,created_at,channel_id,message_id,process_id,params)
 values(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,cast(? as jsonb)) on conflict(event_id,${t.recipient}) do nothing""",
                intent.id,
                intent.accommodationId,
                intent.requestId,
                intent.recipientId,
                intent.eventId,
                intent.kind,
                intent.title,
                intent.body,
                intent.pushStatus.name,
                Timestamp.from(intent.expiresAt),
                Timestamp.from(intent.nextAttemptAt),
                Timestamp.from(intent.createdAt),
                intent.channelId,
                intent.messageId,
                intent.processId,
                NotificationParamsJson.write(intent.params),
            )
        }
    }

    override fun cancel(
        accommodationId: String,
        requestId: String,
        kinds: Set<String>,
        now: Instant,
    ) {
        if (t.audience == NotificationAudience.OWNER) return // Only staff receive task notifications.
        if (kinds.isEmpty()) {
            jdbc.update(
                "update ${t.notifications} set push_status='CANCELLED' where accommodation_id=? and request_id=? and push_status='PENDING'",
                accommodationId,
                requestId,
            )
        } else {
            kinds.forEach {
                jdbc.update(
                    "update ${t.notifications} set push_status='CANCELLED' where accommodation_id=? and " +
                        "request_id=? and kind=? and push_status='PENDING'",
                    accommodationId,
                    requestId,
                    it,
                )
            }
        }
    }

    override fun due(
        now: Instant,
        limit: Int,
    ) = jdbc
        .queryForList(
            "select id from ${t.notifications} where push_status='PENDING' and next_attempt_at<=? order by next_attempt_at,id limit ?",
            String::class.java,
            Timestamp.from(now),
            limit,
        ).map { requireNotNull(it) }

    override fun intent(
        id: String,
        lock: Boolean,
    ) = jdbc
        .query(
            "select ${t.columns} from ${t.notifications} where id=?" + if (lock) " for update" else "",
            { r, _ -> intent(r) },
            id,
        ).firstOrNull()

    override fun update(intent: Notification) {
        jdbc.update(
            "update ${t.notifications} set push_status=?,next_attempt_at=?,expires_at=? where id=?",
            intent.pushStatus.name,
            Timestamp.from(intent.nextAttemptAt),
            Timestamp.from(intent.expiresAt),
            intent.id,
        )
    }

    override fun deliveries(notificationId: String) =
        jdbc.query("select * from ${t.deliveries} where notification_id=? order by id", { r, _ -> delivery(r) }, notificationId)

    override fun save(delivery: PushDelivery) {
        jdbc.update(
            """insert into ${t.deliveries}(id,notification_id,device_id,status,attempts,provider_message_id,error_code,updated_at) values(?,?,?,?,?,?,?,?)
 on conflict(notification_id,device_id) do update set status=excluded.status,attempts=excluded.attempts,provider_message_id=excluded.provider_message_id,error_code=excluded.error_code,updated_at=excluded.updated_at""",
            delivery.id,
            delivery.notificationId,
            delivery.deviceId,
            delivery.status.name,
            delivery.attempts,
            delivery.providerMessageId,
            delivery.errorCode,
            Timestamp.from(delivery.updatedAt),
        )
    }
}
