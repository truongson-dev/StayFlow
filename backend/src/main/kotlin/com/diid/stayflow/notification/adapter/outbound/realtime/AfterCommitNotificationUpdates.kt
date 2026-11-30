package com.diid.stayflow.notification.adapter.outbound.realtime

import com.diid.stayflow.notification.application.port.outbound.NotificationStreamPublisher
import com.diid.stayflow.notification.application.port.outbound.NotificationUpdates
import com.diid.stayflow.notification.domain.model.NotificationRecipient
import org.slf4j.LoggerFactory
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.ThreadFactory
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/** Provider callbacks run outside the completed write transaction and cannot undo a committed notification. */
class AfterCommitNotificationUpdates(
    private val publisher: NotificationStreamPublisher,
) : NotificationUpdates,
    AutoCloseable {
    private val logger = LoggerFactory.getLogger(javaClass)
    private val executor =
        ThreadPoolExecutor(
            2,
            2,
            30,
            TimeUnit.SECONDS,
            ArrayBlockingQueue(256),
            ThreadFactory { runnable ->
                Thread(runnable, "notification-updates").also { it.isDaemon = true }
            },
            ThreadPoolExecutor.AbortPolicy(),
        )

    override fun changed(
        accommodationId: String?,
        recipient: NotificationRecipient,
    ) {
        check(TransactionSynchronizationManager.isActualTransactionActive())
        TransactionSynchronizationManager.registerSynchronization(
            object : TransactionSynchronization {
                override fun afterCommit() {
                    try {
                        executor.execute {
                            try {
                                publisher.publish(accommodationId, recipient)
                            } catch (failure: Exception) {
                                logger.warn("Notification update publication failed; clients must resync", failure)
                            }
                        }
                    } catch (_: RejectedExecutionException) {
                        logger.warn("Notification update queue is full; next stream refresh will resync")
                    }
                }
            },
        )
    }

    override fun close() {
        executor.shutdownNow()
    }
}
