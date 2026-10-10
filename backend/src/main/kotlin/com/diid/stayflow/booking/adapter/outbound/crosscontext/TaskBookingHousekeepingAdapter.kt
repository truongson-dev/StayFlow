package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.BookingHousekeepingTasks
import com.diid.stayflow.booking.application.port.outbound.HousekeepingStay
import com.diid.stayflow.task.application.command.CreateScheduledHousekeepingCommand
import com.diid.stayflow.task.application.port.inbound.CreateScheduledHousekeepingUseCase

class TaskBookingHousekeepingAdapter(
    private val tasks: CreateScheduledHousekeepingUseCase,
) : BookingHousekeepingTasks {
    override fun create(stay: HousekeepingStay): Boolean =
        bookingContext {
            tasks.execute(
                CreateScheduledHousekeepingCommand(
                    stay.accommodationId,
                    stay.reservationId,
                    stay.roomId,
                    stay.roomEnteredAt,
                    stay.expectedCheckoutAt,
                    false,
                    stay.zone,
                ),
            )
        }
}
