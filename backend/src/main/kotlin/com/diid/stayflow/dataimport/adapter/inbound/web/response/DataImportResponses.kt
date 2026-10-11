package com.diid.stayflow.dataimport.adapter.inbound.web.response

import com.fasterxml.jackson.annotation.JsonInclude

@JsonInclude(JsonInclude.Include.NON_NULL)
data class DataImportErrorResponse(
    val code: String,
    val message: String?,
    val params: Map<String, Any>? = null,
)

data class ImportErrorResponse(
    val sheet: String,
    val row: Int,
    val code: String,
    val column: String?,
    val params: Map<String, Any>?,
)

data class ImportRowResponse(
    val sheet: String,
    val number: Int,
    val cells: Map<String, String>,
)

data class SkippedSheetResponse(
    val name: String,
    val code: String,
)

data class ImportReportResponse(
    val applied: Boolean,
    val add: Int,
    val change: Int,
    val unchanged: Int,
    val error: Int,
    val errors: List<ImportErrorResponse>,
    val rows: List<ImportRowResponse>,
    val skipped: List<SkippedSheetResponse>,
    val readRows: List<ImportRowResponse>,
)

data class ConfirmedImportRowRequest(
    val sheet: String,
    val number: Int,
    val cells: Map<String, String>,
)

data class ApplyImportRequest(
    val rows: List<ConfirmedImportRowRequest>,
)

data class DownloadReadFileRequest(
    val rows: List<ConfirmedImportRowRequest>,
)
