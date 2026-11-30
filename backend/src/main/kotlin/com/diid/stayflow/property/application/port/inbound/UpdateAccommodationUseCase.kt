package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.UpdateAccommodationCommand
import com.diid.stayflow.property.application.result.AccommodationResult

interface UpdateAccommodationUseCase {
    fun execute(input: UpdateAccommodationCommand): AccommodationResult
}
