package com.diid.stayflow.subscription.domain.model

import com.diid.stayflow.subscription.domain.exception.invalid

object SubscriptionComboPricing {
    private val codes = setOf("STARTER", "PRO", "BUSINESS")
    val discountedTerms = listOf(3, 6, 12)
    val terms = listOf(1) + discountedTerms

    fun supports(plan: SubscriptionPlan): Boolean = plan.code in codes && plan.kind == "COMBO" && !plan.requiresContract

    fun price(
        monthly: SubscriptionPlanPrice,
        months: Int,
        discountBps: Int,
    ): SubscriptionPlanPrice {
        if (monthly.months != 1 || months !in discountedTerms || discountBps !in 0..9999) {
            invalid("Invalid combo term or discount")
        }
        // Multiply by basis points first, then round the final whole-term total half-up to 1,000 VND.
        val numerator = monthly.amount * months * (10000 - discountBps)
        val amount = (numerator + 5000000) / 10000000 * 1000
        return SubscriptionPlanPrice(months, amount, discountBps)
    }

    fun inferredDiscount(
        monthly: SubscriptionPlanPrice?,
        term: SubscriptionPlanPrice,
    ): Int? {
        if (monthly == null || monthly.amount == 0L || term.months !in discountedTerms) return null
        val original = monthly.amount * term.months
        val saved = original - term.amount
        if (saved < 0) return null
        return ((saved * 10000 + original / 2) / original).toInt().takeIf { it in 0..9999 }
    }
}
