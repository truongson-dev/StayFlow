package com.diid.stayflow.inventory.domain.model

import com.diid.stayflow.inventory.domain.exception.conflict
import com.diid.stayflow.inventory.domain.exception.invalid
import com.diid.stayflow.inventory.domain.exception.invalidField
import java.time.Instant
import java.time.LocalDate
import kotlin.math.absoluteValue

/** Business code prefix per type: `PN` receipt, `PX` issue, `PK` adjustment and stocktake. */
enum class DocumentType(
    val codePrefix: String,
) {
    IN("PN"),
    OUT("PX"),
    ADJUST("PK"),
    STOCKTAKE("PK"),
    ;

    /** `IN / OUT > 0`, `ADJUST ≠ 0` (D9: may lower stock), `STOCKTAKE ≥ 0` (the counted stock). */
    fun accepts(qty: Int) =
        when (this) {
            IN, OUT -> qty > 0
            ADJUST -> qty != 0
            STOCKTAKE -> qty >= 0
        }
}

enum class DocumentStatus {
    DRAFT,
    POSTED,
    VOID,
}

/** A line as requested: an item, its quantity and an optional unit cost (default 0). */
data class DocumentLineInput(
    val itemId: String,
    val qty: Int,
    val unitCost: Long?,
)

/** `lineTotal = |qty| × unitCost`: the value moved, so a negative ADJUST line never makes the total negative. */
data class DocumentLine(
    val id: String,
    val accommodationId: String,
    val documentId: String,
    val itemId: String,
    val qty: Int,
    val unitCost: Long,
    val lineTotal: Long,
    val createdAt: Instant,
    val stocktakeMovementCount: Long? = null,
) {
    init {
        if (id.isBlank() || accommodationId.isBlank() || documentId.isBlank() || itemId.isBlank()) invalid("Invalid document line")
        if (stocktakeMovementCount != null && stocktakeMovementCount < 0) invalid("Invalid stocktake snapshot")
        if (unitCost < 0) invalidField("unitCost", "unitCost must be 0 or more")
        if (lineTotal != exactAmount("unitCost") { Math.multiplyExact(qty.toLong().absoluteValue, unitCost) }) {
            invalid("Line total must equal qty × unit cost")
        }
    }
}

/**
 * How a receipt's goods are paid for: [Paid] on the spot, by [Paid.method], which posts a cash book line; or [Later],
 * which posts a payable to the supplier due on [Later.dueDate] (optional). A document holds one of the two or none yet.
 */
sealed interface DocumentPayment {
    val mode: PaymentMode

    data class Paid(
        val method: PaymentMethod,
    ) : DocumentPayment {
        override val mode get() = PaymentMode.PAID
    }

    data class Later(
        val dueDate: LocalDate?,
    ) : DocumentPayment {
        override val mode get() = PaymentMode.LATER
    }

    companion object {
        /** Builds the payment a request or a stored row names; [method] belongs to `PAID` and [dueDate] to `LATER` only. */
        fun of(
            mode: PaymentMode,
            method: PaymentMethod?,
            dueDate: LocalDate?,
        ): DocumentPayment =
            when (mode) {
                PaymentMode.PAID -> {
                    if (dueDate != null) invalidField("payment.dueDate", "A due date belongs to a payment made later")
                    if (method == PaymentMethod.OTA_COLLECT) {
                        invalidField("payment.method", "A hotel does not pay a supplier by OTA collect")
                    }
                    Paid(method ?: invalidField("payment.method", "A paid receipt names how it was paid"))
                }

                PaymentMode.LATER -> {
                    if (method != null) invalidField("payment.method", "A payment made later has no method yet")
                    Later(dueDate)
                }
            }
    }
}

enum class PaymentMode {
    PAID,
    LATER,
}

/** The editable header of a draft. */
data class DocumentHeader(
    val supplierId: String?,
    val documentDate: LocalDate,
    val payment: DocumentPayment?,
    val note: String?,
) {
    companion object {
        fun of(
            supplierId: String?,
            documentDate: LocalDate,
            payment: DocumentPayment?,
            note: String?,
        ) = DocumentHeader(
            supplierId?.trim()?.takeIf { it.isNotEmpty() },
            documentDate,
            payment,
            optionalText(note, "note", InventoryTextLimits.NOTE),
        )
    }
}

/**
 * A stock document of one [store]: `DRAFT → POSTED → VOID` or `DRAFT → VOID`. `total = Σ lineTotal`. Only an `IN` document
 * with a total above 0 is paid for ([DocumentPayment]); paying later needs the supplier it will be owed to, and a receipt
 * with money is posted only once one of the two is chosen.
 */
