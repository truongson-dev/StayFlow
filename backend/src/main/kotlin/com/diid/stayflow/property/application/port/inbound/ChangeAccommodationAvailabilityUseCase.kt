package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.VerifiedAvailabilityCommand
import com.diid.stayflow.property.application.result.AccommodationResult

interface ChangeAccommodationAvailabilityUseCase {
    fun execute(input: VerifiedAvailabilityCommand): AccommodationResult
}
