package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.application.command.OrderStockDispositionCommand
import com.diid.stayflow.inventory.domain.model.OrderStockDisposition
import com.diid.stayflow.inventory.domain.model.OrderStockDispositionLine

internal fun OrderStockDispositionCommand.toDomain() =
    OrderStockDisposition(reason.trim(), items.map { OrderStockDispositionLine(it.itemId, it.returnedQty, it.consumedQty, it.wastedQty) })
