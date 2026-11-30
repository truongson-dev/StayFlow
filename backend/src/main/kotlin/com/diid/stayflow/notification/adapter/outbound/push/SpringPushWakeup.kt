package com.diid.stayflow.notification.adapter.outbound.push
import com.diid.stayflow.notification.application.port.inbound.DispatchPushNotificationsUseCase
import com.diid.stayflow.notification.application.port.outbound.PushWakeup
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.ObjectProvider
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class SpringPushWakeup(
    private val dispatcher: ObjectProvider<DispatchPushNotificationsUseCase>,
) : PushWakeup,
    AutoCloseable {
    private val running = AtomicBoolean(false)
    private val executor = Executors.newSingleThreadExecutor { r -> Thread(r, "notification-fcm").apply { isDaemon = true } }
    private val log = LoggerFactory.getLogger(javaClass)

    override fun afterCommit() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(
                object : TransactionSynchronization {
                    override fun afterCommit() {
                        schedule()
                    }
                },
            )
        } else {
            schedule()
        }
    }

    private fun schedule() {
        if (!running.compareAndSet(false, true)) return
        try {
            executor.execute {
                try {
                    dispatcher.getObject().execute()
                } catch (e: Exception) {
                    log.warn("FCM dispatch will retry: {}", e.javaClass.simpleName)
                } finally {
                    running.set(false)
                }
            }
        } catch (_: RejectedExecutionException) {
            running.set(false)
            log.info("FCM wakeup deferred until the next process start")
        }
    }

    /**
     * Wait for work already submitted to this worker. Callers must stop producing
     * notifications first; this barrier does not prevent future submissions.
     * A timeout or caller interruption is propagated to the caller.
     */
    fun awaitIdle(
        timeout: Long,
        unit: TimeUnit,
    ) {
        executor.submit {}.get(timeout, unit)
    }

    override fun close() {
        executor.shutdownNow()
    }
}
