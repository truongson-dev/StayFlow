package com.diid.stayflow.subscription.application.command

import com.diid.stayflow.subscription.domain.model.SubscriptionPlanPrice

data class SaveSubscriptionPlanCommand(
    val code: String,
    val expectedVersionId: String?,
    val name: String,
    val description: String,
    val propertyLimit: Int?,
    val roomLimit: Int?,
    val staffLimit: Int?,
    val prices: List<SubscriptionPlanPrice>,
    val permissionCodes: Set<String>,
    val available: Boolean,
    val kind: String = "COMBO",
    val componentCodes: Set<String> = emptySet(),
)
