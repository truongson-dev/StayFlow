package com.diid.stayflow.task.application.service

import com.diid.stayflow.task.application.port.inbound.ReadTaskNotificationDeliveryPolicyUseCase
import com.diid.stayflow.task.application.port.inbound.ReadTaskNotificationEligibilityUseCase
import com.diid.stayflow.task.application.query.ReadTaskNotificationEligibilityQuery

class ReadTaskNotificationEligibilityService(
    private val policy: ReadTaskNotificationDeliveryPolicyUseCase,
) : ReadTaskNotificationEligibilityUseCase {
    override fun execute(query: ReadTaskNotificationEligibilityQuery) = policy.execute(query).eligible
}
