package com.diid.stayflow.inventory.domain.port.outbound

import com.diid.stayflow.inventory.domain.model.ServiceSaleFact
import com.diid.stayflow.inventory.domain.model.StockFact
import java.time.Instant

/** Read models for reporting over `[from, until)`; always filtered by accommodation. */
interface InventoryFactsReader {
    fun stock(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<StockFact>

    fun serviceSales(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<ServiceSaleFact>
}
