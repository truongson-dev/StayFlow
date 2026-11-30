package com.diid.stayflow.booking.adapter.outbound.crosscontext

import com.diid.stayflow.booking.application.port.outbound.BookingInspections
import com.diid.stayflow.booking.application.port.outbound.CheckoutProcessLink
import com.diid.stayflow.booking.domain.model.BookingActorRef
import com.diid.stayflow.booking.domain.model.InspectionOutcome
import com.diid.stayflow.booking.domain.model.InspectionStatus
import com.diid.stayflow.task.application.command.CancelCheckoutInspectionsCommand
import com.diid.stayflow.task.application.command.CreateCheckoutInspectionTaskCommand
import com.diid.stayflow.task.application.port.inbound.CancelCheckoutInspectionsUseCase
import com.diid.stayflow.task.application.port.inbound.CreateCheckoutInspectionTaskUseCase
import com.diid.stayflow.task.application.port.inbound.ReadCheckoutInspectionsUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskOutcomesUseCase
import com.diid.stayflow.task.application.query.TaskOutcomesQuery

/**
 * Task's checkout inspection; `completed` counts as done, `cancelled_by_guest` and `cancelled_by_reception` as cancelled,
 * any other status pending.
 */
class TaskBookingInspectionsAdapter(
    private val create: CreateCheckoutInspectionTaskUseCase,
    private val outcomes: ReadTaskOutcomesUseCase,
    private val cancel: CancelCheckoutInspectionsUseCase,
    private val latest: ReadCheckoutInspectionsUseCase,
) : BookingInspections {
    override fun forReservations(
        accommodationId: String,
        reservationIds: Set<String>,
    ) = bookingContext {
        latest.read(accommodationId, reservationIds).mapValues { (_, it) ->
            InspectionOutcome(
                it.taskId,
                if (it.status ==
                    COMPLETED
                ) {
                    InspectionStatus.COMPLETED
                } else {
                    InspectionStatus.PENDING
                },
                it.completedAt,
            )
        }
    }

    override fun create(
        accommodationId: String,
        roomId: String,
        reservationId: String,
        content: String,
        process: CheckoutProcessLink?,
    ): String =
        bookingContext {
            create
                .execute(
                    CreateCheckoutInspectionTaskCommand(
                        accommodationId,
                        roomId,
                        content,
                        reservationId,
                        process?.caseId,
                    ),
                ).taskId
        }

    override fun outcomes(
        accommodationId: String,
        taskIds: Collection<String>,
    ): List<InspectionOutcome> =
        bookingContext {
            outcomes.execute(TaskOutcomesQuery(accommodationId, taskIds.toSet())).map {
                InspectionOutcome(
                    it.taskId,
                    when (it.status) {
                        COMPLETED -> InspectionStatus.COMPLETED
                        in CANCELLED -> InspectionStatus.CANCELLED
                        else -> InspectionStatus.PENDING
                    },
                    it.completedAt,
                )
            }
        }

    override fun cancel(
        accommodationId: String,
        reservationIds: Collection<String>,
        actor: BookingActorRef,
    ): Int =
        if (reservationIds.isEmpty()) {
            0
        } else {
            bookingContext {
                cancel.execute(CancelCheckoutInspectionsCommand(accommodationId, reservationIds.toSet(), actor.type, actor.id))
            }
        }

    private companion object {
        const val COMPLETED = "completed"
        val CANCELLED = setOf("cancelled_by_guest", "cancelled_by_reception")
    }
}
