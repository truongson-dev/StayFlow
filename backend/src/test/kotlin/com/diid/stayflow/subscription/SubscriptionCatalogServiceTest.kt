package com.diid.stayflow.subscription

import com.diid.stayflow.subscription.application.port.outbound.SubscriptionAccess
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionActor
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.service.SubscriptionCatalogService
import com.diid.stayflow.subscription.domain.model.OwnerSubscription
import com.diid.stayflow.subscription.domain.model.SubscriptionPlan
import com.diid.stayflow.subscription.domain.model.SubscriptionPlanPrice
import com.diid.stayflow.subscription.domain.model.SubscriptionPropertyUsage
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.Instant

class SubscriptionCatalogServiceTest {
    private val access = mock(SubscriptionAccess::class.java)
    private val repository = mock(SubscriptionRepository::class.java)
    private val work =
        object : SubscriptionUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }
    private val service = SubscriptionCatalogService(work, access, repository)
    private val available = SubscriptionPlan("pro-v1", "PRO", "Pro", 1, 50, 20, listOf(SubscriptionPlanPrice(1, 390000)))
    private val assigned = available.copy(versionId = "business-v3", code = "BUSINESS", name = "Business", revision = 3, available = false)
    private val unrelated = available.copy(versionId = "legacy-v1", code = "LEGACY", available = false)

    private fun actor(
        type: String,
        id: String = "owner",
    ) {
        `when`(access.current()).thenReturn(SubscriptionActor(type, id))
        `when`(repository.catalog()).thenReturn(listOf(available, assigned, unrelated))
    }

    @Test fun `Owner retains current details of assigned retired plan without seeing unrelated retired plans`() {
        actor("OWNER")
        `when`(repository.subscriptions("owner")).thenReturn(
            listOf(
                OwnerSubscription(
                    "sub",
                    "owner",
                    "BUSINESS",
                    "assignment-revision",
                    setOf("hotel"),
                    null,
                    null,
                    null,
                    "admin",
                    Instant.EPOCH,
                ),
            ),
        )
        val plans = service.catalog()
        assertEquals(listOf("PRO", "BUSINESS"), plans.map { it.code })
        assertEquals("business-v3", plans.last().versionId)
        assertEquals(3, plans.last().revision)
        assertEquals(false, plans.last().available)
        verify(repository).subscriptions("owner")
    }

    @Test fun `Owner without subscriptions sees only plans available for new supply`() {
        actor("OWNER", "other-owner")
        `when`(repository.subscriptions("other-owner")).thenReturn(emptyList())
        assertEquals(listOf("PRO"), service.catalog().map { it.code })
        verify(repository).subscriptions("other-owner")
    }

    @Test fun `Agency sees only available plans`() {
        actor("AGENCY", "agency")
        assertEquals(listOf("PRO"), service.catalog().map { it.code })
    }

    @Test fun `Admin can manage all plans including unavailable ones`() {
        actor("ADMIN", "admin")
        assertEquals(listOf("PRO", "BUSINESS", "LEGACY"), service.catalog().map { it.code })
    }

    @Test fun `scoped Agency catalog preserves retired components of the managed subscription`() {
        actor("AGENCY", "agency")
        val component =
            available.copy(
                versionId = "feature-v1",
                code = "SERVICES",
                kind = "FEATURE",
                propertyLimit = 0,
                roomLimit = 0,
                staffLimit = 0,
                available = false,
            )
        val foundation = available.copy(versionId = "base-v1", code = "BASE", kind = "BASE")
        `when`(
            repository.catalog(),
        ).thenReturn(listOf(available, assigned.copy(componentCodes = setOf("SERVICES")), unrelated, component, foundation))
        // The plan belongs to the Owner of the hotel being looked at, whether or not that hotel is covered yet.
        `when`(access.usage(SubscriptionActor("AGENCY", "agency"), "hotel")).thenReturn(SubscriptionPropertyUsage("hotel", "owner", 1, 1))
        `when`(repository.subscriptionOfOwner("owner")).thenReturn(
            OwnerSubscription(
                "sub",
                "owner",
                "BUSINESS",
                "revision",
                setOf("hotel", "second"),
                null,
                null,
                null,
                "admin",
                Instant.EPOCH,
                configured = true,
            ),
        )
        assertEquals(setOf("PRO", "BUSINESS", "SERVICES", "BASE"), service.catalog("hotel").map { it.code }.toSet())
        verify(access).propertyAgency(SubscriptionActor("AGENCY", "agency"), "second")
    }
}
