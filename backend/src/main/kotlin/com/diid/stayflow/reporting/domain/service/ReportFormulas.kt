package com.diid.stayflow.reporting.domain.service

import java.math.BigDecimal
import java.math.RoundingMode

/**
 * Contract 08 §1, shared by the dashboard and the reports: OCC = sold / available × 100 with one decimal,
 * ADR = room revenue / sold and RevPAR = room revenue / available rounded to whole VND (half up). A zero
 * denominator gives 0.
 */
object ReportFormulas {
    fun occupancy(
        sold: Long,
        available: Long,
    ): BigDecimal =
        if (available <= 0) {
            BigDecimal.ZERO.setScale(1)
        } else {
            BigDecimal.valueOf(sold * 100).divide(BigDecimal.valueOf(available), 1, RoundingMode.HALF_UP)
        }

    fun adr(
        revenue: Long,
        sold: Long,
    ): Long = average(revenue, sold)

    fun revpar(
        revenue: Long,
        available: Long,
    ): Long = average(revenue, available)

    private fun average(
        amount: Long,
        count: Long,
    ): Long =
        if (count <= 0) {
            0
        } else {
            BigDecimal.valueOf(amount).divide(BigDecimal.valueOf(count), 0, RoundingMode.HALF_UP).longValueExact()
        }
}
