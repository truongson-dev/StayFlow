package com.diid.stayflow.task.application.port.inbound

import com.diid.stayflow.task.application.query.ReadTaskNotificationEligibilityQuery
import com.diid.stayflow.task.application.result.TaskNotificationDeliveryPolicyResult

fun interface ReadTaskNotificationDeliveryPolicyUseCase {
    fun execute(query: ReadTaskNotificationEligibilityQuery): TaskNotificationDeliveryPolicyResult
}
