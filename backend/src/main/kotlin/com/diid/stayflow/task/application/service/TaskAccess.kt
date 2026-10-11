package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.outbound.TaskAuthorization
import com.diid.stayflow.task.application.port.outbound.TaskIdentity
import com.diid.stayflow.task.application.port.outbound.TaskProperty
import com.diid.stayflow.task.application.port.outbound.TaskReservationAccess
import com.diid.stayflow.task.application.port.outbound.TaskSlaConfiguration
import com.diid.stayflow.task.application.port.outbound.TaskStaffDirectory
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.model.Task
import com.diid.stayflow.task.domain.model.TaskActor
import com.diid.stayflow.task.domain.model.TaskReservation
import com.diid.stayflow.task.domain.model.TaskStaff
import com.diid.stayflow.task.domain.service.TaskAccessPolicy
import com.diid.stayflow.task.domain.service.TaskWorkPolicy
import java.time.Clock

/** Retrieves current facts and delegates every Task access decision to the pure policy. */
class TaskAccess(
    private val identity: TaskIdentity,
    private val authorization: TaskAuthorization,
    private val property: TaskProperty,
    private val reservations: TaskReservationAccess,
    private val directory: TaskStaffDirectory,
    private val clock: Clock,
    private val configuration: TaskSlaConfiguration,
    private val subscription: com.diid.stayflow.task.application.port.outbound.TaskSubscription,
    private val policy: TaskAccessPolicy = TaskAccessPolicy(),
) {
    fun actor(scope: String): TaskActor {
        val actor = identity.current()
        val accommodation = property.accommodation(scope) ?: missing()
        policy.requireActor(
            actor,
            scope,
            accommodation,
            actor.type != "STAFF" || directory.active(scope, actor.id),
        )
        if (actor.type == "GUEST") reservation(actor, scope)
        subscription.requireAssigned(scope)
        return actor
    }

    fun requireGuestCreation(
        scope: String,
        category: String,
    ) {
        subscription.requireFeature(scope, if (category == "serving") "inventory.service_order.create" else "task.task.create")
    }

    /** Work StayFlow starts on its own for a property happens only while its usable plan includes [permission]. */
    fun includes(
        scope: String,
        permission: String,
    ) = subscription.includes(scope, permission)

    fun reservation(
        actor: TaskActor,
        scope: String,
    ): TaskReservation {
        val reservation = reservations.read(actor.id)
        return policy.requireGuestReservation(
            actor,
            scope,
            reservation,
            reservation?.let { property.room(scope, it.roomId) },
            clock.instant(),
        )
    }

    fun requireCheckoutRoom(
        scope: String,
        roomId: String,
    ): com.diid.stayflow.task.domain.model.TaskRoom {
        val room = property.room(scope, roomId)
        policy.requireCheckoutRoom(scope, property.accommodation(scope), room)
        return requireNotNull(room)
    }

    fun requireRoom(
        scope: String,
        roomId: String,
    ) = policy.requireRoom(scope, property.room(scope, roomId))

    fun requireScope(scope: String) = policy.requireActive(property.accommodation(scope))

    /** The number staff read on the door of [roomId], or null when Property no longer knows the room. */
    fun roomCode(
        scope: String,
        roomId: String,
    ) = property.room(scope, roomId)?.code

    fun requirePermission(
        actor: TaskActor,
        scope: String,
        permission: String,
    ) = authorization.require(actor, scope, permission)

    fun roles(
        actor: TaskActor,
        scope: String,
    ) = if (actor.type ==
        "STAFF"
    ) {
        authorization.access(scope, setOf(actor.id))[actor.id]?.roles.orEmpty()
    } else {
        emptySet()
    }

    fun receptionist(
        actor: TaskActor,
        scope: String,
        permission: String,
    ) {
        authorization.require(actor, scope, permission)
        policy.requireReceptionist(actor, roles(actor, scope), true)
    }

    fun dispatcher(
        actor: TaskActor,
        scope: String,
    ) {
        authorization.require(actor, scope, "task.task.assign")
        policy.requireDispatcher(actor, roles(actor, scope), true)
    }

    fun monitor(
        actor: TaskActor,
        scope: String,
    ) = policy.canMonitor(actor, roles(actor, scope))

    fun pool(
        scope: String,
        role: String,
        permission: String = "task.task.claim",
    ): List<TaskStaff> {
        if (!policy.poolAvailable(property.accommodation(scope))) return emptyList()
        val staff = directory.onDuty(scope, clock.instant())
        val access = authorization.access(scope, staff.map { it.id }.toSet())
        return staff.filter {
            policy.canWork(access[it.id], role, permission)
        }
    }

    /**
     * Receptionists and managers on shift holding `task.task.assign`: who hears that a task waits for a dispatcher. A
     * manager outside a shift receives alerts only when the hotel explicitly enables it; task pools remain on-duty.
     */
    fun dispatchers(scope: String): List<TaskStaff> {
        if (!policy.poolAvailable(property.accommodation(scope))) return emptyList()
        val onDuty = directory.onDuty(scope, clock.instant())
        val includeOffDuty = configuration.read(scope).includeOffDutyManagers
        val staff = (onDuty + if (includeOffDuty) directory.allActive(scope) else emptyList()).distinctBy { it.id }
        val onDutyIds = onDuty.map { it.id }.toSet()
        val access = authorization.access(scope, staff.map { it.id }.toSet())
        return staff.filter {
            policy.receivesDispatchAlert(access[it.id], it.id in onDutyIds, includeOffDuty)
        }
    }

    /** Everyone eligible to work, independent of which role receives the initial offer. */
    fun pool(
        task: Task,
        permission: String = "task.task.claim",
    ): List<TaskStaff> =
        TaskWorkPolicy
            .roles(task)
            .flatMap { pool(task.accommodationId, it, permission) }
            .distinctBy { it.id }
            .filter { !task.postCleanInspection || it.id != task.createdByStaffId }

    /** Prefer housekeeping; reception hears a checkout inspection only when the preferred pool is empty. */
    fun offerPool(task: Task): List<TaskStaff> =
        TaskWorkPolicy
            .roles(task)
            .firstNotNullOfOrNull { role ->
                pool(task.accommodationId, role)
                    .filter { !task.postCleanInspection || it.id != task.createdByStaffId }
                    .takeIf { it.isNotEmpty() }
            }.orEmpty()

    /** Dispatcher targets follow the offer pool; self-claim and held work retain the full work pool. */
    fun dispatchPool(task: Task): List<TaskStaff> = offerPool(task)

    fun claimFacts(
        actor: TaskActor,
        scope: String,
    ): TaskClaimFacts {
        val now = clock.instant()
        val staffAccess = if (actor.type == "STAFF") authorization.access(scope, setOf(actor.id))[actor.id] else null
        return TaskClaimFacts(
            actor,
            scope,
            staffAccess,
            actor.type == "STAFF" && directory.onDuty(scope, now).any { it.id == actor.id },
            actor.type == "STAFF" && authorization.allowed(actor, scope, "task.task.claim"),
            now,
            configuration.read(scope),
        )
    }

    fun canClaim(
        actor: TaskActor,
        task: Task,
    ): Boolean = claimFacts(actor, task.accommodationId).canClaim(task)

    fun eligible(
        task: Task,
        staffId: String,
    ) = pool(task).any { it.id == staffId }

    fun read(
        actor: TaskActor,
        task: Task,
    ) = policy.requireRead(
        actor,
        task,
        monitor(actor, task.accommodationId),
        actor.type == "STAFF" && eligible(task, actor.id),
        actor.type == "GUEST" || authorization.allowed(actor, task.accommodationId, "task.task.read"),
    )

    fun offerOutcome(
        actor: TaskActor,
        task: Task,
    ) = policy.requireOfferOutcome(
        actor,
        task,
        monitor(actor, task.accommodationId),
        actor.type == "STAFF" &&
            TaskWorkPolicy.roles(task).any { role ->
                policy.eligible(authorization.access(task.accommodationId, setOf(actor.id))[actor.id], role, "task.task.claim")
            },
        actor.type != "GUEST" && authorization.allowed(actor, task.accommodationId, "task.task.read"),
    )

    /** The name of staff member [id], null when Staff does not know them. */
    fun staffName(
        scope: String,
        id: String,
    ) = directory.name(scope, id)

    fun evidence(
        actor: TaskActor,
        task: Task,
    ) = policy.requireEvidence(
        actor,
        task,
        monitor(actor, task.accommodationId),
        actor.type != "GUEST" && authorization.allowed(actor, task.accommodationId, "task.evidence.read"),
    )

    fun requireStaff(actor: TaskActor) = policy.requireStaff(actor)

    fun requireGuest(actor: TaskActor) = policy.requireGuest(actor)

    fun requireGuestTask(
        actor: TaskActor,
        task: Task,
    ) = policy.requireGuestTask(actor, task)

    fun uploadPreflight(
        actor: TaskActor,
        scope: String,
        purpose: String,
    ) = policy.requireUploadPreflight(
        actor,
        purpose,
        roles(actor, scope),
        actor.type == "STAFF" && authorization.allowed(actor, scope, "task.task.create"),
        actor.type == "STAFF" && authorization.allowed(actor, scope, "task.task.complete"),
    )

    fun uploadOwner(
        actor: TaskActor,
        task: Task,
        purpose: String,
    ) = policy.requireAttachment(actor, task, purpose)

    fun categories(
        actor: TaskActor,
        scope: String,
    ) = policy.eligibleCategories(authorization.access(scope, setOf(actor.id))[actor.id])
}
