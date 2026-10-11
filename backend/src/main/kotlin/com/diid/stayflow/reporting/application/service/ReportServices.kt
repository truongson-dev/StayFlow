package com.diid.stayflow.reporting.application.service

import com.diid.stayflow.reporting.application.port.inbound.ExportReportUseCase
import com.diid.stayflow.reporting.application.port.inbound.ListReportsUseCase
import com.diid.stayflow.reporting.application.port.inbound.RunReportUseCase
import com.diid.stayflow.reporting.application.port.outbound.ReportWorkbook
import com.diid.stayflow.reporting.application.port.outbound.ReportingUnitOfWork
import com.diid.stayflow.reporting.application.query.ReportCatalogQuery
import com.diid.stayflow.reporting.application.query.ReportQuery
import com.diid.stayflow.reporting.application.result.ReportCatalogEntryResult
import com.diid.stayflow.reporting.application.result.ReportFileResult
import com.diid.stayflow.reporting.application.result.ReportResult
import com.diid.stayflow.reporting.domain.model.Report
import com.diid.stayflow.reporting.domain.model.ReportDefinition
import com.diid.stayflow.reporting.domain.model.ReportRange

class ListReportsService(
    private val work: ReportingUnitOfWork,
    private val access: ReportingAccess,
) : ListReportsUseCase {
    override fun execute(query: ReportCatalogQuery): List<ReportCatalogEntryResult> =
        reportingOperation {
            work.execute {
                access.require(query.accommodationId, ReportingPermission.REPORT_READ)
                ReportDefinition.entries.map { it.result() }
            }
        }
}

class RunReportService(
    private val work: ReportingUnitOfWork,
    private val access: ReportingAccess,
    private val runner: ReportRunner,
) : RunReportUseCase {
    override fun execute(query: ReportQuery): ReportResult =
        reportingOperation { work.execute { report(access, runner, query, ReportingPermission.REPORT_READ).result() } }
}

class ExportReportService(
    private val work: ReportingUnitOfWork,
    private val access: ReportingAccess,
    private val runner: ReportRunner,
    private val workbook: ReportWorkbook,
) : ExportReportUseCase {
    override fun execute(query: ReportQuery): ReportFileResult =
        reportingOperation {
            val report = work.execute { report(access, runner, query, ReportingPermission.REPORT_EXPORT) }
            ReportFileResult("${report.definition.key}_${report.range.from}_${report.range.to}.xlsx", workbook.render(report))
        }
}

/** Authorizes first, so an unknown key or a bad range never tells a foreign caller anything. */
private fun report(
    access: ReportingAccess,
    runner: ReportRunner,
    query: ReportQuery,
    permission: String,
): Report {
    val scope = access.require(query.accommodationId, permission)
    val definition = ReportDefinition.of(query.key)
    if (query.lowStock && definition != ReportDefinition.INVENTORY) {
        com.diid.stayflow.reporting.domain.exception
            .invalidField("lowStock", "Low-stock filtering requires the inventory report")
    }
    return runner.run(scope, definition, ReportRange.of(query.from, query.to, scope.today), query.lowStock)
}
