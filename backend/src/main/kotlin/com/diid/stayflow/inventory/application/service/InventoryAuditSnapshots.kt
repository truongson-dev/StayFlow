package com.diid.stayflow.inventory.application.service

import com.diid.stayflow.inventory.domain.model.CatalogItem
import com.diid.stayflow.inventory.domain.model.DocumentPayment
import com.diid.stayflow.inventory.domain.model.InternalItem
import com.diid.stayflow.inventory.domain.model.InventoryDocument
import com.diid.stayflow.inventory.domain.model.ServiceOrder
import com.diid.stayflow.inventory.domain.model.Supplier

internal fun Supplier.auditSnapshot(): Map<String, Any?> = mapOf("code" to code, "name" to details.name, "active" to active)

internal fun CatalogItem.auditSnapshot(): Map<String, Any?> =
    mapOf(
        "code" to code,
        "name" to details.name,
        "group" to details.group.name,
        "type" to type.name,
        "unit" to details.unit,
        "price" to details.price,
        "hasVat" to details.hasVat,
        "lowThreshold" to details.lowThreshold,
        "active" to active,
    )

internal fun InternalItem.auditSnapshot(): Map<String, Any?> =
    mapOf(
        "code" to code,
        "name" to details.name,
        "group" to details.group.name,
        "unit" to details.unit,
        "lowThreshold" to details.lowThreshold,
        "active" to active,
    )

internal fun InventoryDocument.auditSnapshot(): Map<String, Any?> =
    mapOf(
        "code" to code,
        "type" to type.name,
        "store" to store.name,
        "status" to status.name,
        "supplierId" to header.supplierId,
        "documentDate" to header.documentDate.toString(),
        "paymentMode" to header.payment?.mode?.name,
        "payMethod" to (header.payment as? DocumentPayment.Paid)?.method?.name,
        "dueDate" to (header.payment as? DocumentPayment.Later)?.dueDate?.toString(),
        "lines" to lines.map { mapOf("itemId" to it.itemId, "qty" to it.qty, "unitCost" to it.unitCost) },
    )

internal fun ServiceOrder.auditSnapshot(): Map<String, Any?> =
    mapOf(
        "code" to code,
        "status" to status.name,
        "total" to total,
        "paymentMethod" to paymentMethod?.name,
        "settlement" to guest?.settlement?.name,
        "cashCollected" to (guest?.cash != null),
        "cashReceived" to (guest?.cash?.receivedAt != null),
        "items" to items.map { mapOf("itemId" to it.itemId, "qty" to it.qty, "unitPrice" to it.unitPrice, "hasVat" to it.hasVat) },
    )

internal fun ServiceOrder.auditLinks(): Map<String, String> =
    buildMap {
        bookingId?.let { put("booking", it) }
        guest?.let {
            put("reservation", it.reservationId)
            put("task", it.taskId)
        }
        guest?.cash?.paymentId?.let { put("payment", it) }
        cashEntryId?.let { put("cash_entry", it) }
    }
