package com.diid.stayflow.reporting.adapter.outbound.xlsx

import com.diid.stayflow.reporting.application.port.outbound.ReportWorkbook
import com.diid.stayflow.reporting.domain.model.Report
import com.diid.stayflow.reporting.domain.model.ReportColumnKind
import org.apache.poi.ss.usermodel.CellStyle
import org.apache.poi.ss.usermodel.FillPatternType
import org.apache.poi.ss.usermodel.Row
import org.apache.poi.xssf.usermodel.XSSFColor
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import java.io.ByteArrayOutputStream
import java.math.BigDecimal

/**
 * The DiPMS report sheet (contract 08 §2, Q22): title on row 1, range on row 2, header on row 4, one row per report
 * row, then `Tổng cộng` unless the report is empty. Money uses `#,##0`, percentages `0.0`.
 */
class PoiReportWorkbook : ReportWorkbook {
    override fun render(report: Report): ByteArray =
        XSSFWorkbook().use { workbook ->
            val sheet = workbook.createSheet(SHEET)
            val formats = workbook.createDataFormat()
            val boldFont = workbook.createFont().apply { bold = true }
            val title =
                workbook.createCellStyle().apply {
                    setFont(
                        workbook.createFont().apply {
                            bold = true
                            fontHeightInPoints = TITLE_POINTS
                        },
                    )
                }
            val header =
                workbook.createCellStyle().apply {
                    setFont(
                        workbook.createFont().apply {
                            bold = true
                            setColor(XSSFColor(byteArrayOf(0xFF.toByte(), 0xFF.toByte(), 0xFF.toByte()), null))
                        },
                    )
                    setFillForegroundColor(XSSFColor(byteArrayOf(0x1E, 0x91.toByte(), 0xB6.toByte()), null))
                    fillPattern = FillPatternType.SOLID_FOREGROUND
                }
            val styles =
                mapOf(
                    ReportColumnKind.MONEY to workbook.createCellStyle().apply { dataFormat = formats.getFormat("#,##0") },
                    ReportColumnKind.PERCENT to workbook.createCellStyle().apply { dataFormat = formats.getFormat("0.0") },
                )
            val totalStyles =
                styles.mapValues { (_, style) ->
                    workbook.createCellStyle().apply {
                        cloneStyleFrom(style)
                        setFont(boldFont)
                    }
                } + (ReportColumnKind.NUMBER to workbook.createCellStyle().apply { setFont(boldFont) })
            sheet.createRow(TITLE_ROW).createCell(0).apply {
                setCellValue(report.definition.title)
                cellStyle = title
            }
            sheet.createRow(RANGE_ROW).createCell(0).setCellValue("Từ ${report.range.from} đến ${report.range.to}")
            val headerRow = sheet.createRow(HEADER_ROW)
            report.columns.forEachIndexed { index, column ->
                sheet.setColumnWidth(index, WIDTH * 256)
                headerRow.createCell(index).apply {
                    setCellValue(column.label)
                    cellStyle = header
                }
            }
            var rowIndex = HEADER_ROW + 1
            report.rows.forEach { values ->
                val row = sheet.createRow(rowIndex++)
                report.columns.forEachIndexed { index, column ->
                    val value = values[column.key]
                    row.value(index, (value as? String)?.let(column.codes::get) ?: value, styles[column.kind])
                }
            }
            // B95: an empty report has nothing to total.
            if (report.rows.isNotEmpty()) {
                val totals = sheet.createRow(rowIndex)
                totals.createCell(0).apply {
                    setCellValue(TOTAL)
                    cellStyle = workbook.createCellStyle().apply { setFont(boldFont) }
                }
                report.columns.forEachIndexed { index, column ->
                    if (index > 0 && column.key in report.totals) totals.value(index, report.totals[column.key], totalStyles[column.kind])
                }
            }
            ByteArrayOutputStream().also(workbook::write).toByteArray()
        }

    private fun Row.value(
        column: Int,
        value: Any?,
        style: CellStyle?,
    ) {
        val cell = createCell(column)
        when (value) {
            null -> return
            is Long -> cell.setCellValue(value.toDouble())
            is Int -> cell.setCellValue(value.toDouble())
            is BigDecimal -> cell.setCellValue(value.toDouble())
            else -> cell.setCellValue(value.toString())
        }
        if (style != null && value !is String) cell.cellStyle = style
    }

    private companion object {
        const val SHEET = "Báo cáo"
        const val TOTAL = "Tổng cộng"
        const val TITLE_ROW = 0
        const val RANGE_ROW = 1
        const val HEADER_ROW = 3
        const val WIDTH = 18
        const val TITLE_POINTS: Short = 14
    }
}
