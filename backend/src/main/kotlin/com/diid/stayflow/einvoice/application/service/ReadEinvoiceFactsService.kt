package com.diid.stayflow.einvoice.application.service

import com.diid.stayflow.einvoice.application.port.inbound.ReadEinvoiceFactsUseCase
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceFactsReader
import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceUnitOfWork
import com.diid.stayflow.einvoice.application.query.EinvoiceFactsQuery
import com.diid.stayflow.einvoice.application.result.EinvoiceFactsResult
import com.diid.stayflow.einvoice.application.result.IssuedEinvoiceFactResult
import com.diid.stayflow.einvoice.application.result.PendingEinvoiceFactResult
import com.diid.stayflow.einvoice.domain.exception.invalidField
import com.diid.stayflow.einvoice.domain.model.EinvoiceStatus
import java.time.temporal.ChronoUnit

class ReadEinvoiceFactsService(
    private val work: EinvoiceUnitOfWork,
    private val access: EinvoiceAccess,
    private val invoices: EinvoiceFactsReader,
) : ReadEinvoiceFactsUseCase {
    override fun execute(query: EinvoiceFactsQuery): EinvoiceFactsResult =
        einvoiceOperation {
            if (query.to.isBefore(query.from)) invalidField("to", "to must not be before from")
            if (ChronoUnit.DAYS.between(query.from, query.to) >= MAX_DAYS) invalidField("to", "The range is at most $MAX_DAYS days")
            work.execute {
                val scope = access.system(query.accommodationId, write = false)
                val zone = scope.accommodation.timeZone
                val issued =
                    invoices.issued(
                        scope.id,
                        query.from.atStartOfDay(zone).toInstant(),
                        query.to
                            .plusDays(1)
                            .atStartOfDay(zone)
                            .toInstant(),
                    )
                EinvoiceFactsResult(
                    scope.id,
                    query.from,
                    query.to,
                    issued.map {
                        IssuedEinvoiceFactResult(
                            it.id,
                            it.issuedAt,
                            it.issuedAt.atZone(zone).toLocalDate(),
                            it.invoiceNo,
                            it.buyerName,
                            it.baseAmount,
                            it.vatPercent,
                            it.vatAmount,
                            it.total,
                        )
                    },
                    invoices.pending(scope.id, PENDING, PENDING_LIMIT, query.pendingBefore).map {
                        PendingEinvoiceFactResult(it.id, it.code, it.status, it.since)
                    },
                    invoices.countPending(scope.id, PENDING, query.pendingBefore),
                )
            }
        }

    private companion object {
        const val MAX_DAYS = 366L
        const val PENDING_LIMIT = 200
        val PENDING = setOf(EinvoiceStatus.AWAITING_SIGNATURE.name, EinvoiceStatus.PROCESSING.name)
    }
}
