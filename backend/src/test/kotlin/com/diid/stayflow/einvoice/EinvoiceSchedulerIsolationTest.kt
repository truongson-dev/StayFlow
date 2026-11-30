package com.diid.stayflow.einvoice

import com.diid.stayflow.einvoice.adapter.inbound.scheduling.EinvoiceReconcileScheduler
import com.diid.stayflow.einvoice.application.port.inbound.ReconcileDueEinvoicesUseCase
import com.diid.stayflow.einvoice.infrastructure.config.EinvoiceSchedulerConfiguration
import com.diid.stayflow.shared.bootstrap.config.ApplicationSchedulerConfiguration
import com.diid.stayflow.staff.adapter.inbound.scheduling.WorkShiftExpiryScheduler
import com.diid.stayflow.staff.application.port.inbound.ExpireDueWorkShiftsUseCase
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.context.annotation.AnnotationConfigApplicationContext
import org.springframework.core.env.MapPropertySource
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.function.Supplier

/** B46: a MISA call that hangs in the reconcile job must not hold back the jobs on the application scheduler. */
class EinvoiceSchedulerIsolationTest {
    @Test fun `a blocked e-invoice reconcile does not delay the application's scheduled jobs`() {
        val reconcileStarted = CountDownLatch(1)
        val releaseMisa = CountDownLatch(1)
        val expiryRuns = CountDownLatch(3)
        val reconcileThreads = ConcurrentLinkedQueue<String>()
        val expiryThreads = ConcurrentLinkedQueue<String>()
        val reconcile =
            ReconcileDueEinvoicesUseCase {
                reconcileThreads += Thread.currentThread().name
                reconcileStarted.countDown()
                releaseMisa.await(10, TimeUnit.SECONDS)
                0
            }
        val expire =
            ExpireDueWorkShiftsUseCase {
                expiryThreads += Thread.currentThread().name
                expiryRuns.countDown()
                0
            }

        AnnotationConfigApplicationContext().use { context ->
            context.environment.propertySources.addFirst(
                MapPropertySource(
                    "scheduler-isolation",
                    mapOf("einvoice.reconcile.delay-ms" to "10", "staff.work-shift.expiry-delay-ms" to "10"),
                ),
            )
            context.registerBean(ReconcileDueEinvoicesUseCase::class.java, Supplier { reconcile })
            context.registerBean(ExpireDueWorkShiftsUseCase::class.java, Supplier { expire })
            context.register(
                ApplicationSchedulerConfiguration::class.java,
                EinvoiceSchedulerConfiguration::class.java,
                EinvoiceReconcileScheduler::class.java,
                WorkShiftExpiryScheduler::class.java,
            )
            context.refresh()
            try {
                assertTrue(reconcileStarted.await(5, TimeUnit.SECONDS), "reconcile job never started")
                // The MISA call is still blocked here; it is released only in `finally`.
                assertTrue(expiryRuns.await(5, TimeUnit.SECONDS), "shift expiry waited behind the blocked MISA call")
            } finally {
                releaseMisa.countDown()
            }
        }

        assertTrue(reconcileThreads.all { it.startsWith("einvoice-scheduled-") }, "reconcile ran on $reconcileThreads")
        assertTrue(expiryThreads.all { it.startsWith("application-scheduled-") }, "shift expiry ran on $expiryThreads")
    }
}
