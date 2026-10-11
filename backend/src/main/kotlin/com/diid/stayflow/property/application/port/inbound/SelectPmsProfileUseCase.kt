package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.VerifiedPmsProfileCommand
import com.diid.stayflow.property.application.result.AccommodationResult

interface SelectPmsProfileUseCase {
    fun execute(input: VerifiedPmsProfileCommand): AccommodationResult
}
