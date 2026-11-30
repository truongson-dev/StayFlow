package com.diid.stayflow.subscription.application.service

import com.diid.stayflow.subscription.application.result.SubscriptionPlanResult
import com.diid.stayflow.subscription.application.result.SubscriptionPriceResult
import com.diid.stayflow.subscription.domain.model.SubscriptionPlan

internal fun SubscriptionPlan.result() =
    SubscriptionPlanResult(
        versionId,
        code,
        name,
        propertyLimit,
        roomLimit,
        staffLimit,
        prices.map { SubscriptionPriceResult(it.months, it.amount) },
        description,
        permissionCodes,
        revision,
        available,
        kind,
        componentCodes,
    )
