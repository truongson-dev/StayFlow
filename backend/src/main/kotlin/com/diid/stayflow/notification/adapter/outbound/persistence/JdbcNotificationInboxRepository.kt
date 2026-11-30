package com.diid.stayflow.notification.adapter.outbound.persistence

import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.NotificationPushStatus
import com.diid.stayflow.notification.domain.port.outbound.NotificationInboxRepository
import com.diid.stayflow.notification.domain.port.outbound.NotificationPosition
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

class JdbcNotificationInboxRepository(
    private val jdbc: JdbcTemplate,
    audience: NotificationAudience = NotificationAudience.STAFF,
) : NotificationInboxRepository {
    private val t = NotificationTables.of(audience)

    override fun page(
        recipientId: String,
        accommodationId: String,
        unreadOnly: Boolean,
        before: NotificationPosition?,
        limit: Int,
        excludeKinds: Set<String>,
    ): List<Notification> {
        val args = mutableListOf<Any>(recipientId, accommodationId)
        val sql = StringBuilder("select ${t.columns} from ${t.notifications} where ${t.recipient}=? and accommodation_id=? and ${t.listed}")
        if (unreadOnly) sql.append(" and read_at is null")
        sql.append(excluding(excludeKinds, args))
        if (before != null) {
            sql.append(" and (created_at,id)<(?,?)")
            args.add(Timestamp.from(before.createdAt))
            args.add(before.id)
        }
        sql.append(" order by created_at desc,id desc limit ?")
        args.add(limit)
        return jdbc.query(sql.toString(), { r, _ ->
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
        }, *args.toTypedArray())
    }

    override fun unreadCount(
        recipientId: String,
        accommodationId: String,
        excludeKinds: Set<String>,
    ): Long {
        val args = mutableListOf<Any>(recipientId, accommodationId)
        val sql =
            "select count(*) from ${t.notifications} where ${t.recipient}=? and accommodation_id=? and read_at is null and ${t.listed}" +
                excluding(excludeKinds, args)
        return jdbc.queryForObject(sql, Long::class.java, *args.toTypedArray()) ?: 0L
    }

    override fun markRead(
        recipientId: String,
        accommodationId: String,
        id: String,
        at: Instant,
    ) = jdbc.update(
        "update ${t.notifications} set read_at=coalesce(read_at,?) where id=? and ${t.recipient}=? and accommodation_id=? and ${t.listed}",
        Timestamp.from(at),
        id,
        recipientId,
        accommodationId,
    ) > 0

    override fun markAllRead(
        recipientId: String,
        accommodationId: String,
        at: Instant,
        excludeKinds: Set<String>,
    ): Int {
        val args = mutableListOf<Any>(Timestamp.from(at), recipientId, accommodationId)
        val sql =
            "update ${t.notifications} set read_at=? where ${t.recipient}=? and accommodation_id=? and read_at is null and ${t.listed}" +
                excluding(excludeKinds, args)
        return jdbc.update(sql, *args.toTypedArray())
    }

    /** One bound placeholder per kind; the services accept known kinds only. */
    private fun excluding(
        kinds: Set<String>,
        args: MutableList<Any>,
    ): String {
        if (kinds.isEmpty()) return ""
        args.addAll(kinds.sorted())
        return " and kind not in (" + kinds.joinToString(",") { "?" } + ")"
    }

    override fun markChannelRead(
        recipientId: String,
        accommodationId: String,
        channelId: String,
        at: Instant,
    ): Int {
        // An Owner inbox carries no channel source.
        if (t.audience == NotificationAudience.OWNER) return 0
        return jdbc.update(
            "update ${t.notifications} set read_at=? where ${t.recipient}=? and accommodation_id=? and channel_id=? " +
                "and kind='CHANNEL_MESSAGE' and read_at is null",
            Timestamp.from(at),
            recipientId,
            accommodationId,
            channelId,
        )
    }

    override fun withdraw(
        accommodationId: String,
        kind: String,
        param: String,
        value: String,
        at: Instant,
    ): List<String> {
        // Booking's hand-overs reach staff only; an Owner inbox has none.
        if (t.audience == NotificationAudience.OWNER) return emptyList()
        return jdbc.query(
            "update ${t.notifications} set read_at=coalesce(read_at,?), " +
                "push_status=case when push_status='PENDING' then 'CANCELLED' else push_status end " +
                "where accommodation_id=? and kind=? and params->>?=? and (read_at is null or push_status='PENDING') " +
                "returning ${t.recipient}",
            { row, _ -> row.getString(t.recipient) },
            Timestamp.from(at),
            accommodationId,
            kind,
            param,
            value,
        )
    }

    override fun relocateTask(
        accommodationId: String,
        requestId: String,
        roomCode: String?,
    ): Set<String> {
        // Only staff receive task notifications; an Owner inbox has no task source.
        if (t.audience == NotificationAudience.OWNER) return emptySet()
        return jdbc
            .query(
                "update ${t.notifications} set params=case when ?::text is null then coalesce(params,'{}'::jsonb)-'roomCode' " +
                    "else coalesce(params,'{}'::jsonb)||jsonb_build_object('roomCode',?::text) end " +
                    "where accommodation_id=? and request_id=? and params->>'roomCode' is distinct from ?::text returning ${t.recipient}",
                { row, _ -> row.getString(t.recipient) },
                roomCode,
                roomCode,
                accommodationId,
                requestId,
                roomCode,
            ).toSet()
    }

    override fun resolveTask(
        accommodationId: String,
        requestId: String,
        kinds: Set<String>,
        at: Instant,
    ): Set<String> {
        // Only staff receive task notifications; an Owner inbox has no task source.
        if (t.audience == NotificationAudience.OWNER || kinds.isEmpty()) return emptySet()
        val sorted = kinds.sorted()
        return jdbc
            .query(
                "update ${t.notifications} set read_at=? where accommodation_id=? and request_id=? and read_at is null " +
                    "and kind in (${sorted.joinToString(",") { "?" }}) returning ${t.recipient}",
                { row, _ -> row.getString(t.recipient) },
                Timestamp.from(at),
                accommodationId,
                requestId,
                *sorted.toTypedArray(),
            ).toSet()
    }
}
