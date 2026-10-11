package com.diid.stayflow.task.application.port.outbound

import com.diid.stayflow.task.domain.service.TaskSlaPolicy

fun interface TaskSlaConfiguration {
    fun read(accommodationId: String): TaskSlaPolicy
}
