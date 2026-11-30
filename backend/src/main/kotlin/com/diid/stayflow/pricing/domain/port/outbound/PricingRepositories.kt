package com.diid.stayflow.pricing.domain.port.outbound

import com.diid.stayflow.pricing.domain.model.RoomTypeRate
import com.diid.stayflow.pricing.domain.model.SeasonalPriceRule
import com.diid.stayflow.pricing.domain.model.Voucher
import com.diid.stayflow.pricing.domain.model.VoucherRedemption
import java.time.LocalDate

/** Every read is scoped by accommodation; a row of another accommodation is never returned. */
interface RoomTypeRateRepository {
    fun list(accommodationId: String): List<RoomTypeRate>

    fun find(
        accommodationId: String,
        roomTypeId: String,
        lock: Boolean = false,
    ): RoomTypeRate?

    fun save(rate: RoomTypeRate)
}

interface SeasonalPriceRuleRepository {
    /** Ordered by fromDate, name, id; returns at most [limit] rows. */
    fun page(
        accommodationId: String,
        active: Boolean?,
        offset: Int,
        limit: Int,
    ): List<SeasonalPriceRule>

    fun find(
        accommodationId: String,
        id: String,
        lock: Boolean = false,
    ): SeasonalPriceRule?

    /** Active rules whose window touches [from, to]. */
    fun activeOverlapping(
        accommodationId: String,
        from: LocalDate,
        to: LocalDate,
    ): List<SeasonalPriceRule>

    fun save(rule: SeasonalPriceRule)

    fun delete(rule: SeasonalPriceRule)
}

interface VoucherRepository {
    /** Newest first; [codeContains] is an upper-case fragment of the code. */
    fun page(
        accommodationId: String,
        codeContains: String?,
        active: Boolean?,
        offset: Int,
        limit: Int,
    ): List<Voucher>

    fun find(
        accommodationId: String,
        id: String,
        lock: Boolean = false,
    ): Voucher?

    fun findByCode(
        accommodationId: String,
        code: String,
        lock: Boolean = false,
    ): Voucher?

    /** Locks for the rest of the transaction; returns max + 1 of the numeric suffix after [prefix]. */
    fun nextSequence(
        accommodationId: String,
        prefix: String,
    ): Int

    fun save(voucher: Voucher)

    fun redemptions(
        accommodationId: String,
        bookingId: String,
    ): List<VoucherRedemption>

    fun save(redemption: VoucherRedemption)

    fun delete(redemption: VoucherRedemption)
}
