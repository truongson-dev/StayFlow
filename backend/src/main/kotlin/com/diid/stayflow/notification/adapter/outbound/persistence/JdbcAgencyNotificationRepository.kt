package com.diid.stayflow.notification.adapter.outbound.persistence

import com.diid.stayflow.notification.domain.model.AgencyNotification
import com.diid.stayflow.notification.domain.model.AgencyNotificationScope
import com.diid.stayflow.notification.domain.port.outbound.AgencyNotificationRepository
import com.diid.stayflow.notification.domain.port.outbound.NotificationPosition
import org.springframework.jdbc.core.JdbcTemplate
import java.sql.Timestamp
import java.time.Instant

class JdbcAgencyNotificationRepository(
    private val jdbc: JdbcTemplate,
) : AgencyNotificationRepository {
    override fun enqueue(notification: AgencyNotification) =
        jdbc.update(
            """insert into agency_notifications(id,agency_id,event_id,kind,title,body,target_id,accommodation_id,params,created_at,membership_id)
 values(?,?,?,?,?,?,?,?,cast(? as jsonb),?,?) on conflict(event_id,agency_id) do nothing""",
            notification.id,
            notification.agencyId,
            notification.eventId,
            notification.kind,
            notification.title,
            notification.body,
            notification.targetId,
            notification.accommodationId,
            NotificationParamsJson.write(notification.params),
            Timestamp.from(notification.createdAt),
            notification.membershipId,
        ) > 0

    override fun page(
        scope: AgencyNotificationScope,
        unreadOnly: Boolean,
        before: NotificationPosition?,
        limit: Int,
    ): List<AgencyNotification> {
        val (predicate, args) = visible(scope)
        val sql = StringBuilder("select * from agency_notifications where $predicate")
        if (unreadOnly) sql.append(" and read_at is null")
        if (before != null) {
            sql.append(" and (created_at,id)<(?,?)")
            args.add(Timestamp.from(before.createdAt))
            args.add(before.id)
        }
        sql.append(" order by created_at desc,id desc limit ?")
        args.add(limit)
        return jdbc.query(sql.toString(), { r, _ ->
            AgencyNotification.rehydrate(
                r.getString("id"),
                r.getString("agency_id"),
                r.getString("event_id"),
                r.getString("kind"),
                r.getString("title"),
                r.getString("body"),
                r.getString("target_id"),
                r.getString("accommodation_id"),
                r.getTimestamp("created_at").toInstant(),
                r.getTimestamp("read_at")?.toInstant(),
                NotificationParamsJson.read(r.getString("params")),
                r.getString("membership_id"),
            )
        }, *args.toTypedArray())
    }

    override fun unreadCount(scope: AgencyNotificationScope): Long {
        val (predicate, args) = visible(scope)
        return jdbc.queryForObject(
            "select count(*) from agency_notifications where $predicate and read_at is null",
            Long::class.java,
            *args.toTypedArray(),
        ) ?: 0L
    }

    override fun markRead(
        scope: AgencyNotificationScope,
        id: String,
        at: Instant,
    ): Boolean {
        val (predicate, args) = visible(scope)
        return jdbc.update(
            "update agency_notifications set read_at=coalesce(read_at,?) where id=? and $predicate",
            Timestamp.from(at),
            id,
            *args.toTypedArray(),
        ) > 0
    }

    override fun markAllRead(
        scope: AgencyNotificationScope,
        at: Instant,
    ): Int {
        val (predicate, args) = visible(scope)
        return jdbc.update(
            "update agency_notifications set read_at=? where $predicate and read_at is null",
            Timestamp.from(at),
            *args.toTypedArray(),
        )
    }

    /** Own Agency tickets and client-transfer summaries remain visible; hotel/trial previews follow current grants. */
    private fun visible(scope: AgencyNotificationScope): Pair<String, MutableList<Any>> {
        if (scope.membershipId == null) return "false" to mutableListOf()
        val args = mutableListOf<Any>(scope.agencyId, scope.membershipId)
        val hotel =
            if (scope.accommodationIds.isEmpty()) {
                "accommodation_id is null"
            } else {
                args.addAll(scope.accommodationIds.sorted())
                "(accommodation_id is null or accommodation_id in (${scope.accommodationIds.joinToString(",") { "?" }}))"
            }
        args.add(AgencyNotification.TRIAL_REQUEST_SUBMITTED)
        args.add(AgencyNotification.TRIAL_REQUEST_RELEASED)
        val trial =
            if (scope.trialRequestIds.isEmpty()) {
                " and kind not in (?,?)"
            } else {
                args.add(NotificationParamsJson.stringArray(scope.trialRequestIds))
                " and (kind not in (?,?) or target_id in (select jsonb_array_elements_text(cast(? as jsonb))))"
            }
        args.add(AgencyNotification.SUBSCRIPTION_REQUEST_SUBMITTED)
        val request =
            if (scope.subscriptionRequestIds.isEmpty()) {
                " and kind <> ?"
            } else {
                args.add(NotificationParamsJson.stringArray(scope.subscriptionRequestIds))
                " and (kind <> ? or target_id in (select jsonb_array_elements_text(cast(? as jsonb))))"
            }
        return "agency_id=? and membership_id=? and $hotel$trial$request" to args
    }
}