data class InventoryDocument(
    val id: String,
    val accommodationId: String,
    val code: String,
    val type: DocumentType,
    val store: InventoryStore,
    val status: DocumentStatus,
    val header: DocumentHeader,
    val total: Long,
    val lines: List<DocumentLine>,
    val voidReason: String?,
    val postedAt: Instant?,
    val voidedAt: Instant?,
    val createdBy: InventoryActorRef,
    val postedBy: InventoryActorRef?,
    val voidedBy: InventoryActorRef?,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    init {
        if (id.isBlank() || accommodationId.isBlank() || code.isBlank()) invalid("Invalid document")
        if (lines.isEmpty()) invalidField("lines", "A document needs at least one line")
        if (lines.size > InventoryLimits.LINES) invalidField("lines", "A document holds at most ${InventoryLimits.LINES} lines")
        lines.forEach { if (!type.accepts(it.qty)) invalidField("lines.qty", "qty does not fit a $type document") }
        if (type == DocumentType.STOCKTAKE && lines.map { it.itemId }.toSet().size != lines.size) {
            invalidField("lines.itemId", "A stocktake counts each item once")
        }
        if (total != exactAmount("unitCost") { lines.fold(0L) { sum, line -> Math.addExact(sum, line.lineTotal) } }) {
            invalid("Document total must equal the sum of its lines")
        }
        if (header.payment != null && type != DocumentType.IN) invalidField("payment", "Only a receipt is paid for")
        if (header.payment != null && total == 0L) invalidField("payment", "A payment needs a total above 0")
        if (header.payment is DocumentPayment.Later && header.supplierId == null) {
            invalidField("supplierId", "A payment made later is owed to a supplier")
        }
    }

    /** The money the receipt moves: `IN` with a total, else nothing is paid for. */
    val owesMoney get() = type == DocumentType.IN && total > 0

    fun requireDraft() {
        if (status !=
            DocumentStatus.DRAFT
        ) {
            conflict("Only a draft document changes", "INVENTORY_DOCUMENT_NOT_DRAFT", mapOf("status" to status.name))
        }
    }

    /** A draft is saved with no payment chosen yet, but a receipt with money is posted only once it says how it is paid. */
    fun requirePostable() {
        requireDraft()
        if (owesMoney && header.payment == null) invalidField("payment", "Choose whether the receipt is paid or paid later")
    }

    fun revise(
        header: DocumentHeader,
        lines: List<DocumentLine>,
        now: Instant,
    ): InventoryDocument {
        requireDraft()
        return copy(header = header, lines = lines, total = sum(lines), updatedAt = maxOf(now, updatedAt))
    }

    /** Stock delta of a line: `IN +qty`, `OUT −qty`, `ADJUST qty`, `STOCKTAKE qty − stock` (0 skips the line). */
    fun delta(
        line: DocumentLine,
        stock: Int,
    ): Int =
        when (type) {
            DocumentType.IN -> line.qty
            DocumentType.OUT -> -line.qty
            DocumentType.ADJUST -> line.qty
            DocumentType.STOCKTAKE -> line.qty - stock
        }

    /**
     * The non-zero line deltas in the order they are applied: a document posts or fails as a whole, so every increase
     * goes before any decrease and line order never matters; only a net shortfall of an item fails. A stocktake counts
     * each item once, so reading every line's stock up front is the same as reading it line by line.
     */
    fun changes(stock: (String) -> Int): List<Pair<DocumentLine, Int>> =
        increasesFirst(lines.map { it to delta(it, stock(it.itemId)) }.filter { it.second != 0 }) { it.second }

    /** The movements a void reverses, in the order they are applied: increases first, as when posting. */
    fun reversal(movements: List<StockMovement>): List<StockMovement> = increasesFirst(movements) { -it.qtyDelta }

    fun post(
        actor: InventoryActorRef,
        now: Instant,
    ): InventoryDocument {
        requirePostable()
        val at = maxOf(now, updatedAt)
        return copy(status = DocumentStatus.POSTED, postedAt = at, postedBy = actor, updatedAt = at)
    }

    /** A reason is mandatory; a draft simply ends, a posted document is reversed by the caller first. */
    fun void(
        reason: String?,
        actor: InventoryActorRef,
        now: Instant,
    ): InventoryDocument {
        val text = voidReason(reason)
        if (status == DocumentStatus.VOID) conflict("The document is already void", params = mapOf("status" to status.name))
        val at = maxOf(now, updatedAt)
        return copy(status = DocumentStatus.VOID, voidReason = text, voidedAt = at, voidedBy = actor, updatedAt = at)
    }

    companion object {
        /** The finance `source_type` of the payable a posted receipt opened. */
        const val PAYABLE_SOURCE = "INVENTORY_DOCUMENT"

        fun voidReason(reason: String?) = requiredText(reason, "reason", InventoryTextLimits.REASON)

        fun line(
            id: String,
            accommodationId: String,
            documentId: String,
            input: DocumentLineInput,
            now: Instant,
        ): DocumentLine {
            val cost = input.unitCost ?: 0
            if (cost < 0) invalidField("lines.unitCost", "unitCost must be 0 or more")
            val lineTotal = exactAmount("lines.unitCost") { Math.multiplyExact(input.qty.toLong().absoluteValue, cost) }
            return DocumentLine(id, accommodationId, documentId, input.itemId, input.qty, cost, lineTotal, now)
        }

        fun draft(
            id: String,
            accommodationId: String,
            code: String,
            type: DocumentType,
            store: InventoryStore,
            header: DocumentHeader,
            lines: List<DocumentLine>,
            actor: InventoryActorRef,
            now: Instant,
        ) = InventoryDocument(
            id,
            accommodationId,
            code,
            type,
            store,
            DocumentStatus.DRAFT,
            header,
            sum(lines),
            lines,
            null,
            null,
            null,
            actor,
            null,
            null,
            now,
            now,
        )

        private fun <T> increasesFirst(
            changes: List<T>,
            delta: (T) -> Int,
        ) = changes.sortedBy { if (delta(it) > 0) 0 else 1 }

        private fun sum(lines: List<DocumentLine>) =
            exactAmount("lines.unitCost") { lines.fold(0L) { total, line -> Math.addExact(total, line.lineTotal) } }
    }
}
