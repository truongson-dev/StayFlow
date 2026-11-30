package com.diid.stayflow.subscription.domain.model

import com.diid.stayflow.subscription.domain.exception.invalid

/** Limits cover the entire Owner subscription. Null limits require an Enterprise contract, never mean unlimited. */
data class SubscriptionPlan(
    val versionId: String,
    val code: String,
    val name: String,
    val propertyLimit: Int?,
    val roomLimit: Int?,
    val staffLimit: Int?,
    val prices: List<SubscriptionPlanPrice>,
    val description: String = "",
    val permissionCodes: Set<String> = emptySet(),
    val revision: Int = 1,
    val available: Boolean = true,
    val kind: String = "COMBO",
    val componentCodes: Set<String> = emptySet(),
) {
    val requiresContract: Boolean get() = propertyLimit == null

    init {
        if (kind !in setOf("BASE", "FEATURE", "CAPACITY", "COMBO") ||
            componentCodes.size > 100 || componentCodes.any { !it.matches(Regex("[A-Z][A-Z0-9_]{1,39}")) || it == code } ||
            (kind != "COMBO" && componentCodes.isNotEmpty()) ||
            (kind != "COMBO" && requiresContract) ||
            (kind == "FEATURE" && listOf(propertyLimit, roomLimit, staffLimit).any { it != 0 }) ||
            (kind == "CAPACITY" && (permissionCodes.isNotEmpty() || listOf(propertyLimit, roomLimit, staffLimit).all { it == 0 })) ||
            (kind == "BASE" && code != "BASE") || (code == "BASE" && kind != "BASE") ||
            description.length > 500 || revision < 1 || permissionCodes.size > 1000 ||
            permissionCodes.any { !it.matches(Regex("[a-z][a-z0-9_.]{1,99}")) } || versionId.isBlank() ||
            !code.matches(Regex("[A-Z][A-Z0-9_]{1,39}")) ||
            name.isBlank() ||
            name.length > 120 ||
            listOfNotNull(propertyLimit, roomLimit, staffLimit).any {
                it !in (
                    if (kind in
                        setOf("FEATURE", "CAPACITY")
                    ) {
                        0
                    } else {
                        1
                    }
                )..100000
            } ||
            listOf(propertyLimit, roomLimit, staffLimit).count { it == null } !in setOf(0, 3) ||
            (requiresContract && prices.isNotEmpty()) || (available && !requiresContract && prices.isEmpty()) || prices.size > 4 ||
            prices.map { it.months }.distinct().size != prices.size
        ) {
            invalid("Invalid subscription plan")
        }
    }
}

data class SubscriptionPlanPrice(
    val months: Int,
    val amount: Long,
    val discountBps: Int? = null,
) {
    init {
        if (months !in setOf(1, 3, 6, 12) || amount !in 0..100000000000L ||
            (discountBps != null && (months == 1 || discountBps !in 0..9999))
        ) {
            invalid("Invalid term or price")
        }
    }
}
