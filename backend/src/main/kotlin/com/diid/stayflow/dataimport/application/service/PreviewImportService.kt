package com.diid.stayflow.dataimport.application.service

import com.diid.stayflow.dataimport.application.command.ImportSource
import com.diid.stayflow.dataimport.application.command.PreviewImportCommand
import com.diid.stayflow.dataimport.application.port.inbound.PreviewImportUseCase
import com.diid.stayflow.dataimport.application.port.outbound.ImportColumnUnderstanding
import com.diid.stayflow.dataimport.application.port.outbound.ImportUnitOfWork
import com.diid.stayflow.dataimport.application.port.outbound.ImportWorkbookReader
import com.diid.stayflow.dataimport.application.result.ImportReportResult
import com.diid.stayflow.dataimport.domain.model.ImportLimits
import com.diid.stayflow.dataimport.domain.model.SheetMapping
import com.diid.stayflow.dataimport.domain.model.SheetSample
import com.diid.stayflow.dataimport.domain.model.WorkbookContent
import com.diid.stayflow.dataimport.domain.service.WorkbookInterpreter

/**
 * Reads the file, then runs every row through the owning contexts inside a transaction that is rolled back, so each
 * row meets the very rules a manual entry meets while nothing is saved. A file from another system is understood
 * before that transaction opens: the wait for the understanding never holds a database transaction. A sheet the actor
 * may not import is reported as skipped and none of its rows runs, whichever way the file was understood.
 */
class PreviewImportService(
    private val access: ImportAccess,
    private val reader: ImportWorkbookReader,
    private val understanding: ImportColumnUnderstanding,
    private val runner: ImportRunner,
    private val work: ImportUnitOfWork,
) : PreviewImportUseCase {
    override fun execute(command: PreviewImportCommand): ImportReportResult =
        dataImportOperation {
            val allowed = access.allowedSheets(command.accommodationId)
            val content = reader.read(command.content)
            val mappings =
                when (command.source) {
                    ImportSource.TEMPLATE -> WorkbookInterpreter.mapTemplate(content, allowed)
                    ImportSource.EXTERNAL -> understand(content)
                }
            val interpretation = WorkbookInterpreter.interpret(content, mappings, allowed)
            val reports =
                work.dryRun { isolation ->
                    runner.run(command.accommodationId, runner.load(command.accommodationId, allowed), interpretation.rows, isolation)
                }
            importReport(false, reports, interpretation.skipped, interpretation.held)
        }

    /** Only what the model returned that fits the file is kept: a position that exists and a column of the chosen sheet. */
    private fun understand(content: WorkbookContent): List<SheetMapping> {
        val samples =
            content.sheets
                .mapIndexed { index, sheet ->
                    SheetSample(
                        index,
                        sheet.name,
                        sheet.header.take(ImportLimits.MAX_COLUMNS),
                        sheet.rows.take(SAMPLE_ROWS).map { it.cells.take(ImportLimits.MAX_COLUMNS) },
                    )
                }.filter { it.header.any { cell -> cell.isNotBlank() } }
                .take(ImportLimits.MAX_SHEETS)
        return understanding
            .understand(samples)
            .mapNotNull { mapping ->
                val sample = samples.firstOrNull { it.index == mapping.index }
                val sheet = mapping.sheet
                if (sample == null || sheet == null) {
                    null
                } else {
                    SheetMapping(
                        mapping.index,
                        sheet,
                        mapping.columns.filter { (position, column) ->
                            position in sample.header.indices && column.sheet == sheet && !column.system
                        },
                    )
                }
            }
    }

    private companion object {
        /** Rows of a sheet shown to the understanding: enough to tell a phone number from a price. */
        const val SAMPLE_ROWS = 3
    }
}
