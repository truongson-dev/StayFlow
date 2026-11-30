package com.diid.stayflow.subscription.application.command

data class AssignSubscriptionCommand(
    /** The Owner's one subscription as the caller last saw it; both null when the Owner has none yet. */
    val subscriptionId: String?,
    val expectedRevision: String?,
    val planCode: String,
    val accommodationIds: List<String>,
    val contractPropertyLimit: Int?,
    val contractRoomLimit: Int?,
    val contractStaffLimit: Int?,
    /** The months bought (1, 3, 6 or 12). */
    val months: Int,
)
