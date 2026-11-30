package com.diid.stayflow.subscription

import com.diid.stayflow.subscription.domain.exception.SubscriptionFailure
import com.diid.stayflow.subscription.domain.model.SubscriptionCapacity
import com.diid.stayflow.subscription.domain.model.SubscriptionCapacityViolation
import com.diid.stayflow.subscription.domain.model.SubscriptionPlan
import com.diid.stayflow.subscription.domain.model.SubscriptionPlanPrice
import com.diid.stayflow.subscription.domain.model.SubscriptionPropertyUsage
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test

class SubscriptionCapacityTest {
    private val business = SubscriptionPlan("business-v1", "BUSINESS", "Business", 2, 100, 50, listOf(SubscriptionPlanPrice(1, 590000)))

    private fun property(
        id: String,
        rooms: Int = 50,
        staff: Int = 25,
        owner: String = "owner",
    ) = SubscriptionPropertyUsage(id, owner, rooms, staff)

    @Test fun `Business shares the room and staff budget across two properties`() {
        assertEquals(SubscriptionCapacity(2, 100, 50), SubscriptionCapacity.assess("owner", listOf(property("a"), property("b")), business))
    }

    @Test fun `room capacity is not multiplied by the property allowance`() {
        val error =
            assertThrows(
                SubscriptionFailure::class.java,
            ) { SubscriptionCapacity.assess("owner", listOf(property("a", 51), property("b")), business) }
        assertEquals("SUBSCRIPTION_CAPACITY_EXCEEDED", error.code)
    }

    @Test fun `staff capacity is not multiplied by the property allowance`() {
        assertThrows(SubscriptionFailure::class.java) {
            SubscriptionCapacity.assess("owner", listOf(property("a", staff = 26), property("b")), business)
        }
    }

    @Test fun `even empty properties consume a property slot`() {
        assertThrows(SubscriptionFailure::class.java) {
            SubscriptionCapacity.assess("owner", listOf(property("a", 0, 0), property("b", 0, 0), property("c", 0, 0)), business)
        }
    }

    @Test fun `mixed Owners cannot share one subscription`() {
        assertThrows(SubscriptionFailure::class.java) {
            SubscriptionCapacity.assess("owner", listOf(property("a"), property("b", owner = "other")), business)
        }
    }

    @Test fun `duplicates and empty selections are rejected`() {
        assertThrows(
            SubscriptionFailure::class.java,
        ) { SubscriptionCapacity.assess("owner", listOf(property("a"), property("a")), business) }
        assertThrows(SubscriptionFailure::class.java) { SubscriptionCapacity.assess("owner", emptyList(), business) }
    }

    @Test fun `Enterprise requires concrete contracted limits rather than unlimited fallback`() {
        val enterprise = SubscriptionPlan("enterprise-v1", "ENTERPRISE", "Enterprise", null, null, null, emptyList())
        val error =
            assertThrows(SubscriptionFailure::class.java) { SubscriptionCapacity.assess("owner", listOf(property("a")), enterprise) }
        assertEquals("SUBSCRIPTION_CONTRACT_REQUIRED", error.code)
    }

    @Test fun `large totals do not overflow into an allowed value`() {
        assertThrows(SubscriptionFailure::class.java) {
            SubscriptionCapacity.assess("owner", listOf(property("a", Int.MAX_VALUE), property("b", Int.MAX_VALUE)), business)
        }
    }

    @Test fun `a purchase needs as many hotels as the plan allows or the Owner has`() {
        assertEquals(null, SubscriptionCapacity.coverageViolation(selected = 2, ownedProperties = 5, propertyLimit = 2))
        assertEquals(null, SubscriptionCapacity.coverageViolation(selected = 1, ownedProperties = 1, propertyLimit = 2))
        val short = SubscriptionCapacity.coverageViolation(selected = 1, ownedProperties = 2, propertyLimit = 2)
        assertEquals(SubscriptionCapacityViolation("coverage", 1, 2), short)
        assertEquals(SubscriptionCapacityViolation("coverage", 0, 1), SubscriptionCapacity.coverageViolation(0, 1, 2))
    }

    @Test fun `more hotels than the limit is a capacity violation, never a coverage one`() {
        assertEquals(null, SubscriptionCapacity.coverageViolation(selected = 3, ownedProperties = 5, propertyLimit = 2))
        assertEquals(listOf("properties"), SubscriptionCapacity(3, 0, 0).violations(2, 10, 10).map { it.resource })
    }

    @Test fun `requiring coverage refuses with the flat params of a capacity refusal`() {
        val error = assertThrows(SubscriptionFailure::class.java) { SubscriptionCapacity.requireCoverage(1, 5, 2) }
        assertEquals("SUBSCRIPTION_COVERAGE_INCOMPLETE", error.code)
        assertEquals(mapOf("resource" to "coverage", "used" to 1L, "limit" to 2), error.params)
        SubscriptionCapacity.requireCoverage(2, 5, 2)
    }
}
