package com.diid.stayflow.subscription.application.command

data class UpdateSubscriptionPricesCommand(
    val code: String,
    val expectedVersionId: String,
    val monthlyAmount: Long?,
    val discounts: List<SubscriptionTermDiscount>,
)

data class SubscriptionTermDiscount(
    val months: Int,
    val discountBps: Int,
)
