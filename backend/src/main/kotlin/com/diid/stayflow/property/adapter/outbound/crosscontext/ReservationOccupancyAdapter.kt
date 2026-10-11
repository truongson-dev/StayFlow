package com.diid.stayflow.property.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.command.RecordPmsOccupancyCommand
import com.diid.stayflow.booking.application.port.inbound.RecordPmsOccupancyUseCase
import com.diid.stayflow.booking.application.result.ReservationOperationException
import com.diid.stayflow.property.application.port.outbound.PropertyPmsOccupancy
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind

class ReservationOccupancyAdapter(
    private val occupancy: RecordPmsOccupancyUseCase,
) : PropertyPmsOccupancy {
    override fun record(
        accommodationId: String,
        roomId: String,
    ) {
        try {
            occupancy.execute(RecordPmsOccupancyCommand(accommodationId, roomId))
        } catch (failure: ReservationOperationException) {
            throw PropertyFailure("PMS_OCCUPANCY_UNAVAILABLE", PropertyFailureKind.UNAVAILABLE, "Could not record PMS occupancy")
        }
    }
}
