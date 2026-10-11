package com.diid.stayflow.authentication.adapter.outbound.email

import com.diid.stayflow.authentication.adapter.outbound.email.AfterCommitVerificationEmail
import com.diid.stayflow.authentication.application.port.outbound.VerificationEmail
import com.diid.stayflow.authentication.domain.model.ChallengePurpose
import org.junit.jupiter.api.Assertions.assertDoesNotThrow
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Assertions.fail
import org.junit.jupiter.api.Test
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.transaction.support.TransactionTemplate
import java.time.Instant
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

@org.junit.jupiter.api.Tag("integration")
class AfterCommitVerificationEmailTest {
    private class Transport : VerificationEmail {
        var deliveries = 0
        var fail = false

        override fun send(
            email: String,
            name: String?,
            purpose: ChallengePurpose,
            code: String,
            expiresAt: Instant,
        ) {
            deliveries++
            if (fail) throw IllegalStateException("Private transport diagnostics must never be logged")
        }
    }

    private val transaction =
        TransactionTemplate(
            DataSourceTransactionManager(DriverManagerDataSource("jdbc:h2:mem:mail-transactions;DB_CLOSE_DELAY=-1", "sa", "")),
        )

    private fun dispatch(adapter: VerificationEmail) =
        adapter.send(
            "private@example.test",
            "Private Name",
            ChallengePurpose.PASSWORD_RESET,
            "123456",
            Instant.parse("2026-09-05T12:10:00Z"),
        )

    @Test fun `committed transaction queues work but never executes transport in request thread`() {
        val queue = ArrayList<Runnable>()
        val transport = Transport()
        val adapter = AfterCommitVerificationEmail(transport, Executor(queue::add))
        transaction.executeWithoutResult {
            dispatch(adapter)
            assertTrue(queue.isEmpty())
            assertEquals(0, transport.deliveries)
        }
        assertEquals(1, queue.size)
        assertEquals(0, transport.deliveries)
        queue.single().run()
        assertEquals(1, transport.deliveries)
    }

    @Test fun `rolled back transaction never queues an email`() {
        val queue = ArrayList<Runnable>()
        val adapter = AfterCommitVerificationEmail(Transport(), Executor(queue::add))
        transaction.executeWithoutResult { status ->
            dispatch(adapter)
            status.setRollbackOnly()
        }
        assertTrue(queue.isEmpty())
    }

    @Test fun `queue saturation and transport failure do not escape committed request`() {
        val adapter = AfterCommitVerificationEmail(Transport(), Executor { throw RejectedExecutionException() })
        assertDoesNotThrow { transaction.executeWithoutResult { dispatch(adapter) } }
        val queue = ArrayList<Runnable>()
        val failedTransport = AfterCommitVerificationEmail(Transport().apply { fail = true }, Executor(queue::add))
        transaction.executeWithoutResult { dispatch(failedTransport) }
        assertDoesNotThrow { queue.single().run() }
    }

    @Test fun `each code mail ends in exactly one delivery report`() {
        val reports = ArrayList<Boolean>()
        val queue = ArrayList<Runnable>()
        val ok = AfterCommitVerificationEmail(Transport(), Executor(queue::add), reports::add)
        transaction.executeWithoutResult { dispatch(ok) }
        assertTrue(reports.isEmpty(), "nothing is reported before the mail was tried")
        queue.single().run()
        assertEquals(listOf(true), reports)

        reports.clear()
        queue.clear()
        val failing = AfterCommitVerificationEmail(Transport().apply { fail = true }, Executor(queue::add), reports::add)
        transaction.executeWithoutResult { dispatch(failing) }
        queue.single().run()
        assertEquals(listOf(false), reports)

        reports.clear()
        val full = AfterCommitVerificationEmail(Transport(), Executor { throw RejectedExecutionException() }, reports::add)
        transaction.executeWithoutResult { dispatch(full) }
        assertEquals(listOf(false), reports)
    }

    @Test fun `a rolled back code is not reported and a failing observer never fails the mail`() {
        val reports = ArrayList<Boolean>()
        val queue = ArrayList<Runnable>()
        val adapter = AfterCommitVerificationEmail(Transport(), Executor(queue::add), reports::add)
        transaction.executeWithoutResult { status ->
            dispatch(adapter)
            status.setRollbackOnly()
        }
        assertTrue(queue.isEmpty())
        assertTrue(reports.isEmpty())

        val broken = AfterCommitVerificationEmail(Transport(), Executor(queue::add)) { throw IllegalStateException("metrics down") }
        transaction.executeWithoutResult { dispatch(broken) }
        assertDoesNotThrow { queue.single().run() }
    }

    @Test fun `request transaction returns while email transport is still blocked`() {
        val transportStarted = CountDownLatch(1)
        val releaseTransport = CountDownLatch(1)
        val transportFinished = CountDownLatch(1)
        val delivered = AtomicBoolean(false)
        val mailExecutor = Executors.newSingleThreadExecutor()
        val requestExecutor = Executors.newSingleThreadExecutor()
        val transport =
            object : VerificationEmail {
                override fun send(
                    email: String,
                    name: String?,
                    purpose: ChallengePurpose,
                    code: String,
                    expiresAt: Instant,
                ) {
                    transportStarted.countDown()
                    try {
                        if (releaseTransport.await(10, TimeUnit.SECONDS)) delivered.set(true)
                    } finally {
                        transportFinished.countDown()
                    }
                }
            }
        val adapter = AfterCommitVerificationEmail(transport, mailExecutor)
        try {
            val requestResult =
                requestExecutor.submit<String> {
                    transaction.executeWithoutResult { dispatch(adapter) }
                    "transaction committed"
                }
            assertTrue(transportStarted.await(5, TimeUnit.SECONDS), "Mail worker must start")
            assertEquals("transaction committed", requestResult.get(5, TimeUnit.SECONDS))
            assertEquals(1L, releaseTransport.count, "Request completed before transport was released")
            assertFalse(delivered.get())
            releaseTransport.countDown()
            assertTrue(transportFinished.await(5, TimeUnit.SECONDS))
            assertTrue(delivered.get())
        } finally {
            releaseTransport.countDown()
            requestExecutor.shutdownNow()
            mailExecutor.shutdownNow()
            assertTrue(requestExecutor.awaitTermination(5, TimeUnit.SECONDS))
            assertTrue(mailExecutor.awaitTermination(5, TimeUnit.SECONDS))
        }
    }
}
