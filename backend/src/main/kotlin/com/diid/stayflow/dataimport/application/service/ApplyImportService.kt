package com.diid.stayflow.dataimport.application.service

import com.diid.stayflow.dataimport.application.command.ApplyImportCommand
import com.diid.stayflow.dataimport.application.port.inbound.ApplyImportUseCase
import com.diid.stayflow.dataimport.application.port.outbound.ImportUnitOfWork
import com.diid.stayflow.dataimport.application.result.ImportReportResult
import com.diid.stayflow.dataimport.domain.model.RowOutcome

/**
 * Imports the rows the owner confirmed, all in one transaction. Every row is checked again against what the hotel has
 * now; if any row is refused nothing is kept and the refused rows are reported, because a half-imported file is harder
 * to repair than none. A confirmed row of a sheet the actor may not import refuses the whole request ([ConfirmedRows]).
 */
class ApplyImportService(
    private val access: ImportAccess,
    private val runner: ImportRunner,
    private val work: ImportUnitOfWork,
) : ApplyImportUseCase {
    override fun execute(command: ApplyImportCommand): ImportReportResult =
        dataImportOperation {
            val allowed = access.allowedSheets(command.accommodationId)
            val rows = ConfirmedRows.read(command.rows, allowed)
            val reports =
                work.commitIf({ done -> done.none { it.outcome == RowOutcome.ERROR } }) { isolation ->
                    runner.run(command.accommodationId, runner.load(command.accommodationId, allowed), rows, isolation)
                }
            importReport(reports.none { it.outcome == RowOutcome.ERROR }, reports, emptyList())
        }
}
