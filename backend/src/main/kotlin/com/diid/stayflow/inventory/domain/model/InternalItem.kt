package com.diid.stayflow.inventory.domain.model

import com.diid.stayflow.inventory.domain.exception.invalid
import com.diid.stayflow.inventory.domain.exception.invalidField
import java.time.Instant

/** What an internal consumable is used for: guest-room amenities, linen, cleaning supplies or anything else. */
enum class InternalItemGroup {
    AMENITY,
    LINEN,
    CLEANING,
    OTHER,
}

/** Fields of an internal item that a manager may change; it is never sold, so it has no price or VAT. [unit] is required. */
data class InternalItemDetails(
    val name: String,
    val group: InternalItemGroup,
    val unit: String,
    val lowThreshold: Int,
) {
    init {
        if (lowThreshold < 0) invalidField("lowThreshold", "lowThreshold must be 0 or more")
    }

    companion object {
        fun of(
            name: String?,
            group: InternalItemGroup,
            unit: String?,
            lowThreshold: Int,
        ) = InternalItemDetails(
            requiredText(name, "name", InventoryTextLimits.NAME),
            group,
            requiredText(unit, "unit", InventoryTextLimits.UNIT),
            lowThreshold,
        )
    }
}

/** An INTERNAL consumable; [stock] changes only through [move], which writes the matching ledger movement. */
data class InternalItem(
    override val id: String,
    override val accommodationId: String,
    override val code: String,
    val details: InternalItemDetails,
    override val stock: Int,
    val active: Boolean,
    val createdAt: Instant,
    val updatedAt: Instant,
) : StockedItem {
    override val store get() = InventoryStore.INTERNAL

    init {
        if (id.isBlank() || accommodationId.isBlank() || code.isBlank()) invalid("Invalid internal item")
        if (stock < 0) invalid("Invalid stock")
    }

    /** Low-stock warning: at or below the threshold. */
    val low: Boolean get() = stock <= details.lowThreshold

    fun revise(
        details: InternalItemDetails,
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
    ): Pair<InternalItem, StockMovement> {
        val movement = movement(movementId, delta, source, sourceId, unitCost, note, negativeCode, now)
        return copy(stock = movement.stockAfter, updatedAt = maxOf(now, updatedAt)) to movement
    }

    companion object {
        fun create(
            id: String,
            accommodationId: String,
            code: String,
            details: InternalItemDetails,
            now: Instant,
        ) = InternalItem(id, accommodationId, code, details, 0, true, now, now)
    }
}
