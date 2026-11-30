package com.diid.stayflow.analytic.adapter.inbound.web

import com.diid.stayflow.analytic.adapter.inbound.web.mapper.response
import com.diid.stayflow.analytic.application.port.inbound.ReadStaffPerformanceUseCase
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate

/** The span read when neither days nor dates are given. */
private const val DEFAULT_DAYS = 1

@RestController
@RequestMapping("/api/analytic/accommodations/{accommodationId}")
class StaffPerformanceController(
    private val performance: ReadStaffPerformanceUseCase,
) {
    @GetMapping("/staff-performance")
    fun read(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) days: Int?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
    ) = ResponseEntity
        .ok()
        .cacheControl(CacheControl.noStore())
        .body(performance.read(accommodationId, days ?: DEFAULT_DAYS.takeIf { from == null && to == null }, from, to).response())
}
