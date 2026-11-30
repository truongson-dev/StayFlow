package com.diid.stayflow.reporting.adapter.outbound.crosscontext

import com.diid.stayflow.inventory.application.port.inbound.ReadServiceSalesFactsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadStockFactsUseCase
import com.diid.stayflow.inventory.application.query.InventoryFactsQuery
import com.diid.stayflow.reporting.application.port.outbound.ReportingInventory
import com.diid.stayflow.reporting.domain.model.ServiceSaleFact
import com.diid.stayflow.reporting.domain.model.StockFact
import java.time.LocalDate

class InventoryReportingAdapter(
    private val stock: ReadStockFactsUseCase,
    private val sales: ReadServiceSalesFactsUseCase,
) : ReportingInventory {
    override fun stock(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
    ): List<StockFact> =
        reportingContext {
            stock.execute(InventoryFactsQuery(accommodationId, from, to)).items.map {
                StockFact(it.name, it.active, it.stock.toLong(), it.received, it.issued, it.consumed, it.lastUnitCost, it.low)
            }
        }

    override fun serviceSales(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
    ): List<ServiceSaleFact> =
        reportingContext {
            sales.execute(InventoryFactsQuery(accommodationId, from, to)).items.map { ServiceSaleFact(it.name, it.qty, it.revenue, it.vat) }
        }
}
