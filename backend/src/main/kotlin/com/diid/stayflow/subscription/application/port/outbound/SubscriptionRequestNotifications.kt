package com.diid.stayflow.subscription.application.port.outbound

/** Request steps reach the responsible Console inboxes in the request transaction. */
interface SubscriptionRequestNotifications {
    fun submitted(
        requestId: String,
        agencyId: String,
        accommodationIds: Set<String>,
        notice: SubscriptionRequestNotice,
    )

    fun forwarded(
        requestId: String,
        adminIds: Set<String>,
        agencyName: String,
        notice: SubscriptionRequestNotice,
    )
}
