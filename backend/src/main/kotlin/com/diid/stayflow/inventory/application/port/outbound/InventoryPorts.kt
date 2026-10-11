package com.diid.stayflow.inventory.application.port.outbound

import com.diid.stayflow.inventory.application.command.InventoryActor
import com.diid.stayflow.inventory.domain.model.InventoryAccommodation
import com.diid.stayflow.inventory.domain.model.InventoryActorRef
import com.diid.stayflow.inventory.domain.model.InventoryBooking
import com.diid.stayflow.inventory.domain.model.InventoryIdempotency
import com.diid.stayflow.inventory.domain.model.PaymentMethod
import com.diid.stayflow.inventory.domain.model.ServiceCharge
import java.time.Instant
import java.time.LocalDate

/** Billing and finance join this transaction, so a stock write and its money write commit or fail together. */
interface InventoryUnitOfWork {
    fun <T> execute(block: () -> T): T
}

fun interface InventoryIdentity {
    fun current(): InventoryActor
}

fun interface InventoryAuthorization {
    /** Permission and accommodation scope; throws INVENTORY_UNAUTHENTICATED/FORBIDDEN/NOT_FOUND. */
    fun require(
        actor: InventoryActor,
        accommodationId: String,
        permission: String,
    )
}

fun interface InventoryAccommodations {
    fun read(accommodationId: String): InventoryAccommodation
}

interface InventoryBookings {
    /** Null when the booking does not exist in the accommodation. */
    fun find(
        accommodationId: String,
        bookingId: String,
    ): InventoryBooking?

    /** Locks the commercial root until the caller commits; re-reads after any competing checkout. */
    fun lock(
        accommodationId: String,
        bookingId: String,
    ): InventoryBooking?
}

/**
 * The stay of a guest access token (booking): its room, when its access ends and the booking holding it, null for a
 * stay without one.
 */
data class InventoryGuestStay(
    val expiresAt: Instant,
    val booking: InventoryBooking?,
    val roomId: String? = null,
    val inHouse: Boolean = false,
)

/**
 * Who an order charged to a booking is for, as the desk names it: the booking code and its booker's profile name
 * (null when Guest has none). Read at display time, so Inventory never keeps a copy of a guest's name.
 */
data class InventoryOrderCustomer(
    val bookingCode: String,
    val guestName: String?,
)

data class InventoryOrderStay(
    val code: String?,
    val roomCode: String?,
    val guestName: String?,
)

fun interface InventoryOrderCustomers {
    /** Keyed by booking id; bookings unknown in the accommodation are absent. */
    fun of(
        accommodationId: String,
        bookingIds: Set<String>,
    ): Map<String, InventoryOrderCustomer>

    /** Current tenant-scoped stay labels, including native stays without a Booking. */
    fun stays(
        accommodationId: String,
        reservationIds: Set<String>,
    ): Map<String, InventoryOrderStay> = emptyMap()
}

interface InventoryGuestStays {
    /** Null when [reservationId] is not a stay of the accommodation. */
    fun find(
        accommodationId: String,
        reservationId: String,
    ): InventoryGuestStay?

    /** Canonical checkout locks before creating an order; never acquire after an existing order's row lock. */
    fun lock(
        accommodationId: String,
        reservationId: String,
    ): InventoryGuestStay?
}

/** The VAT percent billing adds to lines with VAT (configuration `tax.vat`), 0 when VAT is off. */
fun interface InventoryVatRates {
    fun percent(accommodationId: String): Int

    /** Null means VAT disabled, distinct from a taxable zero-percent rate. */
    fun snapshotPercent(accommodationId: String): Int? = percent(accommodationId)
}

/** The analytic case of the guest service process that the guest opened for an order. */
data class InventoryProcessCase(
    val caseId: String?,
)

/** The guest request task that delivers a guest order (task); task failures keep task's code, e.g. `TASK_PROCESS_INVALID_INPUT`. */
interface InventoryTasks {
    /** Opens a `serving` task as the current guest, linked to [case]; returns its id. */
    fun request(
        accommodationId: String,
        content: String,
        case: InventoryProcessCase,
    ): String

    /** Reception cancelled the order, so its open task closes as withdrawn by [actor]. */
    fun withdraw(
        accommodationId: String,
        taskId: String,
        actor: InventoryActorRef,
    )
}

/**
 * The SERVICE lines of a booking order on its folio (billing), one per VAT part; failures keep billing's code,
 * e.g. `BILLING_FOLIO_CLOSED`.
 */
