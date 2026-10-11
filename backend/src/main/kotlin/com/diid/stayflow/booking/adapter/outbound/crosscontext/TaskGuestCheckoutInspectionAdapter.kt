package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.GuestCheckoutInspection
import com.diid.stayflow.booking.domain.model.InspectionOutcome
import com.diid.stayflow.booking.domain.model.InspectionStatus
import com.diid.stayflow.task.application.port.inbound.ReadCheckoutInspectionUseCase
import com.diid.stayflow.task.application.query.CheckoutInspectionQuery

class TaskGuestCheckoutInspectionAdapter(
    private val read: ReadCheckoutInspectionUseCase,
) : GuestCheckoutInspection {
    override fun read(
        accommodationId: String,
        reservationId: String,
    ): InspectionOutcome? =
        bookingContext {
            read.execute(CheckoutInspectionQuery(accommodationId, reservationId))?.let {
                InspectionOutcome(
                    it.taskId,
                    if (it.status ==
                        "completed"
                    ) {
                        InspectionStatus.COMPLETED
                    } else {
                        InspectionStatus.PENDING
                    },
                    it.completedAt,
                )
            }
        }
}
