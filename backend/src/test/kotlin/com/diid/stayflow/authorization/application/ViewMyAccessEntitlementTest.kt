package com.diid.stayflow.authorization.application

import com.diid.stayflow.authorization.adapter.inbound.web.mapper.AuthorizationWebMapper
import com.diid.stayflow.authorization.adapter.outbound.crosscontext.SubscriptionEntitlementAdapter
import com.diid.stayflow.authorization.application.port.outbound.ActorContext
import com.diid.stayflow.authorization.application.port.outbound.ActorContextReader
import com.diid.stayflow.authorization.application.port.outbound.AuthorizationUnitOfWork
import com.diid.stayflow.authorization.application.port.outbound.PropertyContextReader
import com.diid.stayflow.authorization.application.port.outbound.PropertyEntitlementReader
import com.diid.stayflow.authorization.application.port.outbound.StaffDutyReader
import com.diid.stayflow.authorization.application.query.ViewMyAccessQuery
import com.diid.stayflow.authorization.application.service.AuthorizationGuard
import com.diid.stayflow.authorization.application.service.ViewMyAccessService
import com.diid.stayflow.authorization.domain.model.AccessSnapshot
import com.diid.stayflow.authorization.domain.model.AuthorizationActor
import com.diid.stayflow.authorization.domain.model.AuthorizationActorType
import com.diid.stayflow.authorization.domain.model.AuthorizationPropertyContext
import com.diid.stayflow.authorization.domain.model.Permission
import com.diid.stayflow.authorization.domain.model.StaffAccess
import com.diid.stayflow.authorization.domain.port.outbound.PermissionRepository
import com.diid.stayflow.authorization.domain.port.outbound.StaffAccessRepository
import com.diid.stayflow.authorization.domain.service.AuthorizationPolicy
import com.diid.stayflow.authorization.domain.service.EffectiveAccessPolicy
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUsage
import com.diid.stayflow.subscription.application.service.ReadPropertyEntitlementsService
import com.diid.stayflow.subscription.domain.model.OwnerTrial
import com.diid.stayflow.subscription.domain.model.SubscriptionPlan
import com.diid.stayflow.subscription.domain.model.SubscriptionPlanPrice
import com.diid.stayflow.subscription.domain.port.outbound.SubscriptionRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class ViewMyAccessEntitlementTest {
    @Test fun `plan changes filter permission delegation and shift hints together without rewriting staff grants`() {
        val actor = AuthorizationActor(AuthorizationActorType.STAFF, "staff", "hotel")
        val raw = AccessSnapshot(setOf("receptionist"), setOf("read", "operate"), setOf("read", "operate"))
        val staff = StaffAccess.rehydrate("staff", "hotel", 7, raw, Instant.EPOCH, Instant.EPOCH)
        val accesses =
            object : StaffAccessRepository {
                override fun find(
                    staffId: String,
                    accommodationId: String,
                    lock: Boolean,
                ) = staff

                override fun create(access: StaffAccess) = error("Read only")

                override fun save(
                    access: StaffAccess,
                    expectedRevision: Long,
                ) = error("Read only")
            }
        val catalog =
            object : PermissionRepository {
                override fun findAll() =
                    listOf(
                        Permission("read", "property", "Read", null, true, true),
                        Permission("operate", "booking", "Operate", null, true, true, true),
                    )
            }
        val actors =
            object : ActorContextReader {
                override fun find(
                    actor: AuthorizationActor,
                    lock: Boolean,
                ) = ActorContext(actor, true)
            }
        val properties =
            object : PropertyContextReader {
                override fun find(
                    accommodationId: String,
                    lock: Boolean,
                ) = AuthorizationPropertyContext("hotel", "owner", true, true)
            }
        var plan: Set<String>? = setOf("read", "operate")
        var reads = 0
        val guard =
            AuthorizationGuard(
                actors,
                properties,
                catalog,
                accesses,
                AuthorizationPolicy(),
                StaffDutyReader { _, _, _ -> false },
                PropertyEntitlementReader { _, _ ->
                    reads++
                    plan
                },
            )
        val work =
            object : AuthorizationUnitOfWork {
                override fun <T> execute(block: () -> T): T = block()
            }
        val service = ViewMyAccessService(work, guard, accesses, catalog, EffectiveAccessPolicy())
        val query = ViewMyAccessQuery(actor, "hotel")
        val subscribed = service.execute(query)
        assertEquals("USABLE", subscribed.subscriptionState)
        assertEquals(setOf("read", "operate"), subscribed.permissionCodes)
        assertEquals(setOf("operate"), subscribed.requiresWorkShiftCodes)
        plan = setOf("read")
        val restricted = service.execute(query)
        assertEquals(setOf("read"), restricted.permissionCodes)
        assertEquals(setOf("read"), restricted.delegatablePermissionCodes)
        assertEquals(emptySet<String>(), restricted.requiresWorkShiftCodes)
        plan = emptySet()
        val uncovered = service.execute(query)
        assertEquals("USABLE", uncovered.subscriptionState)
        assertEquals(emptySet<String>(), uncovered.permissionCodes)
        assertEquals(emptySet<String>(), uncovered.delegatablePermissionCodes)
        assertEquals(emptySet<String>(), uncovered.requiresWorkShiftCodes)
        plan = null
        val required = service.execute(query)
        assertEquals(emptySet<String>(), required.permissionCodes)
        assertEquals("SUBSCRIPTION_REQUIRED", required.subscriptionState)
        plan = setOf("read", "operate")
        assertEquals(subscribed, service.execute(query))
        assertEquals(5, reads)
        assertEquals(raw, staff.snapshot)
        assertEquals(7L, staff.revision)
    }

    @Test fun `Owner Manager and Staff read the server plan state from subscription through the web mapper`() {
        val repository = mock(SubscriptionRepository::class.java)
        val usage = mock(SubscriptionUsage::class.java)
        `when`(usage.owner("hotel")).thenReturn("owner")
        val plan = SubscriptionPlan("trial", "TRIAL", "Trial", null, null, null, emptyList(), available = false)
        val business =
            SubscriptionPlan(
                "business",
                "BUSINESS",
                "Business",
                1,
                100,
                50,
                listOf(SubscriptionPlanPrice(1, 0)),
                permissionCodes = setOf("read"),
            )
        val foundation =
            SubscriptionPlan(
                "base",
                "BASE",
                "Foundation",
                1,
                20,
                5,
                emptyList(),
                available = false,
                kind = "BASE",
            )
        `when`(repository.catalog()).thenReturn(listOf(foundation, business, plan))
        val subscription = requireNotNull(OwnerTrial.start("owner", "hotel", false, Instant.EPOCH, "sub", "revision"))
        val work =
            object : AuthorizationUnitOfWork {
                override fun <T> execute(block: () -> T): T = block()
            }
        val subscriptionWork =
            object : SubscriptionUnitOfWork {
                override fun <T> execute(block: () -> T): T = block()
            }
        val catalog =
            object : PermissionRepository {
                override fun findAll() = listOf(Permission("read", "property", "Read", null, true, true))
            }
        val actors =
            object : ActorContextReader {
                override fun find(
                    actor: AuthorizationActor,
                    lock: Boolean,
                ) = ActorContext(actor, true)
            }
        val properties =
            object : PropertyContextReader {
                override fun find(
                    accommodationId: String,
                    lock: Boolean,
                ) = AuthorizationPropertyContext("hotel", "owner", true, true)
            }
        for (role in listOf("OWNER", "manager", "receptionist")) {
            val actor =
                AuthorizationActor(
                    if (role == "OWNER") AuthorizationActorType.OWNER else AuthorizationActorType.STAFF,
                    if (role == "OWNER") "owner" else "staff",
                    "hotel",
                )
            val accesses = mock(StaffAccessRepository::class.java)
            `when`(accesses.find("staff", "hotel", false)).thenReturn(
                StaffAccess.rehydrate(
                    "staff",
                    "hotel",
                    7,
                    AccessSnapshot(setOf(role), setOf("read"), emptySet()),
                    Instant.EPOCH,
                    Instant.EPOCH,
                ),
            )
            for ((assigned, now, expected) in listOf(
                Triple(null, Instant.EPOCH, "SUBSCRIPTION_REQUIRED"),
                Triple(subscription, subscription.expiresAt.minusNanos(1), "USABLE"),
                Triple(subscription, subscription.expiresAt, "SUBSCRIPTION_EXPIRED"),
                Triple(subscription, subscription.expiresAt.plusNanos(1), "SUBSCRIPTION_EXPIRED"),
            )) {
                `when`(repository.subscriptionForProperty("hotel")).thenReturn(assigned)
                val read =
                    ReadPropertyEntitlementsService(
                        subscriptionWork,
                        repository,
                        usage,
                        Clock.fixed(now, ZoneOffset.UTC),
                    )
                val guard =
                    AuthorizationGuard(
                        actors,
                        properties,
                        catalog,
                        accesses,
                        AuthorizationPolicy(),
                        StaffDutyReader { _, _, _ -> false },
                        SubscriptionEntitlementAdapter(read),
                    )
                val result =
                    ViewMyAccessService(work, guard, accesses, catalog, EffectiveAccessPolicy())
                        .execute(ViewMyAccessQuery(actor, "hotel"))
                assertEquals(expected, result.subscriptionState, role)
                assertEquals(expected, AuthorizationWebMapper().mine(result).subscriptionState)
                if (expected != "USABLE") assertEquals(emptySet<String>(), result.permissionCodes)
            }
        }
    }
}
