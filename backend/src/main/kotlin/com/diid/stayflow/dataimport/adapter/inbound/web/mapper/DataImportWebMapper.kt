package com.diid.stayflow.dataimport.adapter.inbound.web.mapper

import com.diid.stayflow.dataimport.adapter.inbound.web.response.ApplyImportRequest
import com.diid.stayflow.dataimport.adapter.inbound.web.response.DownloadReadFileRequest
import com.diid.stayflow.dataimport.adapter.inbound.web.response.ImportErrorResponse
import com.diid.stayflow.dataimport.adapter.inbound.web.response.ImportReportResponse
import com.diid.stayflow.dataimport.adapter.inbound.web.response.ImportRowResponse
import com.diid.stayflow.dataimport.adapter.inbound.web.response.SkippedSheetResponse
import com.diid.stayflow.dataimport.application.command.ApplyImportCommand
import com.diid.stayflow.dataimport.application.command.ConfirmedImportRow
import com.diid.stayflow.dataimport.application.command.DownloadReadFileCommand
import com.diid.stayflow.dataimport.application.result.ImportReportResult

fun ImportReportResult.response() =
    ImportReportResponse(
        applied,
        add,
        change,
        unchanged,
        error,
        errors.map { ImportErrorResponse(it.sheet, it.row, it.code, it.column, it.params.ifEmpty { null }) },
        rows.map { ImportRowResponse(it.sheet, it.number, it.cells) },
        skipped.map { SkippedSheetResponse(it.name, it.code) },
        readRows.map { ImportRowResponse(it.sheet, it.number, it.cells) },
    )

fun ApplyImportRequest.command(accommodationId: String) =
    ApplyImportCommand(accommodationId, rows.map { ConfirmedImportRow(it.sheet, it.number, it.cells) })

fun DownloadReadFileRequest.command(accommodationId: String) =
    DownloadReadFileCommand(accommodationId, rows.map { ConfirmedImportRow(it.sheet, it.number, it.cells) })