interface InventoryFolio {
    /** Holds the booking's financial account open through creation, including a staged order not yet charged. */
    fun requireOpenForOrder(
        accommodationId: String,
        bookingId: String,
    )

    /** An order that names no room needs one room the folio can mean; takes no folio lock. */
    fun requireChargeRoom(
        accommodationId: String,
        bookingId: String,
    )

    /** Idempotent per order and VAT part: a repeat returns the stored line. */
    fun charge(
        accommodationId: String,
        bookingId: String?,
        orderId: String,
        charge: ServiceCharge,
        actor: InventoryActorRef,
        reservationId: String? = null,
    )

    /** Rewrites the order's line of the charge's VAT part, adding it when the order did not have it; a cancelled order sends 0. */
    fun reprice(
        accommodationId: String,
        bookingId: String?,
        orderId: String,
        charge: ServiceCharge,
        reservationId: String? = null,
    )
}

/**
 * Cash a housekeeper collected for a guest order, received by the front desk as a folio payment (billing, method
 * `CASH`) authored by the current actor; failures keep billing's code, e.g. `FINANCE_SHIFT_REQUIRED`.
 */
fun interface InventoryPayments {
    /** Idempotent per order: a repeat returns the stored payment. Returns the payment id. */
    fun receiveCash(
        accommodationId: String,
        bookingId: String?,
        orderId: String,
        orderCode: String,
        amount: Long,
        reservationId: String?,
    ): String
}

/** Staff display names (staff); a staff member who is gone has none. */
fun interface InventoryStaffNames {
    fun name(
        accommodationId: String,
        staffId: String,
    ): String?
}

/** [orderId] is null when the line belongs to another owner than a service order. */
data class KeyedCashEntry(
    val orderId: String?,
    val fingerprint: String,
)

/** Walk-in payments in the cash book (finance, `refType = SERVICE_ORDER`); shift-gate failures keep finance's code. */
interface InventoryCashBook {
    /**
     * Records `IN / SERVICE` and returns the cash entry id. [idempotency] is stored on the line; a line already
     * holding the key is `INVENTORY_IDEMPOTENCY_CONFLICT` and the caller's transaction rolls back.
     */
    fun receive(
        accommodationId: String,
        orderId: String,
        method: PaymentMethod,
        amount: Long,
        note: String,
        actor: InventoryActorRef,
        idempotency: InventoryIdempotency?,
    ): String

    /** The line recorded under a retry key, or null when the key is unused. */
    fun findByKey(
        accommodationId: String,
        key: String,
    ): KeyedCashEntry?

    fun reverse(
        accommodationId: String,
        orderId: String,
        reason: String,
        actor: InventoryActorRef,
    )
}

/**
 * The cash book line of a receipt paid on the spot (finance, `OUT / SUPPLIER`, `refType = INVENTORY_DOCUMENT`). It is written
 * and reversed in the caller's transaction, so finance's shift-gate failures keep their code and leave the document as it was.
 */
interface InventorySupplierPayments {
    fun pay(
        accommodationId: String,
        documentId: String,
        method: PaymentMethod,
        amount: Long,
        note: String,
        actor: InventoryActorRef,
    )

    fun reverse(
        accommodationId: String,
        documentId: String,
        reason: String,
        actor: InventoryActorRef,
    )
}

/** The AP debt of a posted receipt (finance). */
interface InventoryPayables {
    fun open(
        accommodationId: String,
        supplierId: String,
        documentId: String,
        total: Long,
        partyName: String,
        dueDate: LocalDate?,
        note: String,
        actor: InventoryActorRef,
    )

    /** Voids the document's payable while nothing is settled, else `INVENTORY_DOCUMENT_HAS_SETTLED_DEBT`. */
    fun void(
        accommodationId: String,
        documentId: String,
    )
}

fun interface SupplierBalances {
    /** Σ remaining AP per supplier id, computed by finance at read time. */
    fun payable(
        accommodationId: String,
        supplierIds: Set<String>,
    ): Map<String, Long>
}

/** Transaction-scoped mutual exclusion per accommodation and key (business code sequences). */
fun interface InventoryLocks {
    fun acquire(
        accommodationId: String,
        key: String,
    )
}

/** Highest `<NNNN>` already used by codes starting with the prefix, e.g. `PN26-`. */
fun interface InventoryCodeSequences {
    fun last(
        accommodationId: String,
        kind: InventoryCodeKind,
        prefix: String,
    ): Int?
}

/** The table a business code lives in. */
enum class InventoryCodeKind {
    SUPPLIER,
    ITEM,
    INTERNAL_ITEM,
    DOCUMENT,
    SERVICE_ORDER,
}
