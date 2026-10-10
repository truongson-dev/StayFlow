package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.command.CreateScheduledHousekeepingCommand
import com.diid.stayflow.task.application.port.inbound.CreateScheduledHousekeepingUseCase
import com.diid.stayflow.task.application.port.outbound.TaskHousekeepingConfiguration
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.domain.port.outbound.TaskRepository
import com.diid.stayflow.task.domain.service.ScheduledHousekeepingIdentity
import java.time.Clock

/** Caller locks and rechecks the booking first. The existing task lock and primary key serialize repeated workers. */
class CreateScheduledHousekeepingService(
    private val work: TaskUnitOfWork,
    private val tasks: TaskRepository,
    private val configuration: TaskHousekeepingConfiguration,
    private val access: TaskAccess,
    private val issuer: RoomTaskIssuer,
    private val clock: Clock,
) : CreateScheduledHousekeepingUseCase {
    override fun execute(command: CreateScheduledHousekeepingCommand): Boolean =
        taskOperation {
            work.execute {
                val schedule = configuration.read(command.accommodationId).schedule
                val date =
                    schedule.dueDate(
                        command.roomEnteredAt,
                        command.expectedCheckoutAt,
                        command.checkoutStarted,
                        command.zone,
                        clock.instant(),
                    ) ?: return@execute false
                val id = ScheduledHousekeepingIdentity.taskId(command.accommodationId, command.reservationId, command.roomId, date)
                tasks.lockOrigin(command.accommodationId, command.reservationId, "scheduled_housekeeping")
                if (tasks.find(command.accommodationId, id) != null) return@execute false
                // A previous day's unfinished visit is still the same physical work, not another job to stack on staff.
                if (tasks.openForStay(command.accommodationId, command.reservationId, command.roomId).any { it.stayoverHousekeeping }) {
                    return@execute false
                }
                // A plan without tasks, or no usable plan, schedules no visit; the stay is looked at again on the next run.
                if (!access.includes(command.accommodationId, "task.task.create")) return@execute false
                access.requireScope(command.accommodationId)
                access.requireRoom(command.accommodationId, command.roomId)
                issuer.issue(
                    command.accommodationId,
                    command.roomId,
                    command.reservationId,
                    "Dọn phòng lưu trú theo lịch ngày $date.",
                    "scheduled_housekeeping",
                    taskId = id,
                )
                true
            }
        }
}
