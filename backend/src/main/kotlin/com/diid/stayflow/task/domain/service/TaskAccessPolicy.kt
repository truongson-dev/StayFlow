package com.diid.stayflow.task.domain.service

import com.diid.stayflow.task.domain.exception.conflict
import com.diid.stayflow.task.domain.exception.forbidden
import com.diid.stayflow.task.domain.exception.invalid
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskAccommodation
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.model.TaskCategory
import com.diid.stayflow.task.domain.model.TaskReservation
import com.diid.stayflow.task.domain.model.TaskRoom
import com.diid.stayflow.task.domain.model.TaskStaffAccess
import java.time.Instant

/** Task authorization decisions over local facts; transport/context retrieval stays in application. */
class TaskAccessPolicy {
    companion object {
        const val RECEPTION_ROLE = "receptionist"
    }

    fun requireActor(
        actor: TaskActor,
        scope: String,
        accommodation: TaskAccommodation,
        staffActive: Boolean,
    ) {
        if (!accommodation.active) forbidden()
        when (actor.type) {
            "OWNER" -> if (actor.id != accommodation.ownerId || actor.accommodationId != null) forbidden()

            // Membership permits reads outside duty; operational permission checks enforce duty separately.
            "STAFF" -> if (!staffActive || actor.accommodationId != scope) forbidden()

            "GUEST" -> if (actor.accommodationId != scope) forbidden()

            else -> forbidden()
        }
    }

    fun requireGuestReservation(
        actor: TaskActor,
        scope: String,
        reservation: TaskReservation?,
        room: TaskRoom?,
        now: Instant,
    ): TaskReservation {
        if (actor.type != "GUEST" || actor.accommodationId != scope || reservation == null ||
            !now.isBefore(reservation.expiresAt)
        ) {
            forbidden()
        }
        requireRoom(scope, room)
        return reservation
    }

    /** System cleanup remains recordable after suspension; external authoring still requires active resources. */
    fun requireCheckoutRoom(
        scope: String,
        accommodation: TaskAccommodation?,
        room: TaskRoom?,
    ) {
        if (accommodation?.id != scope || room == null || room.accommodationId != scope) forbidden()
    }

    fun requireRoom(
        scope: String,
        room: TaskRoom?,
    ) {
        if (room == null || !room.active || room.accommodationId != scope) forbidden()
    }

    fun requireActive(accommodation: TaskAccommodation?) {
        if (accommodation?.active != true) forbidden()
    }

    fun requirePermission(allowed: Boolean) {
        if (!allowed) forbidden()
    }

    fun requireStaff(actor: TaskActor) {
        if (actor.type != "STAFF") forbidden()
    }

    fun requireGuest(actor: TaskActor) {
        if (actor.type != "GUEST") forbidden()
    }

    fun requireReceptionist(
        actor: TaskActor,
        roles: Set<String>,
        allowed: Boolean,
    ) {
        if (actor.type != "STAFF" || RECEPTION_ROLE !in roles || !allowed) forbidden()
    }

    /** Receptionists and managers take a held task back or hand it to someone else; owners do not dispatch. */
    fun requireDispatcher(
        actor: TaskActor,
        roles: Set<String>,
        allowed: Boolean,
    ) {
        if (actor.type != "STAFF" || roles.none { it == RECEPTION_ROLE || it == "manager" } || !allowed) forbidden()
    }

    fun canMonitor(
        actor: TaskActor,
        roles: Set<String>,
    ) = actor.type == "OWNER" || (actor.type == "STAFF" && roles.any { it == "manager" || it == RECEPTION_ROLE })

    fun poolAvailable(accommodation: TaskAccommodation?) = accommodation?.active == true

    /** A manager must be able to see, claim, review cleaning evidence and finish the inspection. */
    fun canInspect(access: TaskStaffAccess?) =
        access != null && "manager" in access.roles &&
            access.permissions.containsAll(
                setOf("task.task.read", "task.task.claim", "task.task.complete", "task.evidence.read"),
            )

    fun eligible(
        access: TaskStaffAccess?,
        role: String,
        permission: String,
    ) = access != null && role in access.roles && permission in access.permissions

    fun canWork(
        access: TaskStaffAccess?,
        role: String,
        permission: String = "task.task.claim",
    ): Boolean =
        eligible(access, role, permission) && eligible(access, role, "task.task.complete") &&
            (role != "manager" || canInspect(access))

