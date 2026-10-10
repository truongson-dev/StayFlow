package com.diid.stayflow.subscription.adapter.inbound.web.request

data class AssignSubscriptionRequest(
    val subscriptionId: String? = null,
    val expectedRevision: String? = null,
    val planCode: String,
    val accommodationIds: List<String>,
    val contractPropertyLimit: Int? = null,
    val contractRoomLimit: Int? = null,
    val contractStaffLimit: Int? = null,
    val months: Int,
)
