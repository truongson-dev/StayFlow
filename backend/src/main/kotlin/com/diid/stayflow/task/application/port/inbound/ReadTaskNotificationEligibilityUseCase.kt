package com.diid.stayflow.task.application.port.inbound

import com.diid.stayflow.task.application.query.ReadTaskNotificationEligibilityQuery

fun interface ReadTaskNotificationEligibilityUseCase {
    fun execute(query: ReadTaskNotificationEligibilityQuery): Boolean
}
