package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.command.ActivateResourceCommand
import com.diid.stayflow.property.application.command.CatalogDetails
import com.diid.stayflow.property.application.command.CreateResourceCommand
import com.diid.stayflow.property.application.command.DeleteResourceCommand
import com.diid.stayflow.property.application.command.UpdateResourceCommand
import com.diid.stayflow.property.application.command.VerifiedActivateResourceCommand
import com.diid.stayflow.property.application.command.VerifiedDeleteResourceCommand
import com.diid.stayflow.property.application.port.outbound.PropertyActionVerification
import com.diid.stayflow.property.application.port.outbound.PropertyCleaningTasks
import com.diid.stayflow.property.application.port.outbound.PropertyStaffActivity
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.query.ListResourcesQuery
import com.diid.stayflow.property.application.query.ReadResourceQuery
import com.diid.stayflow.property.application.result.PropertyChallengeResult
import com.diid.stayflow.property.application.result.PropertyPage
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.exception.conflict
import com.diid.stayflow.property.domain.exception.missing
import com.diid.stayflow.property.domain.model.CatalogResource
import com.diid.stayflow.property.domain.model.Room
import com.diid.stayflow.property.domain.port.outbound.CatalogRepository
import com.diid.stayflow.property.domain.service.CatalogPolicy
import java.time.Clock
import java.time.Instant
import java.util.UUID

