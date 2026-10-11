package com.diid.stayflow.pricing.domain.model

import com.diid.stayflow.pricing.domain.exception.conflict
import com.diid.stayflow.pricing.domain.exception.invalid
import com.diid.stayflow.pricing.domain.service.PricingArithmetic
import java.math.BigInteger
import java.time.Instant
import java.util.Locale

enum class VoucherType { PERCENT, FIXED }

/** Voucher terms an operator may set; usage and version are owned by the aggregate. */
data class VoucherTerms(
    val type: VoucherType,
    val value: Long,
    val maxDiscount: Long,
    val minSpend: Long,
    val validFrom: Instant?,
    val validTo: Instant?,
    val quota: Int,
    val isActive: Boolean,
) {
    init {
        // PERCENT <= 100 is checked on every change, not only on creation as DiPMS did.
        requireAmount(value, "value", 1)
        if (type == VoucherType.PERCENT && value > 100) invalid("A percent voucher value must be at most 100", "value")
        requireAmount(maxDiscount, "maxDiscount")
        requireAmount(minSpend, "minSpend")
        if (quota < 0) invalid("quota must not be negative", "quota")
        if (validFrom != null && validTo != null && validTo < validFrom) invalid("validTo must not be before validFrom", "validTo")
    }
}

class Voucher private constructor(
    val id: String,
    val accommodationId: String,
    val code: String,
    val terms: VoucherTerms,
    val usedCount: Int,
    val version: Long,
    val createdAt: Instant,
    val updatedAt: Instant,
) {
    init {
        if (!CODE.matches(code)) invalid("code must be 2 to 40 characters of A-Z, 0-9, _ or -", "code")
        if (usedCount < 0) invalid("usedCount must not be negative", "usedCount")
    }

    /**
     * DiPMS order: active, started, not expired, quota, minimum spend. [ownRedemption] is the booking re-pricing the
     * voucher it already holds: it keeps the promise made when the voucher was applied, so status, window and quota
     * no longer apply, but a subtotal below the minimum spend earns no discount instead of failing the edit.
     */
    fun discountFor(
        subtotal: Long,
        now: Instant,
        ownRedemption: Boolean,
    ): Long {
        if (subtotal < 0) invalid("subtotal must not be negative", "subtotal")
        if (ownRedemption) return if (subtotal < terms.minSpend) 0 else discountOf(subtotal)
        if (!terms.isActive) conflict("PRICING_VOUCHER_INACTIVE", "Voucher is inactive", mapOf("code" to code))
        terms.validFrom?.let {
            if (now < it) conflict("PRICING_VOUCHER_NOT_STARTED", "Voucher is not valid yet", mapOf("code" to code, "validFrom" to "$it"))
        }
        terms.validTo?.let {
            if (now > it) conflict("PRICING_VOUCHER_EXPIRED", "Voucher has expired", mapOf("code" to code, "validTo" to "$it"))
        }
        if (terms.quota > 0 && usedCount >= terms.quota) {
            conflict("PRICING_VOUCHER_QUOTA_EXCEEDED", "Voucher quota is used up", mapOf("code" to code, "quota" to terms.quota))
        }
        if (subtotal < terms.minSpend) {
            conflict(
                "PRICING_VOUCHER_MIN_SPEND",
                "Subtotal is below the voucher minimum",
                mapOf(
                    "code" to code,
                    "minSpend" to terms.minSpend,
                ),
            )
        }
        return discountOf(subtotal)
    }

    /**
     * [discountFor] a booking that holds [subtotal] after rooms worth [givenUp] left: the voucher still sees the order as
     * it was, and those rooms take their share of the discount with them, rounded down.
     */
    fun shareFor(
        subtotal: Long,
        givenUp: Long,
        now: Instant,
        ownRedemption: Boolean,
    ): Long {
        val whole = Math.addExact(subtotal, givenUp)
        val discount = discountFor(whole, now, ownRedemption)
        if (givenUp == 0L) return discount
        return BigInteger
            .valueOf(discount)
            .multiply(BigInteger.valueOf(subtotal))
            .divide(BigInteger.valueOf(whole))
            .toLong()
    }

    private fun discountOf(subtotal: Long): Long {
        var discount =
            when (terms.type) {
                VoucherType.PERCENT -> PricingArithmetic.roundHalfUp(PricingArithmetic.times(subtotal, terms.value), 100)
                VoucherType.FIXED -> terms.value
            }
        if (terms.maxDiscount > 0) discount = minOf(discount, terms.maxDiscount)
        return minOf(discount, subtotal)
    }

    fun redeemed(now: Instant) = Voucher(id, accommodationId, code, terms, usedCount + 1, version, createdAt, now)

    /** Never drops below zero, so a release without a matching count is harmless. */
    fun released(now: Instant) = Voucher(id, accommodationId, code, terms, (usedCount - 1).coerceAtLeast(0), version, createdAt, now)

    /** Operator edits are guarded by [expectedVersion]; usage changes from bookings do not bump the version. */
    fun revise(
        terms: VoucherTerms,
        expectedVersion: Long,
        now: Instant,
    ): Voucher {
        if (expectedVersion != version) {
            conflict("PRICING_STALE_VERSION", "Voucher changed; reload before editing", mapOf("version" to version))
        }
        return Voucher(id, accommodationId, code, terms, usedCount, version + 1, createdAt, now)
    }

    companion object {
        private val CODE = Regex("^[A-Z0-9][A-Z0-9_-]{1,39}$")

        /** Codes are case-insensitive for people and stored upper-case. */
        fun normalizeCode(raw: String): String {
            val code = raw.trim().uppercase(Locale.ROOT)
            if (!CODE.matches(code)) invalid("code must be 2 to 40 characters of A-Z, 0-9, _ or -", "code")
            return code
        }

        /** `V<YY>-<NNNN>`: the prefix is per business year; the sequence keeps growing past four digits. */
        fun generatedCode(
            year: Int,
            sequence: Int,
        ): String = generatedPrefix(year) + "%04d".format(Locale.ROOT, sequence)

        fun generatedPrefix(year: Int): String = "%s%02d-".format(Locale.ROOT, GENERATED_PREFIX, Math.floorMod(year, 100))

        private const val GENERATED_PREFIX = "V"

        fun create(
            id: String,
            accommodationId: String,
            code: String,
            terms: VoucherTerms,
            now: Instant,
        ) = Voucher(id, accommodationId, code, terms, 0, 0, now, now)

        fun rehydrate(
            id: String,
            accommodationId: String,
            code: String,
            terms: VoucherTerms,
            usedCount: Int,
            version: Long,
            createdAt: Instant,
            updatedAt: Instant,
        ) = Voucher(id, accommodationId, code, terms, usedCount, version, createdAt, updatedAt)
    }
}

/** [givenUpSubtotal]: the room prices that left the booking, which keep counting for the voucher but take their share with them. */
data class VoucherRedemption(
    val id: String,
    val accommodationId: String,
    val voucherId: String,
    val bookingId: String,
    val discountAmount: Long,
    val redeemedAt: Instant,
    val givenUpSubtotal: Long = 0,
) {
    init {
        requireAmount(discountAmount, "discountAmount")
        requireAmount(givenUpSubtotal, "givenUpSubtotal")
    }

    companion object {
        /** What [own] has given up after [change] more left, negative when a room came back. */
        fun givenUpAfter(
            own: VoucherRedemption?,
            change: Long,
        ): Long = maxOf(0L, Math.addExact(own?.givenUpSubtotal ?: 0L, change))
    }
}
