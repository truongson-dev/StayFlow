package com.diid.stayflow.subscription

import com.diid.stayflow.authorization.adapter.outbound.crosscontext.SubscriptionEntitlementAdapter
import com.diid.stayflow.authorization.application.port.outbound.PropertySubscriptionLock
import com.diid.stayflow.subscription.application.port.inbound.ReadPropertyEntitlementsUseCase
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUsage
import com.diid.stayflow.subscription.application.result.PropertyEntitlementsResult
import com.diid.stayflow.subscription.application.result.SubscriptionContextException
import com.diid.stayflow.subscription.application.service.EnforceSubscriptionCapacityService
import com.diid.stayflow.subscription.application.service.ReadPropertyEntitlementsService
import com.diid.stayflow.subscription.domain.model.OwnerSubscription
import com.diid.stayflow.subscription.domain.model.SubscriptionPlan
import com.diid.stayflow.subscription.domain.model.SubscriptionPlanPrice
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class SubscriptionRequiredTest {
    private val repository = mock(SubscriptionRepository::class.java)
    private val usage = mock(SubscriptionUsage::class.java)
    private val work =
        object : SubscriptionUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()
        }
    private val clock = Clock.fixed(Instant.EPOCH, ZoneOffset.UTC)
    private val entitlement = ReadPropertyEntitlementsService(work, repository, usage, clock)

    /** Every combo carries the mandatory foundation, so a catalog always holds it (unpriced until the Admin opens it). */
    private val foundation =
        SubscriptionPlan(
            "base-v1",
            "BASE",
            "Foundation",
            1,
            20,
            5,
            emptyList(),
            permissionCodes = setOf("property.accommodation.read"),
            available = false,
            kind = "BASE",
        )

    @Test fun `property without any assigned plan has no operational entitlements`() {
        `when`(usage.owner("hotel")).thenReturn("owner")
        assertEquals(PropertyEntitlementsResult("owner", null), entitlement.execute("hotel"))
    }

    @Test fun `capacity growth requires a plan even when Owner has never held a subscription`() {
        val failure =
            assertThrows(SubscriptionContextException::class.java) {
                EnforceSubscriptionCapacityService(work, repository, usage, clock).verify("hotel")
            }
        assertEquals("SUBSCRIPTION_REQUIRED", failure.code)
        assertEquals("CONFLICT", failure.kind)
    }

    @Test fun `assigned retired plan retains its latest entitlements and a missing plan grants nothing`() {
        val assigned = OwnerSubscription("sub", "owner", "PRO", "revision", setOf("hotel"), null, null, null, "admin", Instant.EPOCH)
        val plan =
            SubscriptionPlan(
                "pro-v2",
                "PRO",
                "Pro",
                1,
                50,
                20,
                listOf(SubscriptionPlanPrice(1, 390000)),
                permissionCodes = setOf("property.room.read"),
                available = false,
            )
        `when`(repository.subscriptionForProperty("hotel")).thenReturn(assigned)
        `when`(repository.catalog()).thenReturn(listOf(foundation, plan))
        assertEquals(setOf("property.accommodation.read", "property.room.read"), entitlement.execute("hotel").permissionCodes)
        `when`(repository.catalog()).thenReturn(listOf(foundation))
        assertNull(entitlement.execute("hotel").permissionCodes)
    }

    @Test fun `subscription adapter denies unassigned and mismatched owners without granting an unassigned property`() {
        var result = PropertyEntitlementsResult("owner", null)
        val adapter = SubscriptionEntitlementAdapter(ReadPropertyEntitlementsUseCase { result })
        assertNull(adapter.permissionCodes("hotel", "owner"))
        result = PropertyEntitlementsResult("owner", setOf("property.room.read"))
        assertEquals(emptySet<String>(), adapter.permissionCodes("hotel", "foreign-owner"))
        assertEquals(setOf("property.room.read"), adapter.permissionCodes("hotel", "owner"))
    }

    @Test fun `an expired subscription grants nothing and reports SUBSCRIPTION_EXPIRED from the lock instant`() {
        val start = Instant.parse("2026-01-31T10:00:00Z")
        val subscription = OwnerSubscription("sub", "owner", "PRO", "revision", setOf("hotel"), null, null, null, "admin", start)
        val plan =
            SubscriptionPlan(
                "pro-v1",
                "PRO",
                "Pro",
                1,
                50,
                20,
                listOf(SubscriptionPlanPrice(1, 390000)),
                permissionCodes = setOf("property.room.read"),
            )
        `when`(repository.subscriptionForProperty("hotel")).thenReturn(subscription)
        `when`(repository.catalog()).thenReturn(listOf(foundation, plan))
        val lock = Instant.parse("2026-02-28T10:00:00Z")
        assertEquals(lock, subscription.expiresAt)

        fun at(now: Instant) = ReadPropertyEntitlementsService(work, repository, usage, Clock.fixed(now, ZoneOffset.UTC)).execute("hotel")
        val before = at(lock.minusMillis(1))
        assertEquals(setOf("property.accommodation.read", "property.room.read"), before.permissionCodes)
        assertEquals("SUBSCRIPTION_REQUIRED", before.lockCode)
        val atLock = at(lock)
        assertNull(atLock.permissionCodes)
        assertEquals("SUBSCRIPTION_EXPIRED", atLock.lockCode)
        assertEquals(mapOf("expiresAt" to "2026-02-28T10:00:00Z"), atLock.lockParams)
        assertEquals(emptyMap<String, Any>(), before.lockParams)
        assertNull(at(lock.plusMillis(1)).permissionCodes)

        val failure =
            assertThrows(SubscriptionContextException::class.java) {
                EnforceSubscriptionCapacityService(work, repository, usage, Clock.fixed(lock, ZoneOffset.UTC)).verify("hotel")
            }
        assertEquals("SUBSCRIPTION_EXPIRED", failure.code)
        assertEquals("FORBIDDEN", failure.kind)
        assertEquals(mapOf("expiresAt" to "2026-02-28T10:00:00Z"), failure.params)
    }

    @Test fun `authorization reads the expiry lock and its expiry only for the property's own Owner`() {
        val adapter =
            SubscriptionEntitlementAdapter(
                ReadPropertyEntitlementsUseCase { PropertyEntitlementsResult("owner", null, Instant.EPOCH, true) },
            )
        assertNull(adapter.permissionCodes("hotel", "owner"))
        assertEquals(
            PropertySubscriptionLock("SUBSCRIPTION_EXPIRED", mapOf("expiresAt" to "1970-01-01T00:00:00Z")),
            adapter.lock("hotel", "owner"),
        )
        assertEquals(PropertySubscriptionLock("SUBSCRIPTION_REQUIRED"), adapter.lock("hotel", "foreign-owner"))
    }

    @Test fun `authorization snapshot observes one subscription read across a clock boundary`() {
        var reads = 0
        val adapter =
            SubscriptionEntitlementAdapter(
                ReadPropertyEntitlementsUseCase {
                    reads++
                    if (reads == 1) {
                        PropertyEntitlementsResult("owner", setOf("property.room.read"))
                    } else {
                        PropertyEntitlementsResult("owner", null, Instant.EPOCH, true)
                    }
                },
            )
        val snapshot = adapter.snapshot("hotel", "owner")
        assertEquals(setOf("property.room.read"), snapshot.permissionCodes)
        assertNull(snapshot.lock)
        assertEquals(1, reads)
        assertEquals("SUBSCRIPTION_EXPIRED", adapter.snapshot("hotel", "owner").lock?.code)
        assertEquals(2, reads)
    }
}
