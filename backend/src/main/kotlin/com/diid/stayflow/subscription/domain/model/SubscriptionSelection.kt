package com.diid.stayflow.subscription.domain.model

import com.diid.stayflow.subscription.domain.exception.invalid
import com.diid.stayflow.subscription.domain.exception.missing

data class SubscriptionSelection(
    val planCode: String,
    val optionCodes: Set<String>,
    val months: Int,
    val amount: Long,
    val propertyLimit: Int,
    val roomLimit: Int,
    val staffLimit: Int,
    val permissionCodes: Set<String>,
    val lines: List<SubscriptionSelectionLine>,
    val versions: Map<String, String>,
    val optionQuantities: Map<String, Int> = emptyMap(),
)

data class SubscriptionSelectionLine(
    val code: String,
    val name: String,
    val amount: Long,
    val quantity: Int = 1,
)

/** Commercial composition is deliberately shallow: options never depend on another option. */
object SubscriptionSelections {
    /** Missing quantities are one for an existing selected row, zero when the option is absent. */
    fun quantities(
        codes: Set<String>,
        quantities: Map<String, Int>,
    ): Map<String, Int> {
        if (quantities.keys.any { it !in codes } || quantities.values.any { it !in 1..100000 }) invalid("Invalid option quantities")
        return codes.associateWith { quantities[it] ?: 1 }
    }

    fun quote(
        catalog: List<SubscriptionPlan>,
        requestedPlan: String,
        selectedCodes: List<String>,
        months: Int,
        quantities: Map<String, Int> = emptyMap(),
    ): SubscriptionSelection {
        if (months !in setOf(1, 3, 6, 12) || selectedCodes.size > 100 || selectedCodes.distinct().size != selectedCodes.size) {
            invalid("Invalid subscription selection")
        }
        val base = catalog.singleOrNull { it.kind == "BASE" } ?: invalid("Configure the mandatory foundation first")
        val requested = catalog.singleOrNull { it.code == requestedPlan } ?: missing()
        if (requested.kind !in setOf("BASE", "COMBO") || requested.requiresContract) invalid("Select a published fixed-price configuration")
        val selected =
            selectedCodes.map { code ->
                catalog.singleOrNull { it.code == code && it.kind in setOf("FEATURE", "CAPACITY") } ?: invalid("Unknown option")
            }
        val normalized = quantities(selectedCodes.toSet(), quantities)
        if (selected.any { it.kind != "CAPACITY" && normalized.getValue(it.code) != 1 }) invalid("Only capacity is sold in quantities")
        val combo = requested.takeIf { it.kind == "COMBO" && selectedCodes.containsAll(it.componentCodes) }
        val anchor = combo ?: base
        if (anchor.kind == "COMBO" && selected.any { it.kind == "CAPACITY" }) invalid("Capacity is available only with BASE")
        val extras = selected.filter { it.code !in (combo?.componentCodes ?: emptySet()) }
        val effective = (listOf(base, anchor) + selected).distinctBy { it.code }
        // Bundled options need no standalone price, but must be published and valid.
        if (effective.any { !it.available }) invalid("A selected catalog item is not available")
        val charged = (listOf(anchor) + extras).distinctBy { it.code }
        val lines =
            charged.map { item ->
                SubscriptionSelectionLine(
                    item.code,
                    item.name,
                    (
                        item.prices.singleOrNull { it.months == months }?.amount
                            ?: invalid("A selected item has no price for this term")
                    ) * (normalized[item.code] ?: 1),
                    normalized[item.code] ?: 1,
                )
            }

        if (lines.sumOf { it.amount } > 9007199254740991L) invalid("Amount exceeds the supported range")

        fun limit(value: (SubscriptionPlan) -> Int?): Int {
            val total =
                maxOf(value(base) ?: invalid("Missing foundation capacity"), value(anchor) ?: invalid("Missing capacity")).toLong() +
                    extras.sumOf { (value(it) ?: 0).toLong() * normalized.getValue(it.code) }
            if (total !in 1..100000) invalid("Capacity exceeds the supported range")
            return total.toInt()
        }
        return SubscriptionSelection(
            anchor.code,
            extras.map { it.code }.toSet(),
            months,
            lines.sumOf { it.amount },
            limit { it.propertyLimit },
            limit { it.roomLimit },
            limit { it.staffLimit },
            effective.flatMap { it.permissionCodes }.toSet(),
            lines,
            effective.associate { it.code to it.versionId },
            extras.associate { it.code to normalized.getValue(it.code) },
        )
    }

    /**
     * The options a stored choice selects. Subscriptions and requests keep the anchor plus only the extras beside it,
     * so a combo's own clusters come back from the catalog.
     */
    fun selectedOptions(
        catalog: List<SubscriptionPlan>,
        planCode: String,
        extras: Set<String>,
    ): Set<String> = scope(catalog, planCode).componentCodes + extras

    /** A trial always follows Business's current composition, while retaining its own term and contract limits. */
    private fun scope(
        catalog: List<SubscriptionPlan>,
        planCode: String,
    ): SubscriptionPlan = catalog.singleOrNull { it.code == if (planCode == OwnerTrial.PLAN_CODE) "BUSINESS" else planCode } ?: missing()

    fun currentScope(
        catalog: List<SubscriptionPlan>,
        plan: SubscriptionPlan,
    ): SubscriptionPlan =
        if (plan.code == OwnerTrial.PLAN_CODE) {
            val business = scope(catalog, plan.code)
            plan.copy(componentCodes = business.componentCodes, permissionCodes = business.permissionCodes)
        } else {
            plan
        }

    /** Existing subscriptions follow current catalog entitlements, even when an item stops new sales. */
    fun effective(
        catalog: List<SubscriptionPlan>,
        subscription: OwnerSubscription,
    ): SubscriptionPlan {
        val anchor = catalog.singleOrNull { it.code == subscription.planCode } ?: missing()
        val scope = scope(catalog, anchor.code)
        val base = catalog.singleOrNull { it.kind == "BASE" } ?: missing()
        val options =
            selectedOptions(catalog, anchor.code, subscription.optionCodes).map { code ->
                catalog.singleOrNull { it.code == code }
                    ?: missing()
            }
        // A whole-combo assignment keeps the combo's own limits; it always carries the foundation and its clusters.
        if (!subscription.configured) {
            return anchor.copy(
                permissionCodes = (listOf(base, scope) + options).flatMap { it.permissionCodes }.toSet(),
            )
        }
        val normalized = quantities(subscription.optionCodes, subscription.optionQuantities)
        val extras = options.filter { it.code !in scope.componentCodes }

        fun limit(value: (SubscriptionPlan) -> Int?): Int? =
            value(anchor)?.let { start ->
                (
                    maxOf(
                        start,
                        value(base) ?: 0,
                    ).toLong() + extras.sumOf { (value(it) ?: 0).toLong() * normalized.getValue(it.code) }
                ).takeIf {
                    it in
                        1..100000
                }?.toInt()
                    ?: invalid("Capacity exceeds the supported range")
            }
        return anchor.copy(
            propertyLimit = limit { it.propertyLimit },
            roomLimit = limit { it.roomLimit },
            staffLimit = limit { it.staffLimit },
            permissionCodes = (listOf(base, scope) + options).flatMap { it.permissionCodes }.toSet(),
        )
    }
}
