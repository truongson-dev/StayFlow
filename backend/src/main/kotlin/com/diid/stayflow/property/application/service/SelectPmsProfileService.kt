package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.command.VerifiedPmsProfileCommand
import com.diid.stayflow.property.application.port.inbound.SelectPmsProfileUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyActionVerification
import com.diid.stayflow.property.application.port.outbound.PropertyBusinessDays
import com.diid.stayflow.property.application.port.outbound.PropertyStaffActivity
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.result.AccommodationResult
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind
import com.diid.stayflow.property.domain.exception.conflict
import com.diid.stayflow.property.domain.port.outbound.AccommodationRepository

class SelectPmsProfileService(
    private val work: PropertyUnitOfWork,
    private val selection: PmsProfileSelection,
    private val repository: AccommodationRepository,
    private val verification: PropertyActionVerification,
    private val material: PropertyActionMaterial,
    private val activity: PropertyStaffActivity,
    private val businessDays: PropertyBusinessDays,
) : SelectPmsProfileUseCase {
    override fun execute(input: VerifiedPmsProfileCommand): AccommodationResult {
        val outcome =
            work.execute transaction@{
                val command = input.action
                val before = selection.require(command)
                val binding = material.pmsProfile(command, before)
                // Recheck state under the write lock before applying the change.
                val locked = selection.require(command, true)
                if (binding != material.pmsProfile(command, locked)) {
                    conflict("Accommodation changed during the operation", "PROPERTY_STALE_VERIFICATION")
                }
                repository.save(selection.apply(command, locked)).also {
                    if (it.native && !locked.native) businessDays.initialize(it.id)
                    activity.append(
                        command.actor,
                        command.accommodationId,
                        "property.accommodation.update",
                        "ACCOMMODATION",
                        it.id,
                        it.updatedAt,
                        accommodationAuditDetails(locked, it) + mapOf("operation" to "select_pms"),
                    )
                }
            }
        return outcome.toResult()
    }
}
