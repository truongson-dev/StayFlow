package com.diid.stayflow.notification.application

import com.diid.stayflow.notification.adapter.outbound.crosscontext.TaskNotificationEligibilityAdapter
import com.diid.stayflow.notification.application.command.CancelTaskNotificationsCommand
import com.diid.stayflow.notification.application.command.EnqueueStaffNotificationCommand
import com.diid.stayflow.notification.application.port.outbound.AndroidPushTransport
import com.diid.stayflow.notification.application.port.outbound.NotificationUnitOfWork
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.application.port.outbound.PushNotificationDeliveryPolicy
import com.diid.stayflow.notification.application.port.outbound.PushSendOutcome
import com.diid.stayflow.notification.application.port.outbound.PushWakeup
import com.diid.stayflow.notification.application.port.outbound.RuntimeTelemetry
import com.diid.stayflow.notification.application.result.NotificationOperationException
import com.diid.stayflow.notification.application.result.NotificationOperationFailureKind
import com.diid.stayflow.notification.application.service.CancelTaskNotificationsService
import com.diid.stayflow.notification.application.service.DispatchPushNotificationsService
import com.diid.stayflow.notification.application.service.EnqueueStaffNotificationService
import com.diid.stayflow.notification.application.service.NotificationBoundary
import com.diid.stayflow.notification.domain.exception.NotificationFailure
import com.diid.stayflow.notification.domain.exception.NotificationFailureKind
import com.diid.stayflow.notification.domain.model.Notification
import com.diid.stayflow.notification.domain.model.NotificationAudience
import com.diid.stayflow.notification.domain.model.NotificationPushStatus
import com.diid.stayflow.notification.domain.port.outbound.NotificationInboxRepository
import com.diid.stayflow.notification.domain.port.outbound.PushRepositories
import com.diid.stayflow.notification.domain.port.outbound.PushRepository
import com.diid.stayflow.task.application.port.inbound.ReadTaskNotificationDeliveryPolicyUseCase
import com.diid.stayflow.task.application.result.TaskNotificationDeliveryPolicyResult
import com.diid.stayflow.task.application.result.TaskOperationException
import com.diid.stayflow.task.application.result.TaskOperationFailureKind
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertSame
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.mockito.Mockito.doThrow
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.verifyNoMoreInteractions
import org.mockito.Mockito.`when`
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class NotificationErrorContractTest {
    private val now = Instant.parse("2026-09-07T00:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val repository = mock(PushRepository::class.java)
    private val boundary = NotificationBoundary()
    private val work =
        object : NotificationUnitOfWork {
            override fun <T> execute(block: () -> T): T = block()

            override fun afterRollback(action: () -> Unit) {}
        }
    private val request =
        EnqueueStaffNotificationCommand("hotel", "task", "event", "TASK_AVAILABLE", setOf("staff"), "Task", "Preview", now.plusSeconds(60))

    @Test fun `invalid notification emits public error before repository or wakeup`() {
        var wakeups = 0
        val service = EnqueueStaffNotificationService(repository, work, PushWakeup { wakeups++ }, clock, boundary)
        val failure = assertThrows(NotificationOperationException::class.java) { service.execute(request.copy(kind = "INVALID")) }
        assertEquals(NotificationOperationFailureKind.INVALID_INPUT, failure.kind)
        verifyNoInteractions(repository)
        assertEquals(0, wakeups)
    }

    @Test fun `enqueue maps domain error and preserves unexpected failure`() {
        val failure = NotificationFailure("PUSH_CONFLICT", NotificationFailureKind.CONFLICT, "Intent conflict")
        val failingWork =
            object : NotificationUnitOfWork {
                override fun <T> execute(block: () -> T): T = throw failure

                override fun afterRollback(action: () -> Unit) {}
            }
        val service = EnqueueStaffNotificationService(repository, failingWork, PushWakeup {}, clock, boundary)
        val translated = assertThrows(NotificationOperationException::class.java) { service.execute(request) }
        assertEquals(NotificationOperationFailureKind.CONFLICT, translated.kind)
        assertEquals("PUSH_CONFLICT", translated.code)
        val unexpected = IllegalStateException("Unexpected storage failure")
        val failingWakeup = EnqueueStaffNotificationService(repository, work, PushWakeup { throw unexpected }, clock, boundary)
        assertSame(unexpected, assertThrows(IllegalStateException::class.java) { failingWakeup.execute(request) })
    }

    @Test fun `cancellation maps local failures to the public communication error`() {
        val kinds = setOf("TASK_AVAILABLE")
        doThrow(NotificationFailure("PUSH_UNAVAILABLE", NotificationFailureKind.UNAVAILABLE, "Cannot cancel"))
            .`when`(repository)
            .cancel("hotel", "task", kinds, now)
        val failure =
            assertThrows(NotificationOperationException::class.java) {
                CancelTaskNotificationsService(
                    repository,
                    mock(NotificationInboxRepository::class.java),
                    work,
                    NotificationUpdates { _, _ -> },
                    clock,
                    boundary,
                ).execute(CancelTaskNotificationsCommand("hotel", "task", kinds))
            }
        assertEquals(NotificationOperationFailureKind.UNAVAILABLE, failure.kind)
        assertEquals("PUSH_UNAVAILABLE", failure.code)
    }

    @Test fun `task errors translate every public failure kind and never masquerade as ineligible`() {
        val mappings =
            mapOf(
                TaskOperationFailureKind.INVALID_INPUT to NotificationFailureKind.INVALID_INPUT,
                TaskOperationFailureKind.PAYLOAD_TOO_LARGE to NotificationFailureKind.INVALID_INPUT,
                TaskOperationFailureKind.UNAUTHENTICATED to NotificationFailureKind.UNAUTHENTICATED,
                TaskOperationFailureKind.FORBIDDEN to NotificationFailureKind.FORBIDDEN,
                TaskOperationFailureKind.NOT_FOUND to NotificationFailureKind.NOT_FOUND,
                TaskOperationFailureKind.CONFLICT to NotificationFailureKind.CONFLICT,
                TaskOperationFailureKind.UNAVAILABLE to NotificationFailureKind.UNAVAILABLE,
            )
        assertEquals(TaskOperationFailureKind.entries.toSet(), mappings.keys)
        for ((remote, local) in mappings) {
            val adapter =
                TaskNotificationEligibilityAdapter(
                    ReadTaskNotificationDeliveryPolicyUseCase {
                        throw TaskOperationException("TASK_ERROR", remote, "Remote detail")
                    },
                )
            val failure = assertThrows(NotificationFailure::class.java) { adapter.eligible("hotel", "task", "staff", "TASK_AVAILABLE") }
            assertEquals(local, failure.kind)
            assertEquals("NOTIFICATION_TASK_${local.name}", failure.code)
            assertFalse(failure.message!!.contains("Remote detail"))
        }
        assertFalse(
            TaskNotificationEligibilityAdapter(
                ReadTaskNotificationDeliveryPolicyUseCase {
                    TaskNotificationDeliveryPolicyResult(false, null)
                },
            ).eligible("hotel", "task", "staff", "TASK_AVAILABLE"),
        )
    }

    @Test fun `eligibility provider failure retains pending intent and records retry without sending`() {
        val intent =
            Notification.enqueue(
                "intent",
                "hotel",
                "task",
                "staff",
                "event",
                "TASK_AVAILABLE",
                "Task",
                "Preview",
                now.plusSeconds(60),
                now,
            )
        `when`(repository.due(now, 100)).thenReturn(listOf(intent.id))
        `when`(repository.intent(intent.id, true)).thenReturn(intent)
        val adapter =
            TaskNotificationEligibilityAdapter(
                ReadTaskNotificationDeliveryPolicyUseCase {
                    throw TaskOperationException("TASK_UNAVAILABLE", TaskOperationFailureKind.UNAVAILABLE, "Unavailable")
                },
            )
        var sends = 0
        val failures = mutableListOf<String>()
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
            adapter,
            AndroidPushTransport { _, _ ->
                sends++
                PushSendOutcome(true)
            },
            clock,
            RuntimeTelemetry { _, id, code -> failures += "$id:$code" },
        ).execute()
        assertEquals(0, sends)
        assertEquals(listOf("intent:NotificationFailure"), failures)
        verify(repository).due(now, 100)
        verify(repository).intent(intent.id, true)
        verifyNoMoreInteractions(repository)
    }

    @Test fun `task delivery policy maps current deadline into local port contract`() {
        val expiry = now.plusSeconds(900)
        val adapter =
            TaskNotificationEligibilityAdapter(
                ReadTaskNotificationDeliveryPolicyUseCase {
                    assertEquals("hotel", it.accommodationId)
                    assertEquals("task", it.requestId)
                    assertEquals("staff", it.staffId)
                    assertEquals("TASK_REMINDER", it.kind)
                    TaskNotificationDeliveryPolicyResult(true, expiry)
                },
            )
        assertEquals(
            PushNotificationDeliveryPolicy(true, expiry),
            adapter.deliveryPolicy("hotel", "task", "staff", "TASK_REMINDER"),
        )
    }
}
