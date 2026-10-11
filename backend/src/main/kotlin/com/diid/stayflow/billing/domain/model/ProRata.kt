package com.diid.stayflow.billing.domain.model

import java.math.BigInteger

/** Lays a whole amount on weights (each room's price): every share rounds down and the last priced weight takes the rest. */
object ProRata {
    fun split(
        total: Long,
        weights: List<Long>,
    ): List<Long> {
        val sum = exactAmount { weights.fold(0L) { all, weight -> Math.addExact(all, weight) } }
        val last = weights.indexOfLast { it > 0 }
        if (sum <= 0 || last < 0) return weights.map { 0L }
        var left = total
        return weights.mapIndexed { index, weight ->
            val share =
                if (index == last) {
                    left
                } else {
                    BigInteger
                        .valueOf(total)
                        .multiply(BigInteger.valueOf(weight))
                        .divide(BigInteger.valueOf(sum))
                        .toLong()
                }
            left -= share
            share
        }
    }
}
