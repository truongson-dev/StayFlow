package com.diid.stayflow.notification.adapter.outbound.persistence

import com.diid.stayflow.notification.domain.model.AdminNotification
import com.diid.stayflow.notification.domain.port.outbound.AdminNotificationRepository
import com.diid.stayflow.notification.domain.port.outbound.NotificationPosition
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

class JdbcAdminNotificationRepository(
    private val jdbc: JdbcTemplate,
) : AdminNotificationRepository {
    override fun enqueue(notification: AdminNotification) =
        jdbc.update(
            """insert into admin_notifications(id,admin_id,event_id,kind,title,body,ticket_id,accommodation_id,params,created_at,subscription_request_id)
 values(?,?,?,?,?,?,?,?,cast(? as jsonb),?,?) on conflict(event_id,admin_id) do nothing""",
            notification.id,
            notification.adminId,
            notification.eventId,
            notification.kind,
            notification.title,
            notification.body,
            notification.ticketId,
            notification.accommodationId,
            NotificationParamsJson.write(notification.params),
            Timestamp.from(notification.createdAt),
            notification.subscriptionRequestId,
        ) > 0

    override fun page(
        adminId: String,
        unreadOnly: Boolean,
        before: NotificationPosition?,
        limit: Int,
    ): List<AdminNotification> {
        val args = mutableListOf<Any>(adminId)
        val sql = StringBuilder("select * from admin_notifications where admin_id=?")
        if (unreadOnly) sql.append(" and read_at is null")
        if (before != null) {
            sql.append(" and (created_at,id)<(?,?)")
            args.add(Timestamp.from(before.createdAt))
            args.add(before.id)
        }
        sql.append(" order by created_at desc,id desc limit ?")
        args.add(limit)
        return jdbc.query(sql.toString(), { r, _ ->
            AdminNotification.rehydrate(
                r.getString("id"),
                r.getString("admin_id"),
                r.getString("event_id"),
                r.getString("kind"),
                r.getString("title"),
                r.getString("body"),
                r.getString("ticket_id"),
                r.getString("accommodation_id"),
                r.getTimestamp("created_at").toInstant(),
                r.getTimestamp("read_at")?.toInstant(),
                NotificationParamsJson.read(r.getString("params")),
                r.getString("subscription_request_id"),
            )
        }, *args.toTypedArray())
    }

    override fun unreadCount(adminId: String) =
        jdbc.queryForObject(
            "select count(*) from admin_notifications where admin_id=? and read_at is null",
            Long::class.java,
            adminId,
        ) ?: 0L

    override fun markRead(
        adminId: String,
        id: String,
        at: Instant,
    ) = jdbc.update(
        "update admin_notifications set read_at=coalesce(read_at,?) where id=? and admin_id=?",
        Timestamp.from(at),
        id,
        adminId,
    ) > 0

    override fun markAllRead(
        adminId: String,
        at: Instant,
    ) = jdbc.update(
        "update admin_notifications set read_at=? where admin_id=? and read_at is null",
        Timestamp.from(at),
        adminId,
    )
}
