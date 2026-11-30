package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.outbound.TaskNotifications
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.service.TaskSlaPolicy
import java.time.Instant

class TaskBroadcast(
    private val access: TaskAccess,
    private val notifications: TaskNotifications,
) {
    /**
     * Offers the task to its pool. A reminder or a re-offer after a release supersedes the earlier offers of the same
     * task, so each recipient holds one live offer per task instead of one per broadcast.
     */
    fun available(
        task: Task,
        sla: TaskSlaPolicy,
        reminder: Boolean = false,
    ) {
        if (task.deferral != null) return
        val staff = access.offerPool(task).map { it.id }.toSet()
        val kind = if (reminder) "TASK_REMINDER" else "TASK_AVAILABLE"
        notifications.cancel(task.accommodationId, task.id, OFFERS)
        notifications.enqueue(
            task.accommodationId,
            task.id,
            event(task, kind),
            kind,
            staff,
            payload(task, "Task available"),
            sla.escalationAt(task.waitingSlaAnchor),
        )
    }

    /** Processing alerts never offer or reassign the work; the current holder remains responsible. */
    fun processing(
        task: Task,
        overdue: Boolean,
    ) {
        if (task.deferral != null) return
        val kind = if (overdue) "TASK_PROCESSING_OVERDUE" else "TASK_PROCESSING_REMINDER"
        val owner = task.ownerStaffId?.takeIf { access.eligible(task, it) }
        val recipients =
            if (overdue || owner == null) {
                access.dispatchers(task.accommodationId).map { it.id }.toSet() + listOfNotNull(owner)
            } else {
                setOf(owner)
            }
        notifications.cancel(task.accommodationId, task.id, setOf("TASK_PROCESSING_REMINDER"))
        notifications.enqueue(
            task.accommodationId,
            task.id,
            event(task, kind),
            kind,
            recipients,
            payload(task, if (overdue) "Task processing overdue" else "Task processing reminder"),
            if (overdue) task.updatedAt.plusSeconds(86400) else requireNotNull(task.processing).deadlineAt,
        )
    }

    /** Every dispatcher on shift (receptionists and managers, REQ-06) learns the task waits for someone to send. */
    fun escalated(task: Task) {
        if (task.deferral != null) return
        notifications.cancel(task.accommodationId, task.id)
        val staff = access.dispatchers(task.accommodationId).map { it.id }.toSet()
        notifications.enqueue(
            task.accommodationId,
            task.id,
            event(task, "TASK_ESCALATED"),
            "TASK_ESCALATED",
            staff,
            payload(task, "Task requires assignment"),
            task.updatedAt.plusSeconds(86400),
        )
    }

    /**
     * An urgent task (an emergency) is also put before the dispatchers on duty the moment it is raised, as the same
     * `TASK_ESCALATED` notice the deadline would send, so reception can dispatch it at once (REQ-03). Whoever raised it
     * already knows. The pool's offers stand: a housekeeper may still claim it first.
     */
    fun urgent(
        task: Task,
        actorId: String,
    ) {
        val staff = access.dispatchers(task.accommodationId).map { it.id }.toSet() - actorId
        notifications.enqueue(
            task.accommodationId,
            task.id,
            event(task, "TASK_ESCALATED"),
            "TASK_ESCALATED",
            staff,
            payload(task, "Task requires assignment"),
            task.updatedAt.plusSeconds(86400),
        )
    }

    /**
     * The pool's pending offers stop once the task has an owner. The owner is told only when someone else handed the
     * task over: a staff member who claims it already knows, and a notice would read like a dispatch from reception.
     */
    fun assigned(
        task: Task,
        actorId: String,
    ) {
        notifications.cancel(task.accommodationId, task.id)
        val owner = requireNotNull(task.ownerStaffId)
        // A handover does not reset the deadline or erase an already raised overdue warning.
        if (task.processing?.escalatedAt != null) processing(task, true)
        if (owner == actorId) return
        notifications.enqueue(
            task.accommodationId,
            task.id,
            event(task, "TASK_ASSIGNED:$owner"),
            "TASK_ASSIGNED",
            setOf(owner),
            payload(task, "Task assigned"),
            task.updatedAt.plusSeconds(86400),
        )
    }

    /** A cleaning deferral ended for held work; the owner remains responsible. */
    fun resumed(task: Task) {
        val owner = requireNotNull(task.ownerStaffId)
        notifications.enqueue(
            task.accommodationId,
            task.id,
            event(task, "TASK_RESUMED"),
            "TASK_RESUMED",
            setOf(owner),
            payload(task, "Cleaning ready to resume"),
            task.updatedAt.plusSeconds(86400),
        )
    }

    /** The dispatchers learn a held task came back unfinished, whatever pool it rejoined. */
    fun released(task: Task) {
        if (task.deferral != null) return
        val staff = access.dispatchers(task.accommodationId).map { it.id }.toSet()
        notifications.enqueue(
            task.accommodationId,
            task.id,
            event(task, "TASK_RELEASED"),
            "TASK_RELEASED",
            staff,
            payload(task, "Task returned"),
            task.updatedAt.plusSeconds(86400),
        )
    }

    /** The dispatchers learn immediately that held work finished; the worker who completed it already knows. */
    fun completed(
        task: Task,
        actorId: String,
    ) {
        notifications.finished(task.accommodationId, task.id)
        val staff = access.dispatchers(task.accommodationId).map { it.id }.toSet() - actorId
        notifications.enqueue(
            task.accommodationId,
            task.id,
            event(task, "TASK_COMPLETED"),
            "TASK_COMPLETED",
            staff,
            payload(task, "Task completed"),
            task.updatedAt.plusSeconds(86400),
        )
    }

    /**
     * A guest wrote on a request nobody holds: the dispatchers on duty get the message itself, one notice per message,
     * resolved once someone takes the request (REQ-04).
     */
    fun guestMessage(
        task: Task,
        messageId: String,
        preview: String,
        now: Instant,
    ) {
        val staff = access.dispatchers(task.accommodationId).map { it.id }.toSet()
        notifications.enqueue(
            task.accommodationId,
            task.id,
            "${task.id}:TASK_GUEST_MESSAGE:$messageId",
            "TASK_GUEST_MESSAGE",
            staff,
            payload(task, "Guest message").plus("body" to preview(preview)),
            // The request may be days old; the notice lives a day from the message.
            now.plusSeconds(86400),
        )
    }

    /**
     * The room number goes with the content so a reader tells apart the identical system tasks of different rooms
     * (the checkout cleaning of 107 and of 208); a task without a room, or whose room Property no longer knows,
     * carries none.
     */
    private fun payload(
        task: Task,
        title: String,
    ): Map<String, String> {
        val roomCode = roomCode(task)
        return mapOf("title" to title, "body" to preview(task.content)) + listOfNotNull(roomCode?.let { "roomCode" to it })
    }

    private fun roomCode(task: Task) = task.roomId?.let { access.roomCode(task.accommodationId, it) }

    /**
     * Inbox rows are unique per event and recipient, so a task that returns to the same state (released, then broadcast
     * again; reassigned back) needs a new event per transition or its push is silently dropped. Retries of one
     * transition keep the same id.
     */
    private fun event(
        task: Task,
        kind: String,
    ) = "${task.id}:$kind:${task.updatedAt.toEpochMilli()}"

    // Bound previews by UTF-8 bytes and code points, leaving room for FCM envelope fields.
    private fun preview(content: String): String {
        val result = StringBuilder()
        var bytes = 0
        val points = content.codePoints().iterator()
        while (points.hasNext()) {
            val point = points.nextInt()
            val text = String(Character.toChars(point))
            val count = text.toByteArray(Charsets.UTF_8).size
            if (bytes + count > 800) break
            result.append(text)
            bytes += count
        }
        return result.toString()
    }

    /** B39: the task followed its stay to another room; its notices name the room it is in now. */
    fun relocated(task: Task) = notifications.relocated(task.accommodationId, task.id, roomCode(task))

    /** A cancelled or withdrawn task closes every notice of it; one that moves on closes only its offers. */
    fun cancel(task: Task) =
        if (task.terminal) {
            notifications.finished(task.accommodationId, task.id)
        } else {
            notifications.cancel(task.accommodationId, task.id)
        }

    private companion object {
        /** The pool offers a newer offer replaces; escalation and hand-over notices are not offers to the pool. */
        val OFFERS = setOf("TASK_AVAILABLE", "TASK_REMINDER")
    }
}
