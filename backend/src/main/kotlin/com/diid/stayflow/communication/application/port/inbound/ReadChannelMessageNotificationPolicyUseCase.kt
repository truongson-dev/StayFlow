package com.diid.stayflow.communication.application.port.inbound
import com.diid.stayflow.communication.application.query.ReadChannelMessageNotificationPolicyQuery
import com.diid.stayflow.communication.application.result.ChannelMessageNotificationPolicyResult

fun interface ReadChannelMessageNotificationPolicyUseCase {
    fun execute(query: ReadChannelMessageNotificationPolicyQuery): ChannelMessageNotificationPolicyResult
}
