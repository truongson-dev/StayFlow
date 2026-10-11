package com.diid.stayflow.task.domain.model

import com.diid.stayflow.task.domain.exception.conflict
import com.diid.stayflow.task.domain.exception.forbidden
import com.diid.stayflow.task.domain.exception.invalid
import com.diid.stayflow.task.domain.service.TaskSlaPolicy
import com.diid.stayflow.task.domain.service.TaskWorkPolicy
import java.time.Duration
import java.time.Instant

class Task private constructor(
    val id: String,
    val accommodationId: String,
    val roomId: String?,
    val reservationId: String?,
    val category: TaskCategory,
    val content: String,
    val status: TaskStatus,
    val createdByStaffId: String?,
    val origin: String,
    val ownerStaffId: String?,
    val createdAt: Instant,
    val updatedAt: Instant,
    val remindedAt: Instant? = null,
    val escalatedAt: Instant? = null,
    val processLink: TaskProcessLink? = null,
    val roomStatusGeneration: Long? = null,
    val processing: TaskProcessingClock? = null,
    val waitingPauseMillis: Long = 0,
    val deferral: TaskDeferral? = null,
    val inspectionForTaskId: String? = null,
) {
    init {
        if ((origin == "housekeeping_inspection") != (inspectionForTaskId != null) ||
            (
                inspectionForTaskId != null && (
                    inspectionForTaskId.isBlank() || inspectionForTaskId == id ||
                        roomId == null || createdByStaffId == null || category != TaskCategory.HOUSE_KEEPING
                )
            )
        ) {
            invalid("An inspection must identify its cleaning task and the cleaner")
        }
        if (waitingPauseMillis < 0 || (deferral != null && (!stayoverHousekeeping || status !in TaskStatus.OPEN))) {
            invalid("Invalid task deferral")
        }
        if (id.isBlank() || accommodationId.isBlank() || content.isBlank() || content.length > 10000 ||
            (reservationId != null && roomId == null)
        ) {
            invalid("Invalid task")
        }
        val owned = status in setOf(TaskStatus.CLAIMED, TaskStatus.FORCE_ASSIGNED, TaskStatus.COMPLETED)
        // Reception withdraws a request whether or not a housekeeper already holds it.
        val ownerKnown =
            status == TaskStatus.CANCELLED_BY_RECEPTION ||
                (status == TaskStatus.COMPLETED && origin == "checkout_inspection") || owned == (ownerStaffId != null)
        if (processLink != null) {
            val valid =
                when (processLink.kind) {
                    TaskCaseKind.OWN_WORK -> {
                        processLink.caseId == id &&
                            (
                                (createdByStaffId != null && origin == "manual") ||
                                    origin in
                                    setOf(
                                        "checkout_finalized",
                                        "checkout_inspection",
                                        "room_status_changed",
                                        "scheduled_housekeeping",
                                        "housekeeping_inspection",
                                        "housekeeping_rework",
                                    )
                            )
                    }

                    TaskCaseKind.GUEST_REQUEST, TaskCaseKind.CHECKOUT -> {
                        reservationId != null && createdByStaffId == null && origin in PROCESS_ORIGINS
                    }
                }
            if (!valid) invalid("Process case does not match the task origin")
        }
        if (!ownerKnown || ownerStaffId?.isBlank() == true ||
            updatedAt.isBefore(createdAt)
        ) {
            invalid("Task owner or timestamps conflict with its lifecycle")
        }
    }

    val terminal get() = status !in TaskStatus.OPEN
    val inProgress get() = ownerStaffId != null && status in setOf(TaskStatus.CLAIMED, TaskStatus.FORCE_ASSIGNED)
    val requiredRole get() = if (postCleanInspection) "manager" else category.requiredRole
    val guestCreated get() = reservationId != null && createdByStaffId == null && origin == "manual"
    val postCleanInspection get() = inspectionForTaskId != null
    val cleaningRework get() = origin == "housekeeping_rework"
    val scheduledHousekeeping get() = origin == "scheduled_housekeeping"
    val stayoverHousekeeping get() =
        scheduledHousekeeping ||
            ((postCleanInspection || cleaningRework) && reservationId != null && roomStatusGeneration == null)
    val internal get() = createdByStaffId != null && reservationId == null && origin == "manual"

    /** The cleaning Booking raises when a stay is checked out; finishing it makes the room ready to sell. */
    val roomCleaning get() =
        origin in setOf("checkout_finalized", "room_status_changed") ||
            ((postCleanInspection || cleaningRework) && roomStatusGeneration != null)

    /** Waiting SLA excludes time explicitly paused by a cleaning deferral; createdAt remains the immutable creation fact. */
    val waitingSlaAnchor: Instant get() = createdAt.plusMillis(waitingPauseMillis)

    fun defer(
        until: Instant,
        now: Instant,
    ): Task {
        if (!stayoverHousekeeping || terminal) conflict("Only open stayover cleaning can be deferred", "TASK_NOT_DEFERRABLE")
        if (!until.isAfter(now) || until.isAfter(now.plus(Duration.ofDays(1)))) invalid("Defer for at most 24 hours at a time")
        if (deferral != null && !now.isBefore(deferral.until)) return resume(now).defer(until, now)
        return copy(deferral = TaskDeferral(deferral?.startedAt ?: now, until), updatedAt = maxOf(now, updatedAt.plusMillis(1)))
    }

    fun resume(now: Instant): Task {
        val pause = deferral ?: return this
        val duration = pause.elapsed(now)
        return copy(
            deferral = null,
            waitingPauseMillis = Math.addExact(waitingPauseMillis, duration.toMillis()),
            processing = processing?.compensatePause(duration),
            updatedAt = maxOf(now, updatedAt.plusMillis(1)),
        )
    }

    private fun requireNotDeferred() {
        if (deferral != null) conflict("Cleaning is deferred; resume it before working", "TASK_DEFERRED")
    }

    private fun waitingAnchorAt(now: Instant): Instant = waitingSlaAnchor.plus(deferral?.elapsed(now) ?: Duration.ZERO)

    fun requireInternalEdit() {
        if (!internal) forbidden()
        if (terminal) conflict("Task is read-only", "TASK_READ_ONLY")
    }

    fun requireInternalDelete() {
        requireInternalEdit()
        if (ownerStaffId != null) conflict("Only an unowned internal task can be deleted", "TASK_DELETE_OWNED")
    }

    fun editContent(
        value: String,
        expectedUpdatedAt: Instant,
        now: Instant,
    ): Task {
        requireInternalEdit()
        if (updatedAt != expectedUpdatedAt) conflict("Task changed; reload before editing", "TASK_STALE_VERSION")
        return copy(content = value, updatedAt = maxOf(now.truncatedTo(java.time.temporal.ChronoUnit.MICROS), updatedAt.plusNanos(1000)))
    }

    fun claim(
        staffId: String,
        now: Instant,
        sla: TaskSlaPolicy = TaskSlaPolicy(),
        staffRoles: Set<String>,
    ): Task {
        requireNotDeferred()
        if (postCleanInspection && staffId == createdByStaffId) forbidden()
        if (!TaskWorkPolicy.canClaim(this, staffRoles, now, sla)) {
            conflict("Self-claim is closed", "TASK_SELF_CLAIM_CLOSED")
        }
        return copy(
            ownerStaffId = staffId,
            status = TaskStatus.CLAIMED,
            updatedAt = now,
            processing = processing ?: sla.processingClock(now),
        )
    }

    /**
     * A dispatcher sends a task nobody holds to a staff member at any time, as a HotSOS dispatcher does (REQ-03): an
     * emergency cannot wait for the pool's claim window to close.
     */
    fun assign(
        staffId: String,
        now: Instant,
        sla: TaskSlaPolicy = TaskSlaPolicy(),
    ): Task {
        requireNotDeferred()
        if (postCleanInspection && staffId == createdByStaffId) forbidden()
        if (ownerStaffId != null || terminal) conflict("Only an open task nobody holds can be assigned", "TASK_ASSIGNMENT_NOT_OPEN")
        return copy(
            ownerStaffId = staffId,
            status = TaskStatus.FORCE_ASSIGNED,
            updatedAt = now,
            processing = processing ?: sla.processingClock(now),
        )
    }

    /** Assigned while the pool could still claim it: no escalation deadline passed, reception stepped in first. */
    fun dispatchedEarly(
        sla: TaskSlaPolicy,
        now: Instant,
    ) = status == TaskStatus.BROADCASTED && escalatedAt == null && !sla.escalationDue(waitingAnchorAt(now), now)

    /**
     * The holder hands the task back unfinished (or reception takes it back). It rejoins the pool while self-claim is still
     * open, otherwise it waits for reception again; the SLA keeps running from creation.
     */
    fun release(
        now: Instant,
        sla: TaskSlaPolicy = TaskSlaPolicy(),
    ): Task {
        requireInProgress()
        val escalate = escalatedAt != null || sla.escalationDue(waitingAnchorAt(now), now)
        return copy(
            status = if (escalate) TaskStatus.ESCALATED_TO_RECEPTION else TaskStatus.BROADCASTED,
            ownerStaffId = null,
            updatedAt = maxOf(now, updatedAt),
            escalatedAt = escalatedAt ?: now.takeIf { escalate },
        )
    }

    /** Reception hands a held task straight to another staff member. */
    fun reassign(
        staffId: String,
        now: Instant,
    ): Task {
        requireNotDeferred()
        if (postCleanInspection && staffId == createdByStaffId) forbidden()
        requireInProgress()
        if (ownerStaffId == staffId) conflict("Task is already held by this staff member", "TASK_REASSIGN_SAME_STAFF")
        return copy(ownerStaffId = staffId, status = TaskStatus.FORCE_ASSIGNED, updatedAt = maxOf(now, updatedAt))
    }

    private fun requireInProgress() {
        if (!inProgress) {
            conflict("Task is not in progress", "TASK_NOT_IN_PROGRESS")
        }
    }

    /** Only a completed request has a completion for its guest to see. */
    fun requireCompleted() {
        if (status != TaskStatus.COMPLETED) conflict("Only a completed task has a completion to see", "TASK_NOT_COMPLETED")
    }

    fun cancel(now: Instant): Task {
        if (ownerStaffId != null || terminal) conflict("Only an unowned task can be cancelled", "TASK_CANCEL_OWNED")
        return copy(status = TaskStatus.CANCELLED_BY_GUEST, updatedAt = now, deferral = null)
    }

    /** Reception closes an open guest request it settled another way (a guest order it cancelled); the holder stays recorded. */
    fun withdraw(now: Instant): Task {
        if (!guestCreated) forbidden()
        if (terminal) conflict("Task is read-only", "TASK_READ_ONLY")
        return copy(status = TaskStatus.CANCELLED_BY_RECEPTION, updatedAt = maxOf(now, updatedAt), deferral = null)
    }

    /**
     * B73: reception cancels the checkout a system task was raised for (its room inspection); the holder stays recorded.
     */
    fun retract(now: Instant): Task {
        if (guestCreated) forbidden()
        if (terminal) conflict("Task is read-only", "TASK_READ_ONLY")
        return copy(status = TaskStatus.CANCELLED_BY_RECEPTION, updatedAt = maxOf(now, updatedAt), deferral = null)
    }

    /**
     * B39 room move: an open task of the stay follows its guest to [roomId] (OPERA moves a guest's requests with the
     * room move); status, holder and SLA clock stay as they are.
     */
    fun relocate(
        roomId: String,
        now: Instant,
    ): Task {
        if (reservationId == null || terminal) conflict("Only an open task of a stay moves with it")
        return copy(roomId = roomId, updatedAt = maxOf(now, updatedAt))
    }

    fun remind(
        now: Instant,
        sla: TaskSlaPolicy = TaskSlaPolicy(),
    ): Task {
        requireNotDeferred()
        if (ownerStaffId != null || status != TaskStatus.BROADCASTED || remindedAt != null ||
            !sla.reminderDue(waitingAnchorAt(now), now)
        ) {
            conflict("Task reminder is not due")
        }
        return copy(remindedAt = now, updatedAt = now)
    }

    fun escalate(
        now: Instant,
        sla: TaskSlaPolicy = TaskSlaPolicy(),
    ): Task {
        requireNotDeferred()
        if (ownerStaffId != null || status != TaskStatus.BROADCASTED ||
            !sla.escalationDue(waitingAnchorAt(now), now)
        ) {
            conflict("Task escalation is not due")
        }
        return waitingForReception(now)
    }

    /** A waiting task with nobody to offer it to waits for reception from the start, not from its escalation deadline. */
    fun escalateUnstaffed(now: Instant): Task {
        requireNotDeferred()
        if (ownerStaffId != null || status != TaskStatus.BROADCASTED) conflict("Only a waiting task is escalated")
        return waitingForReception(now)
    }

    private fun waitingForReception(now: Instant) = copy(status = TaskStatus.ESCALATED_TO_RECEPTION, escalatedAt = now, updatedAt = now)

    /** Photos, videos and a note are optional extras of a completion; they never decide whether it is allowed. */
    fun complete(
        staffId: String,
        now: Instant,
    ): Task {
        requireCompletion(staffId)
        return copy(status = TaskStatus.COMPLETED, updatedAt = now)
    }

    /** The inspection was performed but did not approve the room; its replacement is recorded separately. */
    fun rejectInspection(
        staffId: String,
        now: Instant,
    ): Task {
        if (!postCleanInspection) invalid("Only post-clean inspection can request rework")
        requireCompletion(staffId)
        return copy(status = TaskStatus.CANCELLED_BY_RECEPTION, updatedAt = now)
    }

    private fun requireCompletion(staffId: String) {
        requireNotDeferred()
        if (postCleanInspection && staffId == createdByStaffId) forbidden()
        if (ownerStaffId != staffId) forbidden()
        if (terminal || status !in setOf(TaskStatus.CLAIMED, TaskStatus.FORCE_ASSIGNED)) {
            conflict("Task is not in progress", "TASK_NOT_IN_PROGRESS")
        }
    }

    fun processingAlert(
        now: Instant,
        escalation: Boolean,
    ): Task {
        requireNotDeferred()
        if (terminal) conflict("Task is read-only", "TASK_READ_ONLY")
        requireInProgress()
        val clock = processing ?: conflict("Work has not started", "TASK_NOT_IN_PROGRESS")
        return copy(processing = if (escalation) clock.escalate(now) else clock.remind(now), updatedAt = maxOf(now, updatedAt))
    }

    private fun copy(
        roomId: String? = this.roomId,
        content: String = this.content,
        status: TaskStatus = this.status,
        ownerStaffId: String? = this.ownerStaffId,
        updatedAt: Instant = this.updatedAt,
        remindedAt: Instant? = this.remindedAt,
        escalatedAt: Instant? = this.escalatedAt,
        processing: TaskProcessingClock? = this.processing,
        waitingPauseMillis: Long = this.waitingPauseMillis,
        deferral: TaskDeferral? = this.deferral,
    ) = Task(
        id,
        accommodationId,
        roomId,
        reservationId,
        category,
        content,
        status,
        createdByStaffId,
        origin,
        ownerStaffId,
        createdAt,
        updatedAt,
        remindedAt,
        escalatedAt,
        processLink,
        roomStatusGeneration,
        processing,
        waitingPauseMillis,
        deferral,
        inspectionForTaskId,
    )

    private fun state() =
        listOf(
            id,
            accommodationId,
            roomId,
            reservationId,
            category,
            content,
            status,
            createdByStaffId,
            origin,
            ownerStaffId,
            createdAt,
            updatedAt,
            remindedAt,
            escalatedAt,
            processLink,
            roomStatusGeneration,
            processing,
            waitingPauseMillis,
            deferral,
            inspectionForTaskId,
        )

    override fun equals(other: Any?) = this === other || (other is Task && state() == other.state())

    override fun hashCode() = state().hashCode()

    companion object {
        const val CHECKOUT_INSPECTION_ORIGIN = "checkout_inspection"

        /** Origins whose tasks may report into a process case: guest requests and checkout inspections. */
        val PROCESS_ORIGINS = setOf("manual", CHECKOUT_INSPECTION_ORIGIN)

        const val MAX_COMPLETION_NOTE = 500

        /** The housekeeper's optional remark on finishing, e.g. damage an inspection found; blank means none. */
        fun completionNote(value: String?): String? =
            value?.trim()?.takeIf(String::isNotEmpty)?.also {
                if (it.length > MAX_COMPLETION_NOTE) invalid("Completion note must not exceed $MAX_COMPLETION_NOTE characters")
            }

        const val MAX_HANDOVER_REASON = 500

        /** Why a held task is released or reassigned; blank means none, and reception must always give one. */
        fun handoverReason(value: String?): String? =
            value?.trim()?.takeIf(String::isNotEmpty)?.also {
                if (it.length > MAX_HANDOVER_REASON) invalid("Reason must not exceed $MAX_HANDOVER_REASON characters")
            }

        /** The completed cleaning is the immutable parent; an independent supervisor performs its inspection. */
        fun inspectAfter(
            cleaning: Task,
            id: String,
            now: Instant,
        ): Task {
            if (cleaning.postCleanInspection || cleaning.status != TaskStatus.COMPLETED ||
                (!cleaning.roomCleaning && !cleaning.scheduledHousekeeping && !cleaning.cleaningRework)
            ) {
                conflict("Only completed cleaning can request inspection")
            }
            if (now.isBefore(cleaning.updatedAt)) invalid("Inspection cannot precede cleaning")
            return create(
                id,
                cleaning.accommodationId,
                requireNotNull(cleaning.roomId),
                cleaning.reservationId,
                TaskCategory.HOUSE_KEEPING,
                "Kiểm tra chất lượng phòng sau dọn.",
                requireNotNull(cleaning.ownerStaffId),
                "housekeeping_inspection",
                now,
                TaskProcessLink.staffTask(id),
                cleaning.roomStatusGeneration,
                cleaning.id,
            )
        }

        /** What the rejected inspection asks to clean again; without a reason it is the whole room. */
        fun reworkContent(reason: String?): String = handoverReason(reason)?.let { "Dọn lại sau kiểm tra: $it" } ?: "Dọn lại phòng"

        fun recleanAfter(
            inspection: Task,
            id: String,
            reason: String?,
            now: Instant,
        ): Task {
            if (!inspection.postCleanInspection || inspection.status != TaskStatus.CANCELLED_BY_RECEPTION ||
                inspection.ownerStaffId == null
            ) {
                conflict("Only a rejected inspection can request cleaning again")
            }
            return create(
                id,
                inspection.accommodationId,
                requireNotNull(inspection.roomId),
                inspection.reservationId,
                TaskCategory.HOUSE_KEEPING,
                reworkContent(reason),
                inspection.ownerStaffId,
                "housekeeping_rework",
                now,
                TaskProcessLink.staffTask(id),
                inspection.roomStatusGeneration,
            )
        }

        fun create(
            id: String,
            accommodationId: String,
            roomId: String?,
            reservationId: String?,
            category: TaskCategory,
            content: String,
            createdByStaffId: String?,
            origin: String,
            now: Instant,
            processLink: TaskProcessLink? = null,
            roomStatusGeneration: Long? = null,
            inspectionForTaskId: String? = null,
        ) = Task(
            id,
            accommodationId,
            roomId,
            reservationId,
            category,
            content,
            TaskStatus.BROADCASTED,
            createdByStaffId,
            origin,
            null,
            now,
            now,
            processLink = processLink,
            roomStatusGeneration = roomStatusGeneration,
            inspectionForTaskId = inspectionForTaskId,
        )

        internal fun rehydrate(
            id: String,
            accommodationId: String,
            roomId: String?,
            reservationId: String?,
            category: TaskCategory,
            content: String,
            status: TaskStatus,
            createdByStaffId: String?,
            origin: String,
            ownerStaffId: String?,
            createdAt: Instant,
            updatedAt: Instant,
            remindedAt: Instant?,
            escalatedAt: Instant?,
            processLink: TaskProcessLink? = null,
            roomStatusGeneration: Long? = null,
            processing: TaskProcessingClock? = null,
            waitingPauseMillis: Long = 0,
            deferral: TaskDeferral? = null,
            inspectionForTaskId: String? = null,
        ) = Task(
            id,
            accommodationId,
            roomId,
            reservationId,
            category,
            content,
            status,
            createdByStaffId,
            origin,
            ownerStaffId,
            createdAt,
            updatedAt,
            remindedAt,
            escalatedAt,
            processLink,
            roomStatusGeneration,
            processing,
            waitingPauseMillis,
            deferral,
            inspectionForTaskId,
        )
    }
}

