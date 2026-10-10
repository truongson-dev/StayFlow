package com.diid.stayflow.subscription.domain.model

/** Baseline paths and close-out actions cannot be sold independently or removed mid-operation. */
object SubscriptionFoundation {
    private val core =
        setOf(
            "authentication",
            "authorization",
            "property",
            "booking",
            "guest",
            "pricing",
            "billing",
            "staff",
            "audit",
            "reservation",
            "configuration",
            "notification",
        )
    private val completion =
        setOf(
            "communication.message.send",
            "communication.message.edit",
            "task.task.claim",
            "task.task.complete",
            "finance.cash_shift.open",
            "finance.cash_shift.close",
            "finance.debt.update",
            "finance.debt.settle",
            "inventory.document.post",
            "inventory.document.void",
            "inventory.service_order.update",
            "einvoice.invoice.update",
            "einvoice.invoice.cancel",
        )

    /** Owner decision 2026-10-29 (T25): PMS synchronization is its own cluster, sold in Business and Enterprise. */
    private const val PMS_SYNC = "property.pms_sync."

    fun required(known: Set<String>): Set<String> =
        known
            .filter { code ->
                !code.startsWith(PMS_SYNC) &&
                    (
                        code.substringBefore('.') in core || code in completion ||
                            (code.endsWith(".read") && !code.startsWith("reporting.")) || code == "reporting.dashboard.read"
                    )
            }.toSet()
}
