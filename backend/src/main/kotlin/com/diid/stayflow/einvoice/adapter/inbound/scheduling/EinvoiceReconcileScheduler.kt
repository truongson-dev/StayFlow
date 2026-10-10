package com.diid.stayflow.einvoice.adapter.inbound.scheduling

import com.diid.stayflow.einvoice.application.port.inbound.ReconcileDueEinvoicesUseCase
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Component

/** MISA reconcile job (contract 07 §3): a failed run logs only the exception class, never invoice or buyer data. */
@Component
@ConditionalOnProperty(name = ["einvoice.reconcile.enabled"], havingValue = "true", matchIfMissing = true)
class EinvoiceReconcileScheduler(
    private val reconcile: ReconcileDueEinvoicesUseCase,
) {
    private val logger = LoggerFactory.getLogger(javaClass)

    @Scheduled(scheduler = "einvoiceRuntimeScheduler", fixedDelayString = "\${einvoice.reconcile.delay-ms:60000}")
    fun run() {
        try {
            reconcile.execute()
        } catch (failure: Exception) {
            logger.error("E-invoice reconcile run failed ({})", failure.javaClass.name)
        }
    }
}
