package com.diid.stayflow.pricing.domain.service

import com.diid.stayflow.pricing.domain.exception.invalid

/**
 * Whole-VND arithmetic. Every rounding in pricing is `roundHalfUp(n / d) = floor((2n + d) / 2d)` on the exact
 * rational value: halves go up, which equals JavaScript `Math.round` without its floating-point drift.
 * Overflow is an input error, never a silent wrap-around.
 */
object PricingArithmetic {
    fun roundHalfUp(
        numerator: Long,
        denominator: Long,
    ): Long {
        require(denominator > 0) { "Denominator must be positive" }
        return exact { Math.floorDiv(Math.addExact(Math.multiplyExact(numerator, 2L), denominator), Math.multiplyExact(denominator, 2L)) }
    }

    fun times(
        left: Long,
        right: Long,
    ): Long = exact { Math.multiplyExact(left, right) }

    fun plus(
        left: Long,
        right: Long,
    ): Long = exact { Math.addExact(left, right) }

    fun millisBetween(
        from: java.time.Instant,
        to: java.time.Instant,
    ): Long =
        exact {
            java.time.Duration
                .between(from, to)
                .toMillis()
        }

    /** Integer division rounded towards positive infinity, for positive divisors. */
    fun ceilDiv(
        dividend: Long,
        divisor: Long,
    ): Long = Math.ceilDiv(dividend, divisor)

    private inline fun <T> exact(block: () -> T): T =
        try {
            block()
        } catch (_: ArithmeticException) {
            invalid("Amount is out of range", "amount")
        }
}
