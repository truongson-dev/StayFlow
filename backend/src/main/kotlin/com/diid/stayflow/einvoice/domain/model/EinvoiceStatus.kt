package com.diid.stayflow.einvoice.domain.model

import com.diid.stayflow.einvoice.domain.exception.invalidTransition

/**
 * Contract 07 §2, ported from DiPMS `shared/einvoice.ts`; CANCELLED is terminal. FAILED → CANCELLED is decision E6;
 * AWAITING_SIGNATURE → CANCELLED is the operator's cancel once the unsigned MISA draft was deleted in MISA.
 */
enum class EinvoiceStatus {
    DRAFT,
    EXPORTED,
    REVIEWED,
    ISSUING,
    AWAITING_SIGNATURE,
    PROCESSING,
    ISSUED,
    FAILED,
    CANCELLED,
    ;

    val next: Set<EinvoiceStatus>
        get() =
            when (this) {
                DRAFT -> setOf(EXPORTED, ISSUED, CANCELLED, REVIEWED)
                EXPORTED -> setOf(ISSUED, CANCELLED, REVIEWED)
                REVIEWED -> setOf(ISSUING, FAILED, CANCELLED)
                ISSUING -> setOf(AWAITING_SIGNATURE, PROCESSING, ISSUED, FAILED)
                AWAITING_SIGNATURE -> setOf(PROCESSING, ISSUED, FAILED, CANCELLED)
                PROCESSING -> setOf(ISSUED, FAILED)
                FAILED -> setOf(REVIEWED, ISSUING, CANCELLED)
                ISSUED -> setOf(CANCELLED)
                CANCELLED -> emptySet()
            }

    fun canMoveTo(target: EinvoiceStatus): Boolean = target in next

    fun requireMoveTo(target: EinvoiceStatus) {
        if (!canMoveTo(target)) invalidTransition(name, target.name)
    }

    companion object {
        fun parse(value: String): EinvoiceStatus? = entries.firstOrNull { it.name == value }
    }
}

enum class EinvoiceIssueMode { MANUAL_DRAFT, PROVIDER_API }

enum class EinvoiceProvider { MISA }

enum class EinvoiceStatusSource { MANUAL_OPERATOR, PROVIDER_API, RECONCILE }

enum class ProviderMode { SANDBOX, PRODUCTION }
