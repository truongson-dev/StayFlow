package com.diid.stayflow.reporting.adapter.inbound.web

import com.diid.stayflow.reporting.adapter.inbound.web.mapper.response
import com.diid.stayflow.reporting.application.port.inbound.ExportReportUseCase
import com.diid.stayflow.reporting.application.port.inbound.ListReportsUseCase
import com.diid.stayflow.reporting.application.port.inbound.ReadCashAnalyticsUseCase
import com.diid.stayflow.reporting.application.port.inbound.ReadDashboardUseCase
import com.diid.stayflow.reporting.application.port.inbound.ReadDemandAnalyticsUseCase
import com.diid.stayflow.reporting.application.port.inbound.ReadGuestAnalyticsUseCase
import com.diid.stayflow.reporting.application.port.inbound.ReadNightAuditUseCase
import com.diid.stayflow.reporting.application.port.inbound.RunReportUseCase
import com.diid.stayflow.reporting.application.query.AnalyticsQuery
import com.diid.stayflow.reporting.application.query.DashboardQuery
import com.diid.stayflow.reporting.application.query.NightAuditQuery
import com.diid.stayflow.reporting.application.query.ReportCatalogQuery
import com.diid.stayflow.reporting.application.query.ReportQuery
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.http.ContentDisposition
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.Instant
import java.time.LocalDate

@RestController
@RequestMapping("/api/reporting/accommodations/{accommodationId}")
class ReportingController(
    private val dashboard: ReadDashboardUseCase,
    private val reports: ListReportsUseCase,
    private val run: RunReportUseCase,
    private val export: ExportReportUseCase,
    private val nightAudit: ReadNightAuditUseCase,
    private val guestAnalytics: ReadGuestAnalyticsUseCase,
    private val cashAnalytics: ReadCashAnalyticsUseCase,
    private val demandAnalytics: ReadDemandAnalyticsUseCase,
) {
    @GetMapping("/dashboard")
    fun dashboard(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate?,
    ) = dashboard.execute(DashboardQuery(accommodationId, date)).response()

    @GetMapping("/reports")
    fun reports(
        @PathVariable accommodationId: String,
    ) = reports.execute(ReportCatalogQuery(accommodationId)).map { it.response() }

    @GetMapping("/reports/{key}")
    fun report(
        @PathVariable accommodationId: String,
        @PathVariable key: String,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam(defaultValue = "false") lowStock: Boolean,
    ) = run.execute(ReportQuery(accommodationId, key, from, to, lowStock)).response()

    @GetMapping("/reports/{key}/export")
    fun export(
        @PathVariable accommodationId: String,
        @PathVariable key: String,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) from: LocalDate?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) to: LocalDate?,
        @RequestParam(defaultValue = "false") lowStock: Boolean,
    ): ResponseEntity<ByteArray> {
        val file = export.execute(ReportQuery(accommodationId, key, from, to, lowStock))
        return ResponseEntity
            .ok()
            .contentType(MediaType.parseMediaType(XLSX))
            .header(
                HttpHeaders.CONTENT_DISPOSITION,
                ContentDisposition
                    .attachment()
                    .filename(file.fileName)
                    .build()
                    .toString(),
            ).body(file.content)
    }

    @GetMapping("/night-audit")
    fun nightAudit(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) date: LocalDate?,
    ) = nightAudit.execute(NightAuditQuery(accommodationId, date)).response()

    @GetMapping("/analytics/guests")
    fun guestAnalytics(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) from: Instant?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) to: Instant?,
    ) = guestAnalytics.execute(AnalyticsQuery(accommodationId, from, to)).response()

    @GetMapping("/analytics/cash")
    fun cashAnalytics(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) from: Instant?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) to: Instant?,
    ) = cashAnalytics.execute(AnalyticsQuery(accommodationId, from, to)).response()

    @GetMapping("/analytics/demand")
    fun demandAnalytics(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) from: Instant?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) to: Instant?,
    ) = demandAnalytics.execute(AnalyticsQuery(accommodationId, from, to)).response()

    private companion object {
        const val XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    }
}