/** Shared orchestration only; typed public use cases supply their own aggregate input and output. */
class CatalogWorkflow(
    private val work: PropertyUnitOfWork,
    private val access: PropertyAccess,
    private val integrity: CatalogIntegrity,
    private val verification: PropertyActionVerification,
    private val material: PropertyActionMaterial,
    private val clock: Clock,
    private val policy: CatalogPolicy,
    private val activity: PropertyStaffActivity,
    private val cleaning: PropertyCleaningTasks,
    private val capacity: com.diid.stayflow.property.application.port.outbound.PropertyCapacity,
) {
    fun <D : CatalogDetails, T : CatalogResource> create(
        input: CreateResourceCommand<D>,
        repository: CatalogRepository<T>,
        construct: (D, String, String, Instant) -> T,
    ): T =
        work.execute {
            if (input.details.kind == com.diid.stayflow.property.domain.model.CatalogKind.ROOM) capacity.lock()
            val accommodation =
                access.require(input.actor, input.accommodationId, input.details.kind.capability(CatalogOperation.CREATE), true)
            val now = clock.instant()
            val resource = construct(input.details, UUID.randomUUID().toString(), input.accommodationId, now)
            integrity.validateReferences(resource)
            integrity.requireStatusMatchesOccupancy(accommodation.native, null, resource)
            repository.save(resource).also {
                if (resource is Room) capacity.verify(input.accommodationId)
                if (accommodation.native && resource is Room && integrity.isDirty(resource)) {
                    cleaning.reconcile(resource.accommodationId, resource.id, "DIRTY", input.actor, "Tạo phòng ở trạng thái cần dọn.")
                }
                activity.append(
                    input.actor,
                    input.accommodationId,
                    "property.${input.details.kind.name.lowercase()}.create",
                    input.details.kind.name,
                    resource.id,
                    resource.updatedAt,
                    catalogAuditDetails(null, resource),
                )
            }
        }

    fun <D : CatalogDetails, T : CatalogResource> update(
        input: UpdateResourceCommand<D>,
        repository: CatalogRepository<T>,
        change: (D, T, Instant) -> T,
    ): T =
        work.execute {
            integrity.lockBookings(input.details.kind, input.accommodationId, input.resourceId)
            val accommodation =
                access.require(input.actor, input.accommodationId, input.details.kind.capability(CatalogOperation.UPDATE), true)
            val before = repository.find(input.accommodationId, input.resourceId, true) ?: missing()
            policy.requireUpdatable(before)
            val resource = change(input.details, before, clock.instant())
            if (before is Room && resource is Room && before.roomStatusId != resource.roomStatusId) {
                conflict("Use the operational status action with a reason", "PROPERTY_ROOM_STATUS_ACTION_REQUIRED")
            }
            integrity.validateReferences(resource)
            integrity.requireRoomChange(before, resource)
            integrity.requireStatusMatchesOccupancy(accommodation.native, before, resource)
            repository.save(resource).also {
                activity.append(
                    input.actor,
                    input.accommodationId,
                    "property.${input.details.kind.name.lowercase()}.update",
                    input.details.kind.name,
                    resource.id,
                    resource.updatedAt,
                    catalogAuditDetails(before, resource),
                )
            }
        }

    fun <T : CatalogResource> read(
        input: ReadResourceQuery,
        repository: CatalogRepository<T>,
    ): T =
        work.execute {
            access.require(input.actor, input.accommodationId, input.kind.capability(CatalogOperation.READ))
            repository.find(input.accommodationId, input.resourceId) ?: missing()
        }

    fun <T : CatalogResource> list(
        input: ListResourcesQuery,
        repository: CatalogRepository<T>,
    ): PropertyPage<T> =
        work.execute {
            access.require(input.actor, input.accommodationId, input.kind.capability(CatalogOperation.READ))
            val p = input.pagination
            val rows = repository.list(input.accommodationId, input.active, p.offset, p.size + 1)
            PropertyPage(rows.take(p.size), p.page, p.size, rows.size > p.size)
        }

    fun <T : CatalogResource> challenge(
        input: DeleteResourceCommand,
        repository: CatalogRepository<T>,
    ): PropertyChallengeResult =
        work.execute {
            val a = access.require(input.actor, input.accommodationId, input.kind.capability(CatalogOperation.DELETE))
            val resource = repository.find(input.accommodationId, input.resourceId) ?: missing()
            integrity.requireUnused(resource, clock.instant())
            PropertyChallengeResult(verification.request(input.actor, material.deletion(input, a, resource)))
        }

    fun <T : CatalogResource> delete(
        input: VerifiedDeleteResourceCommand,
        repository: CatalogRepository<T>,
        deactivate: (T, Instant) -> T,
    ): T {
        val outcome =
            work.execute {
                val command = input.action
                val a = access.require(command.actor, command.accommodationId, command.kind.capability(CatalogOperation.DELETE))
                val resource = repository.find(command.accommodationId, command.resourceId) ?: missing()
                val binding = material.deletion(command, a, resource)
                // Match Booking lock order: room guards precede accommodation and resource locks.
                integrity.lockBookings(command.kind, command.accommodationId, command.resourceId)
                val lockedAccommodation =
                    access.require(
                        command.actor,
                        command.accommodationId,
                        command.kind.capability(CatalogOperation.DELETE),
                        true,
                    )
                val locked = repository.find(command.accommodationId, command.resourceId, true) ?: missing()
                if (binding !=
                    material.deletion(command, lockedAccommodation, locked)
                ) {
                    conflict("Resource changed during the operation", "PROPERTY_STALE_VERIFICATION")
                }
                integrity.requireUnused(locked, clock.instant())
                repository.save(deactivate(locked, clock.instant())).also {
                    activity.append(
                        command.actor,
                        command.accommodationId,
                        "property.${command.kind.name.lowercase()}.delete",
                        command.kind.name,
                        it.id,
                        it.updatedAt,
                        catalogAuditDetails(locked, it),
                    )
                }
            }
        return outcome
    }

    /** Reactivation reuses the delete capability; the challenge is refused when the resource cannot come back. */
    fun <T : CatalogResource> activateChallenge(
        input: ActivateResourceCommand,
        repository: CatalogRepository<T>,
    ): PropertyChallengeResult =
        work.execute {
            val a = access.require(input.actor, input.accommodationId, input.kind.capability(CatalogOperation.DELETE))
            val resource = repository.find(input.accommodationId, input.resourceId) ?: missing()
            integrity.requireActivatable(resource)
            PropertyChallengeResult(verification.requestActivate(input.actor, material.activation(input, a, resource)))
        }

    fun <T : CatalogResource> activate(
        input: VerifiedActivateResourceCommand,
        repository: CatalogRepository<T>,
        activate: (T, Instant) -> T,
    ): T {
        // Recheck current state under the write lock before applying the change.
        val outcome =
            work.execute {
                val command = input.action
                if (command.kind == com.diid.stayflow.property.domain.model.CatalogKind.ROOM) capacity.lock()
                val a = access.require(command.actor, command.accommodationId, command.kind.capability(CatalogOperation.DELETE))
                val resource = repository.find(command.accommodationId, command.resourceId) ?: missing()
                val binding = material.activation(command, a, resource)
                val lockedAccommodation =
                    access.require(
                        command.actor,
                        command.accommodationId,
                        command.kind.capability(CatalogOperation.DELETE),
                        true,
                    )
                val locked = repository.find(command.accommodationId, command.resourceId, true) ?: missing()
                if (binding !=
                    material.activation(command, lockedAccommodation, locked)
                ) {
                    conflict("Resource changed during the operation", "PROPERTY_STALE_VERIFICATION")
                }
                integrity.requireActivatable(locked)
                repository.save(activate(locked, clock.instant())).also {
                    if (locked is Room) capacity.verify(command.accommodationId)
                    activity.append(
                        command.actor,
                        command.accommodationId,
                        "property.${command.kind.name.lowercase()}.activate",
                        command.kind.name,
                        it.id,
                        it.updatedAt,
                        catalogAuditDetails(locked, it),
                    )
                }
            }
        return outcome
    }
}
