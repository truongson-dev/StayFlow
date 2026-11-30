package com.diid.stayflow.task.application.port.outbound

import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskAccommodation
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.model.TaskProcessLink
import com.diid.stayflow.task.domain.model.TaskReservation
import com.diid.stayflow.task.domain.model.TaskRoom
import com.diid.stayflow.task.domain.model.TaskStaff
import com.diid.stayflow.task.domain.model.TaskStaffAccess
import com.diid.stayflow.task.domain.service.TaskMediaAcceptance
import java.io.InputStream
import java.time.Instant

fun interface TaskIdentity {
    fun current(): TaskActor
}

interface TaskAuthorization {
    fun require(
        actor: TaskActor,
        scope: String,
        permission: String,
    ) {
        if (!allowed(actor, scope, permission)) {
            com.diid.stayflow.task.domain.exception
                .forbidden()
        }
    }

    fun allowed(
        actor: TaskActor,
        scope: String,
        permission: String,
    ): Boolean

    fun access(
        scope: String,
        staffIds: Set<String>,
    ): Map<String, TaskStaffAccess>
}

interface TaskStaffDirectory {
    fun allActive(scope: String): List<TaskStaff>

    fun onDuty(
        scope: String,
        now: Instant,
    ): List<TaskStaff>

    fun active(
        scope: String,
        id: String,
    ): Boolean

    /** The profile name of staff member [id] of [scope], null when Staff does not know them. */
    fun name(
        scope: String,
        id: String,
    ): String?
}

/**
 * The guest a stay's tasks are for, as the desk names them: the profile name of the booker of the booking holding each
 * stay ([reservationIds]). Read at display time, so Task never keeps a copy of a guest's name; stays without a booking
 * or a named booker are absent.
 */
fun interface TaskGuestNames {
    fun of(
        scope: String,
        reservationIds: Set<String>,
    ): Map<String, String>
}

interface TaskProperty {
    fun accommodation(scope: String): TaskAccommodation?

    fun room(
        scope: String,
        id: String,
    ): TaskRoom?
}

fun interface TaskReservationAccess {
    fun read(id: String): TaskReservation?
}

interface TaskUnitOfWork {
    fun <T> execute(block: () -> T): T

    fun afterRollback(block: () -> Unit)

    fun afterCommit(block: () -> Unit)
}

interface TaskChannels {
    fun ensure(
        scope: String,
        taskId: String,
        name: String,
    )

    fun archive(
        scope: String,
        taskId: String,
    )
}

interface TaskNotifications {
    fun enqueue(
        scope: String,
        taskId: String,
        eventId: String,
        eventType: String,
        staffIds: Set<String>,
        payload: Map<String, String>,
        expiresAt: Instant,
    )

    /**
     * Stops the task's pending pushes and resolves its offers for every recipient; with [kinds] only those kinds, as when
     * a newer offer of the task supersedes the earlier ones.
     */
    fun cancel(
        scope: String,
        taskId: String,
        kinds: Set<String> = emptySet(),
    )

    /**
     * The task is over (completed, cancelled or withdrawn): its pending pushes stop and every notice of it, the
     * hand-over and return notices included, is read for every recipient, since nobody can act on it any more.
     */
    fun finished(
        scope: String,
        taskId: String,
    )

    /** The task moved to the room [roomCode] (B39): every notice of it names that room from now on, without a new push. */
    fun relocated(
        scope: String,
        taskId: String,
        roomCode: String?,
    )

    /** Warns a holder their shift ends at [endsAt] with [heldTaskCount] tasks unfinished; one [eventId] pushes once. */
    fun shiftEnding(
        scope: String,
        staffId: String,
        eventId: String,
        endsAt: Instant,
        heldTaskCount: Int,
    )
}

data class TaskStoredMedia(
    val storageKey: String,
    val mediaType: String,
    val sizeBytes: Long,
)

interface TaskMediaStorage {
    /** Stream at most acceptance.maxBytes; verify content before returning actual metadata. */
    fun store(
        input: InputStream,
        acceptance: TaskMediaAcceptance,
    ): TaskStoredMedia

    fun open(key: String): InputStream

    fun exists(key: String): Boolean

    fun delete(key: String)
}

fun interface TaskDeadlineFailures {
    fun report(
        taskId: String,
        failure: Exception,
    )
}

/** [subjectId] is the task or, for a shift-ending warning, the staff member the sweep failed on. */
fun interface TaskHolderFailures {
    fun report(
        subjectId: String,
        failure: Exception,
    )
}

fun interface TaskNotificationRemoval {
    fun remove(
        scope: String,
        taskId: String,
    )
}

enum class TaskProcessStep {
    SUBMITTED,
    REMINDED,
    ESCALATED,
    PROCESSING_REMINDED,
    PROCESSING_OVERDUE,
    CLAIMED,
    ASSIGNED,

    /** A dispatcher assigned the task before its escalation deadline (REQ-03). */
    DISPATCHED,
    COMPLETED,
    CANCELLED,
    WITHDRAWN,
    RELEASED,
    REASSIGNED,
    DEFERRED,
    RESUMED,

    /** The stay ended (its checkout was finalized) with the task still open; the system withdraws it, with no actor. */
    STAY_ENDED,

    /** The guest saw that their completed request is done; nothing of the task changes. */
    COMPLETION_SEEN,
}

/**
 * Records a task transition into its process case inside the task transaction; a rejected step rolls the transition back.
 * [previousStaffId] is who held the task before a release or reassignment; [at] is when the fact happened.
 */
fun interface TaskProcessCapture {
    fun record(
        task: Task,
        link: TaskProcessLink,
        step: TaskProcessStep,
        actorId: String?,
        staffId: String?,
        previousStaffId: String?,
        at: Instant,
    )
}

/**
 * A guest order rides on the guest request task that delivers it, inside the task transaction: completing the task
 * serves the order, the guest cancelling it or reception closing it releases the order. Tasks without an order are
 * left alone.
 */
interface TaskOrders {
    /** [cashCollected] is the housekeeper's answer for a cash order; inventory asks for it when it is missing. */
    fun delivered(
        task: Task,
        staffId: String,
        cashCollected: Boolean?,
    )

    fun cancelled(task: Task)

    /** Reception [staffId] closed the request; the order is cancelled with the same [reason]. */
    fun withdrawn(
        task: Task,
        staffId: String,
        reason: String,
    )
}

/** Property owns room status; a finished checkout cleaning turns a DIRTY room READY, any other status stays. */
interface TaskRooms {
    /** Acquire scope and room before a cleaning task lock, matching manual room operations. */
    fun lock(
        accommodationId: String,
        roomId: String,
    )

    fun cleaned(
        accommodationId: String,
        roomId: String,
        expectedGeneration: Long?,
    )
}
