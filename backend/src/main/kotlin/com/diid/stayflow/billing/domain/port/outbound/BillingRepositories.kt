package com.diid.stayflow.billing.domain.port.outbound

import com.diid.stayflow.billing.domain.model.ChargeRef
import com.diid.stayflow.billing.domain.model.ChargeType
import com.diid.stayflow.billing.domain.model.Folio
import com.diid.stayflow.billing.domain.model.FolioCharge
import com.diid.stayflow.billing.domain.model.FolioTransfer
import com.diid.stayflow.billing.domain.model.Payment
import com.diid.stayflow.billing.domain.model.PaymentIdempotencySource
import com.diid.stayflow.billing.domain.model.PostedChargeSum
import com.diid.stayflow.billing.domain.model.RoomChargeSum
import com.diid.stayflow.billing.domain.model.ServiceRevenueEntry
import java.time.Instant
import java.time.ZoneId

/** Every read and write is filtered by accommodation. */
interface FolioRepository {
    /** [lock] takes `FOR UPDATE` on the folio row; charge and payment writes serialize on it. */
    fun forCheckout(
        accommodationId: String,
        reservationIds: Set<String>,
        bookingIds: Set<String>,
    ): List<Folio>

    fun chargesForFolios(
        accommodationId: String,
        folioIds: Set<String>,
    ): List<FolioCharge>

    /** [folio] gave everything to [keeper]; it stops being one of the booking's folios and keeps its history. */
    fun retire(
        folio: Folio,
        keeper: Folio,
        now: Instant,
    )

    /** The booking's folios, oldest first; the first is the one the booking started with. Locks are taken in id order. */
    fun forBooking(
        accommodationId: String,
        bookingId: String,
        lock: Boolean = false,
    ): List<Folio>

    fun findById(
        accommodationId: String,
        folioId: String,
    ): Folio?

    fun lockById(
        accommodationId: String,
        folioId: String,
    ): Folio? = findById(accommodationId, folioId)

    /** The accommodation's OPEN folios, a booking's or a walk-in's. */
    fun open(accommodationId: String): List<Folio>

    fun insert(folio: Folio)

    fun update(folio: Folio)

    fun charges(
        accommodationId: String,
        folioId: String,
    ): List<FolioCharge>

    fun findCharge(
        accommodationId: String,
        folioId: String,
        type: ChargeType,
        ref: ChargeRef,
    ): FolioCharge?

    fun insertCharge(charge: FolioCharge)

    /** Moves whole lines to [folioId] with their service revenue; a line keeps its amounts, room and dates. */
    fun moveCharges(
        accommodationId: String,
        chargeIds: Set<String>,
        folioId: String,
    )

    fun updateCharge(charge: FolioCharge)

    /** Appends under the folio lock, in the same transaction as the current line update. */
    fun appendServiceRevenue(entry: ServiceRevenueEntry)

    fun deleteCharges(
        accommodationId: String,
        folioId: String,
        types: Set<ChargeType>,
    )

    /** Removes the lines [chargeIds] of the folio. */
    fun deleteChargesById(
        accommodationId: String,
        folioId: String,
        chargeIds: Set<String>,
    )

    /** Removes the lines of [type] written for any ref of [refTypes]. */
    fun deleteChargesByRef(
        accommodationId: String,
        folioId: String,
        type: ChargeType,
        refTypes: Set<String>,
    )

    /** Clears the ref of the lines of [type] written for [refType]: they stay on the folio as ordinary lines. */
    fun detachChargesByRef(
        accommodationId: String,
        folioId: String,
        type: ChargeType,
        refType: String,
    )

    /** Detaches only the caller-owned source ids; another stay may share the folio and the same ref type. */
    fun detachChargesById(
        accommodationId: String,
        folioId: String,
        chargeIds: Set<String>,
    )

    /**
     * Lines other than ROOM and DISCOUNT created in `[from, until)`, summed per booking, local date of [zone] and type
     * (B38: they are revenue of the day they are posted on).
     */
    fun postedCharges(
        accommodationId: String,
        from: Instant,
        until: Instant,
        zone: ZoneId,
    ): List<PostedChargeSum>

    /** ROOM and DISCOUNT sums of the folios of [bookingIds]; bookings without a folio are absent. */
    fun roomCharges(
        accommodationId: String,
        bookingIds: Set<String>,
    ): List<RoomChargeSum>

    /** Same source-ledger facts, also covering native stay origins in a shared account. */
    fun roomCharges(
        accommodationId: String,
        bookingIds: Set<String>,
        reservationIds: Set<String>,
    ): List<RoomChargeSum> = roomCharges(accommodationId, bookingIds)
}

interface PaymentRepository {
    fun forFolios(
        accommodationId: String,
        folioIds: Set<String>,
    ): List<Payment>

    fun findByKey(
        accommodationId: String,
        key: String,
        source: PaymentIdempotencySource = PaymentIdempotencySource.CLIENT,
    ): Payment?

    fun list(
        accommodationId: String,
        folioId: String,
    ): List<Payment>

    fun byIds(
        accommodationId: String,
        paymentIds: Set<String>,
    ): List<Payment>

    fun insert(payment: Payment)
}

/** Append-only: a transfer is corrected by writing the opposite row. */
interface FolioTransferRepository {
    fun forFolios(
        accommodationId: String,
        folioIds: Set<String>,
    ): List<FolioTransfer>

    fun insert(transfer: FolioTransfer)
}
