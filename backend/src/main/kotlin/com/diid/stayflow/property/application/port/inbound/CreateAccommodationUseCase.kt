package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.CreateAccommodationCommand
import com.diid.stayflow.property.application.result.AccommodationResult

interface CreateAccommodationUseCase {
    fun execute(input: CreateAccommodationCommand): AccommodationResult
}
