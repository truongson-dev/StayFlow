package com.diid.stayflow.reporting.application.port.inbound

import com.diid.stayflow.reporting.application.query.AnalyticsQuery
import com.diid.stayflow.reporting.application.query.DashboardQuery
import com.diid.stayflow.reporting.application.query.NightAuditQuery
import com.diid.stayflow.reporting.application.query.ReportCatalogQuery
import com.diid.stayflow.reporting.application.query.ReportQuery
import com.diid.stayflow.reporting.application.result.CashAnalyticsResult
import com.diid.stayflow.reporting.application.result.DashboardResult
import com.diid.stayflow.reporting.application.result.DemandAnalyticsResult
import com.diid.stayflow.reporting.application.result.GuestAnalyticsResult
import com.diid.stayflow.reporting.application.result.NightAuditResult
import com.diid.stayflow.reporting.application.result.ReportCatalogEntryResult
import com.diid.stayflow.reporting.application.result.ReportFileResult
import com.diid.stayflow.reporting.application.result.ReportResult

fun interface ReadDashboardUseCase {
    fun execute(query: DashboardQuery): DashboardResult
}

fun interface ListReportsUseCase {
    fun execute(query: ReportCatalogQuery): List<ReportCatalogEntryResult>
}

fun interface RunReportUseCase {
    fun execute(query: ReportQuery): ReportResult
}

/** The report as an xlsx workbook: title, range, header, rows and the total row; money as `#,##0`. */
fun interface ExportReportUseCase {
    fun execute(query: ReportQuery): ReportFileResult
}

/** Read-only checks; nothing is closed or corrected. */
fun interface ReadNightAuditUseCase {
    fun execute(query: NightAuditQuery): NightAuditResult
}

/** Who the hotel's guests are, from the common data they share, for the last N days and the N before them. */
fun interface ReadGuestAnalyticsUseCase {
    fun execute(query: AnalyticsQuery): GuestAnalyticsResult
}

/** Money in and out of the cash book; refused for a hotel that runs on an external PMS. */
fun interface ReadCashAnalyticsUseCase {
    fun execute(query: AnalyticsQuery): CashAnalyticsResult
}

/** How busy the hotel is by weekday, how far ahead guests book and which room types sell. */
fun interface ReadDemandAnalyticsUseCase {
    fun execute(query: AnalyticsQuery): DemandAnalyticsResult
}
