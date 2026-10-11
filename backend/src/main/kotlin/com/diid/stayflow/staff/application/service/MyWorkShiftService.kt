package com.diid.stayflow.staff.application.service

import com.diid.stayflow.staff.application.command.StartMyWorkShiftCommand
import com.diid.stayflow.staff.application.command.StartOrResumeWorkShiftCommand
import com.diid.stayflow.staff.application.port.inbound.ReadMyWorkShiftUseCase
import com.diid.stayflow.staff.application.port.inbound.StartMyWorkShiftUseCase
import com.diid.stayflow.staff.application.port.outbound.StaffActor
import com.diid.stayflow.staff.application.port.outbound.StaffSubscription
import com.diid.stayflow.staff.application.port.outbound.StaffUnitOfWork
import com.diid.stayflow.staff.application.query.ReadMyWorkShiftQuery
import com.diid.stayflow.staff.application.result.CustomShiftDurationResult
import com.diid.stayflow.staff.application.result.MyWorkShiftResult
import com.diid.stayflow.staff.domain.exception.forbidden
import com.diid.stayflow.staff.domain.model.WorkShift
import com.diid.stayflow.staff.domain.port.outbound.WorkShiftRepository
import java.time.Clock

/** An authenticated staff member controls their duty separately from their login. */
class MyWorkShiftService(
    private val work: StaffUnitOfWork,
    private val access: StaffAccess,
    private val shifts: WorkShiftRepository,
    private val start: WorkShiftStartFlow,
    private val subscription: StaffSubscription,
    private val clock: Clock,
) : ReadMyWorkShiftUseCase,
    StartMyWorkShiftUseCase {
    override fun execute(query: ReadMyWorkShiftQuery): MyWorkShiftResult =
        run {
            work.execute {
                val actor = actor(query.accommodationId)
                subscription.requireAssigned(query.accommodationId)
                val now = clock.instant()
                val shift = shifts.find(query.accommodationId, actor.id, null)?.takeIf { it.activeAt(now) }
                MyWorkShiftResult(
                    shift?.contextResult(),
                    now,
                    if (shift == null) listOf(4, 8, 12) else emptyList(),
                    if (shift == null) {
                        CustomShiftDurationResult(
                            WorkShift.MIN_DURATION_MINUTES,
                            WorkShift.MAX_DURATION_MINUTES,
                            WorkShift.DURATION_STEP_MINUTES,
                        )
                    } else {
                        null
                    },
                )
            }
        }

    override fun execute(command: StartMyWorkShiftCommand): MyWorkShiftResult =
        run {
            work.execute {
                val actor = actor(command.accommodationId)
                access.lock(actor)
                val shift =
                    start.execute(
                        StartOrResumeWorkShiftCommand(
                            command.accommodationId,
                            actor.id,
                            command.durationHours,
                            command.resume,
                            clock.instant(),
                            command.durationMinutes,
                        ),
                    )
                MyWorkShiftResult(shift, clock.instant(), emptyList())
            }
        }

    private fun actor(scope: String): StaffActor =
        access.actor().also {
            if (it.type != "STAFF") forbidden()
            access.scope(it, scope)
        }
}
