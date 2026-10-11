package com.diid.stayflow.inventory.domain.model

import com.diid.stayflow.inventory.domain.exception.conflict
import com.diid.stayflow.inventory.domain.exception.invalid
import com.diid.stayflow.inventory.domain.exception.invalidField
import java.time.Instant

/** GOODS carry stock through the movement ledger; SERVICE items never hold stock. Fixed once created. */
enum class ItemType {
    GOODS,
    SERVICE,
}

enum class ItemGroup {
    FNB,
    MINIBAR,
    SPA,
    LAUNDRY,
    TRANSPORT,
    OTHER,
}

/**
 * Sale fields of a catalog item that a manager may change. Goods are counted, so their [unit] is always stated; a
 * service is sold per visit and falls back to [DEFAULT_UNIT].
 */
data class ItemDetails(
    val name: String,
    val group: ItemGroup,
    val unit: String,
    val price: Long,
    val hasVat: Boolean,
    val lowThreshold: Int,
) {
    init {
        if (price < 0) invalidField("price", "price must be 0 or more")
        if (lowThreshold < 0) invalidField("lowThreshold", "lowThreshold must be 0 or more")
    }

    companion object {
        const val DEFAULT_UNIT = "lần"

        fun of(
            type: ItemType,
            name: String?,
            group: ItemGroup,
            unit: String?,
            price: Long,
            hasVat: Boolean,
            lowThreshold: Int,
        ) = ItemDetails(
            requiredText(name, "name", InventoryTextLimits.NAME),
            group,
            when (type) {
                ItemType.GOODS -> requiredText(unit, "unit", InventoryTextLimits.UNIT)
                ItemType.SERVICE -> optionalText(unit, "unit", InventoryTextLimits.UNIT) ?: DEFAULT_UNIT
            },
            price,
            hasVat,
            lowThreshold,
        )
    }
}

/** A FRONT catalog entry; [stock] changes only through [move], which writes the matching ledger movement. */
data class CatalogItem(
    override val id: String,
    override val accommodationId: String,
    override val code: String,
    val type: ItemType,
    val details: ItemDetails,
    override val stock: Int,
    val active: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
) : StockedItem {
    override val store get() = InventoryStore.FRONT

    init {
        if (id.isBlank() || accommodationId.isBlank() || code.isBlank()) invalid("Invalid catalog item")
        if (stock < 0 || (type == ItemType.SERVICE && stock != 0)) invalid("Invalid stock")
    }

    /** Low-stock warning: GOODS at or below their threshold. */
    val low: Boolean get() = type == ItemType.GOODS && stock <= details.lowThreshold

    fun revise(
        details: ItemDetails,
        active: Boolean,
        now: Instant,
    ) = copy(details = details, active = active, updatedAt = maxOf(now, updatedAt))

    override fun move(
        movementId: String,
        delta: Int,
        source: MovementSource,
        sourceId: String,
        unitCost: Long,
        note: String?,
        negativeCode: String,
        now: Instant,
    ): Pair<CatalogItem, StockMovement> {
        if (type != ItemType.GOODS) conflict("Only goods hold stock", "INVENTORY_ITEM_NOT_GOODS", mapOf("itemId" to id))
        val movement = movement(movementId, delta, source, sourceId, unitCost, note, negativeCode, now)
        return copy(stock = movement.stockAfter, updatedAt = maxOf(now, updatedAt)) to movement
    }

    companion object {
        fun create(
            id: String,
            accommodationId: String,
            code: String,
            type: ItemType,
            details: ItemDetails,
            now: Instant,
        ) = CatalogItem(id, accommodationId, code, type, details, 0, true, now, now)
    }
}
