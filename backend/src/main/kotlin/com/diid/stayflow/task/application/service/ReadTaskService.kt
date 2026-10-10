package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.ReadTaskUseCase
import com.diid.stayflow.task.application.port.outbound.TaskGuestNames
import com.diid.stayflow.task.application.port.outbound.TaskUnitOfWork
import com.diid.stayflow.task.application.query.TaskQuery
import com.diid.stayflow.task.domain.exception.missing
import com.diid.stayflow.task.domain.port.outbound.TaskActivityRepository
import com.diid.stayflow.task.domain.port.outbound.TaskRepository

class ReadTaskService(
    private val work: TaskUnitOfWork,
    private val access: TaskAccess,
    private val tasks: TaskRepository,
    private val activities: TaskActivityRepository,
    private val guestNames: TaskGuestNames,
) : ReadTaskUseCase {
    override fun execute(query: TaskQuery) =
        taskOperation {
            work.execute {
                val actor = access.actor(query.accommodationId)
                val task = tasks.find(query.accommodationId, query.taskId) ?: missing()
                access.read(actor, task)
                val edit = activities.latestEdits(task.accommodationId, setOf(task.id))[task.id]
                // Staff read whom a stay's task is for; a guest already knows.
                val guestName =
                    task.reservationId?.takeIf { actor.type != "GUEST" }?.let { guestNames.of(task.accommodationId, setOf(it))[it] }
                val result =
                    task.result(access.claimFacts(actor, query.accommodationId)).copy(
                        lastEditedAt = edit?.occurredAt,
                        lastEditedByStaffId = edit?.staffId,
                        guestName = guestName,
                    )
                if (actor.type == "GUEST") result.forGuest() else result
            }
        }
}
