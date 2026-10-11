package com.diid.stayflow.finance.domain.model

import com.diid.stayflow.finance.domain.exception.conflict
import java.math.BigDecimal
import java.math.BigInteger

/** Money remains a signed Long contract; arithmetic must never silently wrap or truncate database aggregates. */
object FinanceAmounts {
    fun exact(
        field: String,
        calculation: () -> Long,
    ): Long =
        try {
            calculation()
        } catch (_: ArithmeticException) {
            conflict("The monetary total exceeds the supported numeric range", "FINANCE_AMOUNT_OVERFLOW", mapOf("field" to field))
        }

    fun number(
        value: Number,
        field: String,
    ): Long =
        exact(field) {
            when (value) {
                is BigDecimal -> value.longValueExact()
                is BigInteger -> value.longValueExact()
                is Long, is Int, is Short, is Byte -> value.toLong()
                else -> BigDecimal(value.toString()).longValueExact()
            }
        }

    fun sum(
        values: Iterable<Long>,
        field: String,
    ): Long =
        exact(field) {
            values.fold(BigInteger.ZERO) { total, value -> total.add(BigInteger.valueOf(value)) }.longValueExact()
        }

    fun difference(
        left: Long,
        right: Long,
        field: String,
    ): Long = exact(field) { Math.subtractExact(left, right) }

    fun balance(
        opening: Long,
        incoming: Long,
        outgoing: Long,
    ): Long =
        exact("expectedCash") {
            BigInteger
                .valueOf(opening)
                .add(BigInteger.valueOf(incoming))
                .subtract(BigInteger.valueOf(outgoing))
                .longValueExact()
        }
}
