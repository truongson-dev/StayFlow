package com.diid.stayflow.property.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.command.ObservePmsStayCommand
import com.diid.stayflow.booking.application.command.PmsStayIdentity
import com.diid.stayflow.booking.application.port.inbound.ObservePmsStayUseCase
import com.diid.stayflow.booking.application.result.ReservationOperationException
import com.diid.stayflow.property.application.port.outbound.PropertyPmsStayIdentity
import com.diid.stayflow.property.application.port.outbound.PropertyPmsStays
import com.diid.stayflow.property.domain.exception.conflict

class ReservationPmsStayAdapter(
    private val observe: ObservePmsStayUseCase,
) : PropertyPmsStays {
    override fun observe(
        accommodationId: String,
        roomId: String,
        occupied: Boolean,
        dirty: Boolean,
        identity: PropertyPmsStayIdentity?,
    ): Boolean =
        try {
            observe.execute(
                ObservePmsStayCommand(
                    accommodationId,
                    roomId,
                    occupied,
                    dirty,
                    identity?.let {
                        PmsStayIdentity(it.accountId, it.bookingId, it.roomStayId)
                    },
                ),
            )
        } catch (failure: ReservationOperationException) {
            conflict("Could not reconcile PMS stay")
        }
}
