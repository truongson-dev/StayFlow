package com.diid.stayflow.notification.adapter.outbound.push

import com.diid.stayflow.notification.application.port.inbound.DispatchPushNotificationsUseCase
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.support.DefaultListableBeanFactory
import org.springframework.jdbc.datasource.DataSourceTransactionManager
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.transaction.support.TransactionTemplate
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicInteger

class SpringPushWakeupTest {
    private fun worker(dispatcher: DispatchPushNotificationsUseCase): SpringPushWakeup {
        val beans = DefaultListableBeanFactory()
        beans.registerSingleton("dispatcher", dispatcher)
        return SpringPushWakeup(beans.getBeanProvider(DispatchPushNotificationsUseCase::class.java))
    }

    @Test fun `barrier times out on active work and completes only after dispatch finishes`() {
        val started = CountDownLatch(1)
        val release = CountDownLatch(1)
        val completed = AtomicInteger()
        worker {
            started.countDown()
            check(release.await(10, TimeUnit.SECONDS))
            completed.incrementAndGet()
        }.use { wakeup ->
            try {
                wakeup.afterCommit()
                assertTrue(started.await(10, TimeUnit.SECONDS))
                assertThrows(TimeoutException::class.java) {
                    wakeup.awaitIdle(50, TimeUnit.MILLISECONDS)
                }
                assertEquals(0, completed.get())
                release.countDown()
                wakeup.awaitIdle(10, TimeUnit.SECONDS)
                assertEquals(1, completed.get())
                wakeup.afterCommit()
                wakeup.awaitIdle(10, TimeUnit.SECONDS)
                assertEquals(2, completed.get())
            } finally {
                release.countDown()
            }
        }
    }

    @Test fun `barrier drains committed work and rollback never dispatches`() {
        val completed = AtomicInteger()
        val transaction =
            TransactionTemplate(
                DataSourceTransactionManager(DriverManagerDataSource("jdbc:h2:mem:push-barrier", "sa", "")),
            )
        worker { completed.incrementAndGet() }.use { wakeup ->
            transaction.executeWithoutResult {
                wakeup.afterCommit()
                assertEquals(0, completed.get())
            }
            wakeup.awaitIdle(10, TimeUnit.SECONDS)
            assertEquals(1, completed.get())
            transaction.executeWithoutResult { status ->
                wakeup.afterCommit()
                status.setRollbackOnly()
            }
            wakeup.awaitIdle(10, TimeUnit.SECONDS)
            assertEquals(1, completed.get())
        }
    }
}
