package com.diid.stayflow.authentication.adapter.outbound.email

import com.diid.stayflow.authentication.application.port.outbound.VerificationEmail
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import com.diid.stayflow.shared.infrastructure.mail.MailDeliveryObserver
import org.slf4j.LoggerFactory
import org.springframework.context.i18n.LocaleContextHolder
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager
import java.time.Instant
import java.util.concurrent.Executor

/**
 * Queues email only after commit so rolled-back OTPs are never sent.
 * Requires an asynchronous executor with a bounded queue; AbortPolicy keeps SMTP off the request thread.
 * The queue is in memory; failures log a generic message and the user can request a new code after cooldown.
 * Every code mail ends in exactly one [observer] report (sent, or given up on: transport failure or full queue), which
 * only watches and never changes the outcome.
 */
class AfterCommitVerificationEmail(
    private val transport: VerificationEmail,
    private val executor: Executor,
    private val observer: MailDeliveryObserver = MailDeliveryObserver.NONE,
) : VerificationEmail {
    private val logger = LoggerFactory.getLogger(javaClass)

    override fun checkAvailable() = transport.checkAvailable()

    override fun send(
        email: String,
        name: String?,
        purpose: ChallengePurpose,
        code: String,
        expiresAt: Instant,
    ) {
        afterCommit { transport.send(email, name, purpose, code, expiresAt) }
    }

    private fun afterCommit(delivery: () -> Unit) {
        checkAvailable()
        check(TransactionSynchronizationManager.isSynchronizationActive()) { "Email dispatch requires a transaction" }
        // The mail thread has no request; carry the caller's Accept-Language locale to it.
        val locale = LocaleContextHolder.getLocale()
        TransactionSynchronizationManager.registerSynchronization(
            object : TransactionSynchronization {
                // Data is already committed; queue or SMTP failures must not fail the completed transaction.
                override fun afterCommit() {
                    try {
                        executor.execute {
                            try {
                                LocaleContextHolder.setLocale(locale)
                                delivery()
                                report(true)
                            } catch (_: Exception) {
                                logger.warn("Authentication email delivery failed; request a new code after cooldown")
                                report(false)
                            } finally {
                                LocaleContextHolder.resetLocaleContext()
                            }
                        }
                    } catch (_: RuntimeException) {
                        logger.warn("Authentication email queue is full; request a new code after cooldown")
                        report(false)
                    }
                }
            },
        )
    }

    private fun report(sent: Boolean) {
        try {
            observer.delivered(sent)
        } catch (_: RuntimeException) {
            // Observation never fails a delivery.
        }
    }
}
