package com.diid.stayflow.communication.adapter.outbound.realtime

import com.diid.stayflow.communication.adapter.outbound.realtime.AfterCommitCommunicationUpdates
import com.diid.stayflow.communication.application.port.outbound.CommunicationStreamPublisher
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.Test
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class AfterCommitCommunicationUpdatesTest {
    @Test fun `rollback never publishes and committed publication runs without write transaction`() {
        val delivered = CountDownLatch(1)
        var transactionVisible: Boolean? = null
        AfterCommitCommunicationUpdates(
            CommunicationStreamPublisher { _, _ ->
                transactionVisible = TransactionSynchronizationManager.isActualTransactionActive()
                delivered.countDown()
            },
        ).use { updates ->
            TransactionSynchronizationManager.initSynchronization()
            TransactionSynchronizationManager.setActualTransactionActive(true)
            try {
                updates.changed("hotel", "channel")
                assertFalse(delivered.await(100, TimeUnit.MILLISECONDS))
                // A rollback never calls afterCommit.
                TransactionSynchronizationManager.getSynchronizations().forEach { it.afterCompletion(1) }
                assertFalse(delivered.await(100, TimeUnit.MILLISECONDS))
                TransactionSynchronizationManager.clearSynchronization()
                TransactionSynchronizationManager.initSynchronization()
                updates.changed("hotel", "channel")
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
        AfterCommitCommunicationUpdates(
            CommunicationStreamPublisher {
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
                updates.changed("hotel", "channel")
                assertDoesNotThrow { TransactionSynchronizationManager.getSynchronizations().forEach { it.afterCommit() } }
                assertTrue(called.await(2, TimeUnit.SECONDS))
            } finally {
                TransactionSynchronizationManager.clearSynchronization()
                TransactionSynchronizationManager.setActualTransactionActive(false)
            }
        }
    }
}
