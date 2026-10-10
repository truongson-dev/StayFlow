package com.diid.stayflow.subscription.application.port.inbound

import com.diid.stayflow.subscription.application.command.ActivateSubscriptionRequestCommand
import com.diid.stayflow.subscription.application.command.ReviewSubscriptionRequestCommand
import com.diid.stayflow.subscription.application.command.SelectSubscriptionCommand
import com.diid.stayflow.subscription.application.result.OwnerSubscriptionResult
import com.diid.stayflow.subscription.application.result.SubscriptionRequestPage
import com.diid.stayflow.subscription.application.result.SubscriptionRequestResult

/** Owner → managing Agency → Admin; only activation changes a subscription. */
interface SubscriptionRequestsUseCase {
    fun list(
        status: String?,
        page: Int,
        size: Int,
    ): SubscriptionRequestPage

    fun get(id: String): SubscriptionRequestResult

    /** Owner "Chốt gói": the quoted selection becomes a request to the Agency managing every property in it. */
    fun submit(command: SelectSubscriptionCommand): SubscriptionRequestResult

    fun cancel(command: ReviewSubscriptionRequestCommand): SubscriptionRequestResult

    fun forward(command: ReviewSubscriptionRequestCommand): SubscriptionRequestResult

    /** The Agency rejects a pending request, the Admin a forwarded one; both need a reason. */
    fun reject(command: ReviewSubscriptionRequestCommand): SubscriptionRequestResult

    fun activate(command: ActivateSubscriptionRequestCommand): OwnerSubscriptionResult
}
