package com.diid.stayflow.task.application.port.outbound

import com.diid.stayflow.task.domain.service.HousekeepingSchedule

data class TaskHousekeepingPolicy(
    val schedule: HousekeepingSchedule,
    val inspectionRequired: Boolean,
)

fun interface TaskHousekeepingConfiguration {
    fun read(accommodationId: String): TaskHousekeepingPolicy
}
