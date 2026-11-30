package com.diid.stayflow.notification.adapter.outbound.realtime

import com.diid.stayflow.notification.adapter.outbound.realtime.AfterCommitNotificationUpdates
import com.diid.stayflow.notification.application.port.outbound.NotificationStreamPublisher
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.Test
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class AfterCommitNotificationUpdatesTest {
    @Test fun `rollback never publishes and committed publication runs without write transaction`() {
        val delivered = CountDownLatch(1)
        var transactionVisible: Boolean? = null
        AfterCommitNotificationUpdates(
            NotificationStreamPublisher { _, _ ->
                transactionVisible = TransactionSynchronizationManager.isActualTransactionActive()
                delivered.countDown()
            },
        ).use { updates ->
            TransactionSynchronizationManager.initSynchronization()
            TransactionSynchronizationManager.setActualTransactionActive(true)
            try {
                updates.changed("hotel", NotificationRecipient.staff("staff"))
                assertFalse(delivered.await(100, TimeUnit.MILLISECONDS))
                // A rollback never calls afterCommit.
                TransactionSynchronizationManager.getSynchronizations().forEach { it.afterCompletion(1) }
                assertFalse(delivered.await(100, TimeUnit.MILLISECONDS))
                TransactionSynchronizationManager.clearSynchronization()
                TransactionSynchronizationManager.initSynchronization()
                updates.changed("hotel", NotificationRecipient.staff("staff"))
                TransactionSynchronizationManager.getSynchronizations().forEach { it.afterCommit() }
                assertTrue(delivered.await(2, TimeUnit.SECONDS))
                assertEquals(false, transactionVisible)
            } finally {
                TransactionSynchronizationManager.clearSynchronization()
                TransactionSynchronizationManager.setActualTransactionActive(false)
            }
        }
    }

    @Test fun `subscriber failure cannot fail a committed mutation`() {
        val called = CountDownLatch(1)
        AfterCommitNotificationUpdates(
            NotificationStreamPublisher {
                _,
                _,
                ->
                called.countDown()
                error("broken subscriber")
            },
        ).use { updates ->
            TransactionSynchronizationManager.initSynchronization()
            TransactionSynchronizationManager.setActualTransactionActive(true)
            try {
                updates.changed("hotel", NotificationRecipient.staff("staff"))
                assertDoesNotThrow { TransactionSynchronizationManager.getSynchronizations().forEach { it.afterCommit() } }
                assertTrue(called.await(2, TimeUnit.SECONDS))
            } finally {
                TransactionSynchronizationManager.clearSynchronization()
                TransactionSynchronizationManager.setActualTransactionActive(false)
            }
        }
    }
}
