package com.diid.stayflow.notification.application

import com.diid.stayflow.notification.application.port.outbound.AndroidPushTransport
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.PushDeliveryCounter
import com.diid.stayflow.notification.application.port.outbound.PushNotificationDeliveryPolicy
import com.diid.stayflow.notification.application.port.outbound.PushNotificationEligibility
import com.diid.stayflow.notification.application.port.outbound.PushSendOutcome
import com.diid.stayflow.notification.application.service.DispatchPushNotificationsService
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.NotificationPushStatus
import com.diid.stayflow.notification.domain.model.PushDelivery
import com.diid.stayflow.notification.domain.model.PushDeliveryStatus
import com.diid.stayflow.notification.domain.model.PushDevice
import com.diid.stayflow.notification.domain.port.outbound.PushRepositories
import com.diid.stayflow.notification.domain.port.outbound.PushRepository
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.mockito.ArgumentMatchers.any
import org.mockito.Mockito.doAnswer
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class DynamicPushPolicyTest {
    private val now = Instant.parse("2026-09-08T00:10:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val work =
        object : NotificationUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()

            override fun afterRollback(action: () -> Unit) {}
        }

    private inner class Fixture(
        kind: String = "TASK_AVAILABLE",
        deadline: Instant = now.minusSeconds(1),
    ) {
        var intent =
            Notification.enqueue(
                "intent",
                "hotel",
                "task",
                "staff",
                "event",
                kind,
                "Task",
                "Preview",
                deadline,
                now.minusSeconds(600),
            )
        val deliveries = linkedMapOf<String, PushDelivery>()
        val devices =
            listOf("a", "b").map {
                PushDevice.register(it, "hotel", "staff", it, "fake-registration-token-$it", now)
            }
        val repository = mock(PushRepository::class.java)
        val sent = mutableListOf<Pair<String, Instant>>()
        val counted = mutableListOf<Boolean>()
        var reads = 0
        var policy: () -> PushNotificationDeliveryPolicy = { PushNotificationDeliveryPolicy(true, now.plusSeconds(300)) }
        var outcome: (PushDevice) -> PushSendOutcome = { PushSendOutcome(true) }

        init {
            `when`(repository.due(now, 100)).thenAnswer { listOf(intent.id) }
            `when`(repository.intent("intent", true)).thenAnswer { intent }
            doAnswer {
                intent = it.getArgument(0)
                null
            }.`when`(repository).update(any(Notification::class.java) ?: intent)
            `when`(repository.deliveries("intent")).thenAnswer { deliveries.values.toList() }
            `when`(repository.devices("staff", "hotel")).thenReturn(devices)
            doAnswer {
                val delivery = it.getArgument<PushDelivery>(0)
                deliveries[delivery.id] = delivery
                null
            }.`when`(repository).save(any(PushDelivery::class.java) ?: PushDelivery.enqueue("sample", "intent", "a", now))
        }

        fun execute() =
            DispatchPushNotificationsService(
                PushRepositories {
                    if (it ==
                        NotificationAudience.STAFF
                    ) {
                        repository
                    } else {
                        mock(PushRepository::class.java)
                    }
                },
                work,
                object : PushNotificationEligibility {
                    override fun eligible(
                        accommodationId: String,
                        requestId: String,
                        staffId: String,
                        kind: String,
                    ) = error("Use current policy")

                    override fun deliveryPolicy(
                        accommodationId: String,
                        requestId: String,
                        staffId: String,
                        kind: String,
                    ): PushNotificationDeliveryPolicy {
                        reads++
                        return policy()
                    }
                },
                AndroidPushTransport { intent, device ->
                    sent += device.id to intent.expiresAt
                    outcome(device)
                },
                clock,
                metrics =
                    object : PushDeliveryCounter {
                        override fun fcm(delivered: Boolean) {
                            counted += delivered
                        }

                        override fun webPush(delivered: Boolean) = error("A staff push is not a web push")
                    },
            ).execute()
    }

    @Test fun `expired queued intent adopts extended SLA and provider gets current deadline`() {
        val f = Fixture()
        f.execute()
        assertEquals(listOf("a" to now.plusSeconds(300), "b" to now.plusSeconds(300)), f.sent)
        assertEquals(now.plusSeconds(300), f.intent.expiresAt)
        assertEquals(NotificationPushStatus.DONE, f.intent.pushStatus)
        assertEquals(3, f.reads)
    }

    @Test fun `every provider send is counted by its outcome and a send that never happened is not`() {
        val f = Fixture()
        f.outcome = { PushSendOutcome(it.id == "a") }
        f.execute()
        assertEquals(listOf(true, false), f.counted)
        val cancelled = Fixture(deadline = now.plusSeconds(300))
        cancelled.policy = { PushNotificationDeliveryPolicy(true, now) }
        cancelled.execute()
        assertTrue(cancelled.counted.isEmpty())
    }

    @Test fun `shortened deadline cancels pending notification before enrollment or provider send`() {
        val f = Fixture(deadline = now.plusSeconds(300))
        f.policy = { PushNotificationDeliveryPolicy(true, now) }
        f.execute()
        assertEquals(NotificationPushStatus.CANCELLED, f.intent.pushStatus)
        assertEquals(now, f.intent.expiresAt)
        assertTrue(f.deliveries.isEmpty())
        assertTrue(f.sent.isEmpty())
    }

    @Test fun `disabled reminder cancels previously queued deliveries`() {
        val f = Fixture("TASK_REMINDER", now.plusSeconds(300))
        f.devices.forEach { f.deliveries[it.id] = PushDelivery.enqueue(it.id, "intent", it.id, now) }
        f.policy = { PushNotificationDeliveryPolicy(false, now.plusSeconds(300)) }
        f.execute()
        assertEquals(NotificationPushStatus.CANCELLED, f.intent.pushStatus)
        assertTrue(f.sent.isEmpty())
        assertTrue(f.deliveries.values.all { it.attempts == 0 })
    }

    @Test fun `policy change between devices is checked before sending next device`() {
        val f = Fixture("TASK_REMINDER")
        f.outcome = {
            f.policy = { PushNotificationDeliveryPolicy(false, now.plusSeconds(300)) }
            PushSendOutcome(true)
        }
        f.execute()
        assertEquals(listOf("a"), f.sent.map { it.first })
        assertEquals(NotificationPushStatus.CANCELLED, f.intent.pushStatus)
        assertEquals(1, f.deliveries.values.count { it.status == PushDeliveryStatus.SENT })
    }

    @Test fun `each device gets refreshed TTL while delivered devices remain suppressed`() {
        val f = Fixture()
        f.deliveries["old-a"] = PushDelivery.enqueue("old-a", "intent", "a", now).succeeded("delivered", now)
        f.policy = { PushNotificationDeliveryPolicy(true, now.plusSeconds(if (f.reads == 1) 300 else 120)) }
        f.execute()
        assertEquals(listOf("b" to now.plusSeconds(120)), f.sent)
        assertEquals(NotificationPushStatus.DONE, f.intent.pushStatus)
        assertEquals(1, f.deliveries["old-a"]!!.attempts)
    }

    @Test fun `done and cancelled intents cannot be resurrected by extension`() {
        for (cancelled in listOf(true, false)) {
            val f = Fixture()
            f.intent =
                if (cancelled) {
                    f.intent.cancel()
                } else {
                    f.intent.afterAttempt(listOf(PushDelivery.enqueue("done", "intent", "a", now).succeeded("ok", now)), now)
                }
            val before = f.intent
            f.execute()
            assertSame(before, f.intent)
            assertEquals(0, f.reads)
            assertTrue(f.sent.isEmpty())
            assertSame(before, f.intent.reviseExpiry(now.plusSeconds(600)))
        }
    }

    @Test fun `policy outage leaves expired intent pending for retry without delivery attempts`() {
        val f = Fixture()
        val before = f.intent
        f.policy = { error("Temporary configuration outage") }
        f.execute()
        assertSame(before, f.intent)
        assertEquals(NotificationPushStatus.PENDING, f.intent.pushStatus)
        assertTrue(f.sent.isEmpty())
        assertTrue(f.deliveries.isEmpty())
    }

    @Test fun `assigned notification retains transport expiry when task policy has no replacement`() {
        val f = Fixture("TASK_ASSIGNED", now.plusSeconds(60))
        f.policy = { PushNotificationDeliveryPolicy(true) }
        f.execute()
        assertTrue(f.sent.all { it.second == now.plusSeconds(60) })
        assertEquals(NotificationPushStatus.DONE, f.intent.pushStatus)
    }
}
