package com.diid.stayflow.subscription

import com.diid.stayflow.subscription.application.command.AssignSubscriptionCommand
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionActor
import com.diid.stayflow.subscription.application.port.outbound.SubscriptionUnitOfWork
import com.diid.stayflow.subscription.application.service.OwnerSubscriptionsService
import com.diid.stayflow.subscription.domain.model.OwnerSubscription
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.ZoneOffset

class OwnerSubscriptionsServiceTest {
    @Test fun `Admin may replace a trial or configured choice using the change term`() {
        for (current in listOf(PurchaseFixture.trial(), PurchaseFixture.paid("PRO", 3))) {
            val repository = PurchaseFixture.Repository(current)
            val work =
                object : SubscriptionUnitOfWork {
                    override fun <T> execute(block: () -> T): T = block()
                }
            val service =
                OwnerSubscriptionsService(
                    work,
                    PurchaseFixture.Access(SubscriptionActor("ADMIN", "admin")),
                    repository,
                    Clock.fixed(PurchaseFixture.now, ZoneOffset.UTC),
                )
            service.assign(AssignSubscriptionCommand(current.id, current.revision, "BUSINESS", listOf("first"), null, null, null, 3))
            val (saved, revision) = repository.saved.single()
            assertEquals(current.revision, revision)
            assertEquals(current.id, saved.id)
            assertFalse(saved.configured)
            assertEquals(PurchaseFixture.now, saved.startsAt)
            assertEquals(OwnerSubscription.expiry(PurchaseFixture.now, 3), saved.expiresAt)
        }
    }
}
