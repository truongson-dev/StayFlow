package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.command.AvailabilityCommand
import com.diid.stayflow.property.application.port.inbound.RequestAvailabilityChallengeUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyActionVerification
import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.result.PropertyChallengeResult
import java.time.Clock
import java.util.UUID

class RequestAvailabilityChallengeService(
    private val work: PropertyUnitOfWork,
    private val access: PropertyAccess,
    private val verification: PropertyActionVerification,
    private val material: PropertyActionMaterial,
    private val clock: Clock,
) : RequestAvailabilityChallengeUseCase {
    override fun execute(input: AvailabilityCommand): PropertyChallengeResult =
        work.execute {
            access.availabilityAdministrator(input.actor, input.accommodationId)
            val action = if (input.suspended) PropertyCapability.ACCOMMODATION_SUSPEND else PropertyCapability.ACCOMMODATION_RESUME
            val a = access.require(input.actor, input.accommodationId, action)
            a.changeAvailability(input.suspended, clock.instant())
            PropertyChallengeResult(verification.request(input.actor, material.availability(input, a)))
        }
}