    /** Shared authorization for the capability and claim command; lifecycle remains in TaskWorkPolicy. */
    fun canClaimAccess(
        actor: TaskActor,
        task: Task,
        access: TaskStaffAccess?,
        onDuty: Boolean,
        allowed: Boolean,
    ): Boolean =
        actor.type == "STAFF" && actor.accommodationId == task.accommodationId && onDuty && allowed &&
            "task.task.read" in access?.permissions.orEmpty() &&
            TaskWorkPolicy.roles(task).any { canWork(access, it) } &&
            (!task.postCleanInspection || actor.id != task.createdByStaffId)

    fun canClaim(
        actor: TaskActor,
        task: Task,
        access: TaskStaffAccess?,
        onDuty: Boolean,
        allowed: Boolean,
        now: Instant,
        sla: TaskSlaPolicy,
    ): Boolean =
        canClaimAccess(actor, task, access, onDuty, allowed) &&
            TaskWorkPolicy.canClaim(task, access?.roles.orEmpty(), now, sla)

    /** Whom [requireDispatcher] lets dispatch, so the staff told a task needs dispatching can act on it (REQ-06). */
    fun dispatches(access: TaskStaffAccess?) =
        access != null && access.roles.any { it == RECEPTION_ROLE || it == "manager" } && "task.task.assign" in access.permissions

    fun receivesDispatchAlert(
        access: TaskStaffAccess?,
        onDuty: Boolean,
        includeOffDutyManagers: Boolean,
    ): Boolean = dispatches(access) && (onDuty || (includeOffDutyManagers && "manager" in requireNotNull(access).roles))

    fun requireRead(
        actor: TaskActor,
        task: Task,
        monitor: Boolean,
        eligible: Boolean,
        allowed: Boolean,
    ) {
        if (actor.type == "GUEST") {
            requireGuestTask(actor, task)
            return
        }
        requirePermission(allowed)
        if (!monitor && task.ownerStaffId != actor.id && (task.ownerStaffId != null || !eligible)) forbidden()
    }

    /**
     * How an offer ended is told to everyone who reads the task and to staff of its pool ([offered]: the task's role
     * and the claim permission), who lose the task itself once someone else holds it. Guests never see offers.
     */
    fun requireOfferOutcome(
        actor: TaskActor,
        task: Task,
        monitor: Boolean,
        offered: Boolean,
        allowed: Boolean,
    ) {
        if (actor.type == "GUEST") forbidden()
        requirePermission(allowed)
        if (!monitor && task.ownerStaffId != actor.id && !offered) forbidden()
    }

    fun requireEvidence(
        actor: TaskActor,
        task: Task,
        monitor: Boolean,
        allowed: Boolean,
    ) {
        if (actor.type == "GUEST" || (task.ownerStaffId != actor.id && (!monitor || !allowed))) forbidden()
    }

    fun requireGuestTask(
        actor: TaskActor,
        task: Task,
    ) {
        if (actor.type != "GUEST" || !task.guestCreated ||
            task.reservationId != actor.id
        ) {
            forbidden()
        }
    }

    fun requireUploadPreflight(
        actor: TaskActor,
        purpose: String,
        roles: Set<String>,
        canCreate: Boolean,
        canComplete: Boolean,
    ) {
        when (purpose) {
            "evidence" -> {
                requireStaff(actor)
                requirePermission(canComplete)
            }

            "request" -> {
                if (actor.type != "GUEST") requireReceptionist(actor, roles, canCreate)
            }

            else -> {
                invalid("Invalid attachment purpose")
            }
        }
    }

    fun requireAttachment(
        actor: TaskActor,
        task: Task,
        purpose: String,
    ) {
        if (task.terminal) conflict("Task is read-only", "TASK_READ_ONLY")
        when (purpose) {
            "evidence" -> {
                if (actor.type != "STAFF" || task.ownerStaffId != actor.id) forbidden()
            }

            "request" -> {
                if (actor.type ==
                    "GUEST"
                ) {
                    requireGuestTask(actor, task)
                } else if (actor.type != "STAFF" || task.createdByStaffId != actor.id) {
                    forbidden()
                }
            }

            else -> {
                invalid("Invalid attachment purpose")
            }
        }
    }

    fun eligibleCategories(access: TaskStaffAccess?) =
        TaskCategory.entries
            .filter {
                eligible(access, it.requiredRole, "task.task.claim")
            }.map { it.code }
            .toSet()
}
