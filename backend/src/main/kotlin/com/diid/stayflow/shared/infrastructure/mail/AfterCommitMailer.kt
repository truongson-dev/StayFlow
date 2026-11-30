package com.diid.stayflow.shared.infrastructure.mail

import org.slf4j.LoggerFactory
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.time.Duration
import java.util.concurrent.Executor

/**
 * The one way a business action sends mail. [send] inside a transaction queues the mail only after commit, so a rolled-back
 * action never mails anyone; outside a transaction there is nothing to wait for and it is queued at once.
 *
 * Each mail is its own job on the bounded [executor] (use an AbortPolicy queue so SMTP never runs on the request thread) and
 * is tried up to [attempts] times with [backoff] pauses between tries, so one bad recipient never delays or blocks another.
 * The queue is in memory: a mail lost on restart is not recovered, and delivery never fails the action it reports.
 * Logs carry neither addresses nor transport details. Every mail ends in exactly one [MailDeliveryObserver] report.
 */
class AfterCommitMailer(
    private val transport: MailTransport,
    private val executor: Executor,
    private val attempts: Int = ATTEMPTS,
    private val backoff: Duration = BACKOFF,
    private val pause: (Duration) -> Unit = { Thread.sleep(it.toMillis()) },
    private val observer: MailDeliveryObserver = MailDeliveryObserver.NONE,
) {
    private val logger = LoggerFactory.getLogger(javaClass)

    init {
        require(attempts >= 1) { "A mail needs at least one attempt" }
    }

    fun send(mails: List<OutboundMail>) {
        if (mails.isEmpty()) return
        if (!TransactionSynchronizationManager.isSynchronizationActive()) return queue(mails)
        TransactionSynchronizationManager.registerSynchronization(
            object : TransactionSynchronization {
                override fun afterCommit() = queue(mails)
            },
        )
    }

    fun send(mail: OutboundMail) = send(listOf(mail))

    private fun queue(mails: List<OutboundMail>) {
        for (mail in mails) {
            try {
                executor.execute { deliver(mail) }
            } catch (_: RuntimeException) {
                logger.warn("Mail queue is full; a mail was dropped and its action stays committed")
                report(false)
            }
        }
    }

    private fun deliver(mail: OutboundMail) {
        for (attempt in 1..attempts) {
            try {
                transport.send(mail)
                report(true)
                return
            } catch (_: MailTransportUnavailable) {
                logger.warn("Mail transport is not configured; a mail was not sent")
                report(false)
                return
            } catch (_: Exception) {
                if (attempt == attempts) {
                    logger.warn("A mail failed after {} attempts and was dropped", attempts)
                    report(false)
                    return
                }
                try {
                    pause(backoff.multipliedBy(attempt.toLong()))
                } catch (_: InterruptedException) {
                    Thread.currentThread().interrupt()
                    logger.warn("A mail was dropped because its sender thread was interrupted")
                    report(false)
                    return
                }
            }
        }
    }

    /** The observer only watches: whatever it does, the mail flow is not affected. */
    private fun report(sent: Boolean) {
        try {
            observer.delivered(sent)
        } catch (_: RuntimeException) {
            // Observation never fails a delivery.
        }
    }

    private companion object {
        const val ATTEMPTS = 3
        val BACKOFF: Duration = Duration.ofSeconds(2)
    }
}
