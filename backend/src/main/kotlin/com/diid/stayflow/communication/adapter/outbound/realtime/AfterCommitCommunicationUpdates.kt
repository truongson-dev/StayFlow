package com.diid.stayflow.communication.adapter.outbound.realtime

import com.diid.stayflow.communication.application.port.outbound.CommunicationStreamPublisher
import com.diid.stayflow.communication.application.port.outbound.CommunicationUpdates
import org.slf4j.LoggerFactory
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.ThreadFactory
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit

/** Provider callbacks run outside the completed write transaction and cannot undo a committed message. */
class AfterCommitCommunicationUpdates(
    private val publisher: CommunicationStreamPublisher,
) : CommunicationUpdates,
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
                Thread(runnable, "communication-updates").also { it.isDaemon = true }
            },
            ThreadPoolExecutor.AbortPolicy(),
        )

    override fun changed(
        accommodationId: String,
        channelId: String,
    ) {
        check(TransactionSynchronizationManager.isActualTransactionActive())
        TransactionSynchronizationManager.registerSynchronization(
            object : TransactionSynchronization {
                override fun afterCommit() {
                    try {
                        executor.execute {
                            try {
                                publisher.publish(accommodationId, channelId)
                            } catch (failure: Exception) {
                                logger.warn("Communication update publication failed; clients must resync", failure)
                            }
                        }
                    } catch (_: RejectedExecutionException) {
                        logger.warn("Communication update queue is full; next stream refresh will resync")
                    }
                }
            },
        )
    }

    override fun close() {
        executor.shutdownNow()
    }
}
