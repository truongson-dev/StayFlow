package com.diid.stayflow.subscription.domain.model

import com.diid.stayflow.subscription.domain.exception.SubscriptionFailure
import com.diid.stayflow.subscription.domain.exception.SubscriptionFailureKind
import com.diid.stayflow.subscription.domain.exception.conflict
import com.diid.stayflow.subscription.domain.exception.invalid

/** A scope is an explicit set of properties, all belonging to the subscription Owner. */
data class SubscriptionPropertyUsage(
    val id: String,
    val ownerId: String,
    val rooms: Int,
    val staff: Int,
)

data class SubscriptionCapacity(
    val properties: Int,
    val rooms: Long,
    val staff: Long,
) {
    fun violations(
        propertyLimit: Int,
        roomLimit: Int,
        staffLimit: Int,
    ): List<SubscriptionCapacityViolation> =
        listOf(
            SubscriptionCapacityViolation("properties", properties.toLong(), propertyLimit),
            SubscriptionCapacityViolation("rooms", rooms, roomLimit),
            SubscriptionCapacityViolation("staff", staff, staffLimit),
        ).filter { it.used > it.limit }

    companion object {
        fun usageOf(
            ownerId: String,
            usage: List<SubscriptionPropertyUsage>,
        ): SubscriptionCapacity {
            if (ownerId.isBlank() || usage.isEmpty() || usage.map { it.id }.distinct().size != usage.size ||
                usage.any { it.id.isBlank() || it.ownerId != ownerId || it.rooms < 0 || it.staff < 0 }
            ) {
                invalid("Select distinct properties belonging to the same Owner")
            }
            return SubscriptionCapacity(usage.size, usage.sumOf { it.rooms.toLong() }, usage.sumOf { it.staff.toLong() })
        }

        /**
         * Owner decision 2026-11-01: a purchase fills every place the plan has, so the hotels it covers are as many as the
         * plan's property limit allows, or all of the Owner's hotels when it has fewer. [ownedProperties] is every hotel the
         * Owner really has, not only those the caller may select. Choosing more than the limit is the separate
         * `properties` violation of [violations]. A hotel the Owner creates later joins on its own (`CoverNewPropertyService`);
         * this is the only way hotels are chosen, so there is no swap or add-on during a term.
         */
        fun coverageViolation(
            selected: Int,
            ownedProperties: Int,
            propertyLimit: Int,
        ): SubscriptionCapacityViolation? =
            minOf(propertyLimit, ownedProperties)
                .takeIf { selected < it }
                ?.let { SubscriptionCapacityViolation(COVERAGE_RESOURCE, selected.toLong(), it) }

        /** [coverageViolation] as the refusal a purchase gets, with the same flat resource/used/limit params as a capacity one. */
        fun requireCoverage(
            selected: Int,
            ownedProperties: Int,
            propertyLimit: Int,
        ) {
            coverageViolation(selected, ownedProperties, propertyLimit)?.let { issue ->
                throw SubscriptionFailure(
                    "SUBSCRIPTION_COVERAGE_INCOMPLETE",
                    SubscriptionFailureKind.CONFLICT,
                    "A purchase must cover every hotel the plan allows",
                    mapOf("resource" to issue.resource, "used" to issue.used, "limit" to issue.limit),
                )
            }
        }

        /** The violation resource for a purchase that leaves a place of the plan empty; `used` hotels chosen, `limit` hotels needed. */
        const val COVERAGE_RESOURCE = "coverage"

        fun assess(
            ownerId: String,
            usage: List<SubscriptionPropertyUsage>,
            plan: SubscriptionPlan,
        ): SubscriptionCapacity = assess(ownerId, usage, plan.propertyLimit, plan.roomLimit, plan.staffLimit)

        fun assess(
            ownerId: String,
            usage: List<SubscriptionPropertyUsage>,
            propertyLimit: Int?,
            roomLimit: Int?,
            staffLimit: Int?,
        ): SubscriptionCapacity {
            val result = usageOf(ownerId, usage)
            if (propertyLimit == null || roomLimit == null ||
                staffLimit == null
            ) {
                conflict("SUBSCRIPTION_CONTRACT_REQUIRED", "Enterprise limits must come from a contract")
            }
            result.violations(propertyLimit, roomLimit, staffLimit).firstOrNull()?.let { issue ->
                throw SubscriptionFailure(
                    "SUBSCRIPTION_CAPACITY_EXCEEDED",
                    SubscriptionFailureKind.CONFLICT,
                    "Current usage exceeds the selected limit",
                    mapOf(
                        "resource" to issue.resource,
                        "used" to issue.used,
                        "limit" to issue.limit,
                    ),
                )
            }
            return result
        }
    }
}

data class SubscriptionCapacityViolation(
    val resource: String,
    val used: Long,
    val limit: Int,
)
