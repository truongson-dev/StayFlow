package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.AvailabilityCommand
import com.diid.stayflow.property.application.result.PropertyChallengeResult

interface RequestAvailabilityChallengeUseCase {
    fun execute(input: AvailabilityCommand): PropertyChallengeResult
}
