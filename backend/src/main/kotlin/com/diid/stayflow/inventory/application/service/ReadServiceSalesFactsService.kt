package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.port.inbound.ReadServiceSalesFactsUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.query.InventoryFactsQuery
import com.diid.stayflow.inventory.application.result.ServiceSalesFactsResult
import com.diid.stayflow.inventory.domain.exception.invalidField
import com.diid.stayflow.inventory.domain.port.outbound.InventoryFactsReader
import java.time.Instant
import java.time.temporal.ChronoUnit

class ReadServiceSalesFactsService(
    private val work: InventoryUnitOfWork,
    private val access: InventoryAccess,
    private val facts: InventoryFactsReader,
) : ReadServiceSalesFactsUseCase {
    override fun execute(query: InventoryFactsQuery) =
        inventoryOperation {
            work.execute {
                val scope = access.system(query.accommodationId)
                val (from, until) = factsWindow(scope, query)
                ServiceSalesFactsResult(scope.id, query.from, query.to, facts.serviceSales(scope.id, from, until).map { it.result() })
            }
        }
}

/** `[start of from, start of the day after to)` in the accommodation time zone; at most 366 days. */
internal fun factsWindow(
    scope: InventoryScope,
    query: InventoryFactsQuery,
): Pair<Instant, Instant> {
    if (query.to.isBefore(query.from)) invalidField("to", "to must not be before from")
    if (ChronoUnit.DAYS.between(query.from, query.to) >= MAX_DAYS) invalidField("to", "A range covers at most $MAX_DAYS days")
    return scope.accommodation.startOf(query.from) to scope.accommodation.startOf(query.to.plusDays(1))
}

private const val MAX_DAYS = 366L