data class TaskAttachment(
    val id: String,
    val accommodationId: String,
    val taskId: String,
    val staffId: String?,
    val reservationId: String?,
    val purpose: String,
    val filename: String?,
    val mediaType: String,
    val sizeBytes: Long,
    val storageKey: String,
    val uploadedAt: Instant,
) {
    init {
        if (listOfNotNull(staffId, reservationId).size != 1 || sizeBytes <= 0 || purpose !in setOf("request", "evidence") || id.isBlank() ||
            accommodationId.isBlank() ||
            taskId.isBlank() ||
            storageKey.isBlank()
        ) {
            invalid("Invalid task attachment")
        }
    }
}

data class TaskActivity(
    val id: String,
    val accommodationId: String,
    val taskId: String,
    val staffId: String?,
    val reservationId: String?,
    val action: String,
    val details: Map<String, String>,
    val occurredAt: Instant,
    val routingReason: TaskRoutingReason? = null,
    val routingThresholdMinutes: Int? = null,
) {
    init {
        if (listOfNotNull(staffId, reservationId).size > 1 || id.isBlank() || accommodationId.isBlank() || taskId.isBlank() ||
            action.isBlank()
        ) {
            invalid("Invalid task activity")
        }
    }
}

enum class TaskStatus(
    val code: String,
) {
    BROADCASTED("broadcasted"),
    CLAIMED("claimed"),
    ESCALATED_TO_RECEPTION("escalated_to_reception"),
    FORCE_ASSIGNED("force_assigned"),
    COMPLETED("completed"),
    CANCELLED_BY_GUEST("cancelled_by_guest"),
    CANCELLED_BY_RECEPTION("cancelled_by_reception"),
    ;

    companion object {
        fun parse(code: String) = entries.firstOrNull { it.code == code } ?: invalid("Invalid task status")

        /** Every status still waiting for someone: neither completed nor cancelled. */
        val OPEN = setOf(BROADCASTED, CLAIMED, ESCALATED_TO_RECEPTION, FORCE_ASSIGNED)

        /** A list filter: one status code, or `open` for every [OPEN] status (R5-26: the desk's default work list). */
        fun parseFilter(code: String): Set<TaskStatus> = if (code == "open") OPEN else setOf(parse(code))
    }
}

/** [urgent]: the dispatchers on duty hear of the task the moment it is raised, not after the escalation deadline (REQ-03). */
enum class TaskCategory(
    val code: String,
    val requiredRole: String,
    val urgent: Boolean = false,
) {
    HOUSE_KEEPING("house-keeping", "housekeeper"),
    SUPPLIES("supplies", "housekeeper"),
    SERVING("serving", "housekeeper"),
    MAINTENANCE("maintenance", "housekeeper"),
    COMPLAINT("complaint", "housekeeper"),
    EMERGENCY("emergency", "housekeeper", urgent = true),
    OTHER("other", "housekeeper"),
    ;

    companion object {
        fun parse(code: String) = entries.firstOrNull { it.code == code } ?: invalid("Invalid task category")
    }
}
