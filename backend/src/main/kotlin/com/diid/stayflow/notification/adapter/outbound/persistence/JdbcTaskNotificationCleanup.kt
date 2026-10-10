package com.diid.stayflow.notification.adapter.outbound.persistence

import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.port.outbound.TaskNotificationCleanup
import org.springframework.jdbc.core.JdbcTemplate

class JdbcTaskNotificationCleanup(
    private val jdbc: JdbcTemplate,
) : TaskNotificationCleanup {
    private val tables = NotificationTables.of(NotificationAudience.STAFF)

    /**
     * Deliveries restrict their notification's delete, so they go first. Locking the task's notifications keeps a
     * dispatcher from recording a send outcome between the two deletes.
     */
    override fun delete(
        accommodationId: String,
        requestId: String,
    ): Set<String> {
        val task = "accommodation_id=? and request_id=?"
        jdbc.query("select id from ${tables.notifications} where $task order by id for update", { _, _ -> }, accommodationId, requestId)
        jdbc.update(
            "delete from ${tables.deliveries} where notification_id in (select id from ${tables.notifications} where $task)",
            accommodationId,
            requestId,
        )
        return jdbc
            .query(
                "delete from ${tables.notifications} where $task returning ${tables.recipient}",
                { row, _ -> row.getString(tables.recipient) },
                accommodationId,
                requestId,
            ).toSet()
    }
}
