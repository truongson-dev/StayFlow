package com.diid.stayflow.shared.infrastructure.mail

import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.transaction.support.TransactionTemplate
import java.time.Duration
import java.util.concurrent.Executor
import java.util.concurrent.RejectedExecutionException

@Tag("integration")
class AfterCommitMailerTest {
    private val transaction =
        TransactionTemplate(
            DataSourceTransactionManager(DriverManagerDataSource("jdbc:h2:mem:mailer-transactions;DB_CLOSE_DELAY=-1", "sa", "")),
        )

    private fun mail(to: String) = OutboundMail(to, "Subject", "text", "<p>html</p>")

    private class Attempts(
        private val failures: Map<String, Int> = emptyMap(),
    ) : MailTransport {
        val delivered = mutableListOf<String>()
        val tried = mutableListOf<String>()

        override fun send(mail: OutboundMail) {
            tried += mail.to
            if (tried.count { it == mail.to } <= (failures[mail.to] ?: 0)) throw IllegalStateException("Private diagnostics ${mail.to}")
            delivered += mail.to
        }
    }

    @Test fun `a committed transaction queues its mails only after commit and none on the request thread`() {
        val queue = ArrayList<Runnable>()
        val transport = Attempts()
        val mailer = AfterCommitMailer(transport, Executor(queue::add), pause = {})
        transaction.executeWithoutResult {
            mailer.send(listOf(mail("a@x.test"), mail("b@x.test")))
            assertTrue(queue.isEmpty())
        }
        assertEquals(2, queue.size)
        assertTrue(transport.tried.isEmpty())
        queue.forEach(Runnable::run)
        assertEquals(listOf("a@x.test", "b@x.test"), transport.delivered)
    }

    @Test fun `a rolled back transaction and an empty list send nothing`() {
        val queue = ArrayList<Runnable>()
        val mailer = AfterCommitMailer(Attempts(), Executor(queue::add), pause = {})
        transaction.executeWithoutResult { status ->
            mailer.send(mail("a@x.test"))
            status.setRollbackOnly()
        }
        transaction.executeWithoutResult { mailer.send(emptyList()) }
        assertTrue(queue.isEmpty())
    }

    @Test fun `outside a transaction there is nothing to wait for and the mail is queued at once`() {
        val queue = ArrayList<Runnable>()
        AfterCommitMailer(Attempts(), Executor(queue::add), pause = {}).send(mail("a@x.test"))
        assertEquals(1, queue.size)
    }

    @Test fun `a failing mail is tried three times with growing pauses and then dropped`() {
        val transport = Attempts(mapOf("a@x.test" to 99))
        val pauses = mutableListOf<Duration>()
        val mailer = AfterCommitMailer(transport, { it.run() }, backoff = Duration.ofSeconds(2), pause = { pauses += it })
        assertDoesNotThrow { mailer.send(mail("a@x.test")) }
        assertEquals(listOf("a@x.test", "a@x.test", "a@x.test"), transport.tried)
        assertTrue(transport.delivered.isEmpty())
        assertEquals(listOf(Duration.ofSeconds(2), Duration.ofSeconds(4)), pauses)
    }

    @Test fun `a mail that fails once is delivered by the next attempt`() {
        val transport = Attempts(mapOf("a@x.test" to 1))
        AfterCommitMailer(transport, { it.run() }, pause = {}).send(mail("a@x.test"))
        assertEquals(listOf("a@x.test", "a@x.test"), transport.tried)
        assertEquals(listOf("a@x.test"), transport.delivered)
    }

    @Test fun `one bad recipient never blocks the others`() {
        val transport = Attempts(mapOf("bad@x.test" to 99))
        AfterCommitMailer(transport, { it.run() }, pause = {}).send(listOf(mail("a@x.test"), mail("bad@x.test"), mail("c@x.test")))
        assertEquals(listOf("a@x.test", "c@x.test"), transport.delivered)
    }

    @Test fun `an unconfigured transport is not retried and never throws`() {
        var tries = 0
        val mailer =
            AfterCommitMailer(
                {
                    tries++
                    throw MailTransportUnavailable()
                },
                { it.run() },
                pause = {},
            )
        assertDoesNotThrow { mailer.send(mail("a@x.test")) }
        assertEquals(1, tries)
    }

    @Test fun `a full queue never reaches the committed action`() {
        val mailer = AfterCommitMailer(Attempts(), Executor { throw RejectedExecutionException() }, pause = {})
        assertDoesNotThrow { transaction.executeWithoutResult { mailer.send(mail("a@x.test")) } }
    }

    @Test fun `an interrupted pause drops the mail and keeps the interrupt`() {
        val transport = Attempts(mapOf("a@x.test" to 99))
        val mailer = AfterCommitMailer(transport, { it.run() }, pause = { throw InterruptedException() })
        try {
            mailer.send(mail("a@x.test"))
            assertTrue(Thread.currentThread().isInterrupted)
            assertEquals(1, transport.tried.size)
        } finally {
            Thread.interrupted()
        }
    }

    @Test fun `every mail ends in exactly one report to the observer, however many attempts it took`() {
        val reports = mutableListOf<Boolean>()
        val transport = Attempts(mapOf("flaky@x.test" to 1, "bad@x.test" to 99))
        val mailer = AfterCommitMailer(transport, { it.run() }, pause = {}, observer = { reports += it })
        mailer.send(listOf(mail("a@x.test"), mail("flaky@x.test"), mail("bad@x.test")))
        assertEquals(listOf(true, true, false), reports)
    }

    @Test fun `an unconfigured transport and a full queue are reported as failed`() {
        val reports = mutableListOf<Boolean>()
        val unavailable = AfterCommitMailer({ throw MailTransportUnavailable() }, { it.run() }, pause = {}, observer = { reports += it })
        unavailable.send(mail("a@x.test"))
        val full = AfterCommitMailer(Attempts(), Executor { throw RejectedExecutionException() }, pause = {}, observer = { reports += it })
        full.send(mail("a@x.test"))
        assertEquals(listOf(false, false), reports)
    }

    @Test fun `an observer that throws never changes the delivery`() {
        val transport = Attempts()
        val mailer = AfterCommitMailer(transport, { it.run() }, pause = {}, observer = { throw IllegalStateException("metrics down") })
        assertDoesNotThrow { mailer.send(mail("a@x.test")) }
        assertEquals(listOf("a@x.test"), transport.delivered)
    }
}
