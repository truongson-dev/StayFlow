package com.diid.stayflow.dataimport.application.service

import com.diid.stayflow.dataimport.application.result.ImportErrorResult
import com.diid.stayflow.dataimport.application.result.ImportReportResult
import com.diid.stayflow.dataimport.application.result.ImportRowResult
import com.diid.stayflow.dataimport.application.result.SkippedSheetResult
import com.diid.stayflow.dataimport.domain.model.ImportLimits
import com.diid.stayflow.dataimport.domain.model.ImportRow
import com.diid.stayflow.dataimport.domain.model.ImportTally
import com.diid.stayflow.dataimport.domain.model.RowOutcome
import com.diid.stayflow.dataimport.domain.model.RowReport
import com.diid.stayflow.dataimport.domain.model.SkippedSheet

internal fun importReport(
    applied: Boolean,
    reports: List<RowReport>,
    skipped: List<SkippedSheet>,
    held: List<ImportRow> = emptyList(),
): ImportReportResult {
    val tally = ImportTally.of(reports)
    return ImportReportResult(
        applied,
        tally.add,
        tally.change,
        tally.unchanged,
        tally.error,
        reports
            .filter { it.outcome == RowOutcome.ERROR }
            .take(ImportLimits.MAX_LISTED_ERRORS)
            .map {
                val reason = requireNotNull(it.reason)
                ImportErrorResult(it.row.sheet.name, it.row.number, reason.code, reason.column?.name, reason.params)
            },
        reports
            .filter { it.outcome == RowOutcome.ADD || it.outcome == RowOutcome.CHANGE }
            .map { readRow(it.row) },
        skipped.map { SkippedSheetResult(it.name, it.code) },
        (reports.map { it.row } + held).sortedWith(compareBy({ it.sheet.ordinal }, { it.number })).map(::readRow),
    )
}

private fun readRow(row: ImportRow) = ImportRowResult(row.sheet.name, row.number, row.cells.mapKeys { cell -> cell.key.name })
