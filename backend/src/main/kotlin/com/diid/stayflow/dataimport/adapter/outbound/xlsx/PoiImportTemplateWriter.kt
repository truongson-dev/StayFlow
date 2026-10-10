package com.diid.stayflow.dataimport.adapter.outbound.xlsx

import com.diid.stayflow.dataimport.application.port.outbound.ImportTemplateWriter
import com.diid.stayflow.dataimport.application.port.outbound.TemplateContent
import com.diid.stayflow.dataimport.application.port.outbound.TemplateRow
import com.diid.stayflow.dataimport.domain.model.CellKind
import com.diid.stayflow.dataimport.domain.model.ImportColumn
import com.diid.stayflow.dataimport.domain.model.ImportLabels
import com.diid.stayflow.dataimport.domain.model.ImportSheet
import com.diid.stayflow.dataimport.domain.service.WorkbookInterpreter
import org.apache.poi.ss.usermodel.BorderStyle
import org.apache.poi.ss.usermodel.FillPatternType
import org.apache.poi.ss.usermodel.HorizontalAlignment
import org.apache.poi.ss.usermodel.VerticalAlignment
import org.apache.poi.ss.util.CellRangeAddressList
import org.apache.poi.xssf.usermodel.XSSFCellStyle
import org.apache.poi.xssf.usermodel.XSSFColor
import org.apache.poi.xssf.usermodel.XSSFSheet
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import java.io.ByteArrayOutputStream
import java.math.BigDecimal

/**
 * The template the owner fills in: a guide sheet that says in plain words how it works, then one sheet per catalog with
 * a styled header, the required columns marked, lists to pick from where a cell takes only a few words, and the hotel's
 * own records already in place.
 */
class PoiImportTemplateWriter : ImportTemplateWriter {
    override fun write(content: TemplateContent): ByteArray =
        XSSFWorkbook().use { workbook ->
            val styles = Styles(workbook)
            val sheets = ImportSheet.entries.filter { it in content.sheets }
            guide(workbook, styles, sheets, content.marked)
            sheets.forEach { sheet -> data(workbook, styles, sheet, content.sheets.getValue(sheet)) }
            ByteArrayOutputStream().use {
                workbook.write(it)
                it.toByteArray()
            }
        }

    private fun guide(
        workbook: XSSFWorkbook,
        styles: Styles,
        sheets: List<ImportSheet>,
        marked: Boolean,
    ) {
        val sheet = workbook.createSheet(WorkbookInterpreter.GUIDE_SHEET)
        sheet.setColumnWidth(0, GUIDE_WIDTH * UNIT)
        sheet.setColumnWidth(1, GUIDE_WIDTH * UNIT)
        sheet.createRow(0).createCell(0).apply {
            setCellValue("Hướng dẫn nhập dữ liệu")
            cellStyle = styles.title
        }
        val lines = guideLines(sheets, marked)
        lines.forEachIndexed { index, line ->
            sheet.createRow(index + 2).createCell(0).apply {
                setCellValue("${index + 1}. $line")
                cellStyle = styles.wrap
            }
            sheet.addMergedRegion(
                org.apache.poi.ss.util
                    .CellRangeAddress(index + 2, index + 2, 0, 1),
            )
            sheet.getRow(index + 2).heightInPoints = GUIDE_LINE_POINTS
        }
        val firstSheetRow = lines.size + 3
        sheet.createRow(firstSheetRow).createCell(0).apply {
            setCellValue("Các trang tính")
            cellStyle = styles.title
        }
        sheets.forEachIndexed { index, entry ->
            val row = sheet.createRow(firstSheetRow + 1 + index)
            row.createCell(0).apply {
                setCellValue(entry.title)
                cellStyle = styles.bold
            }
            row.createCell(1).apply {
                setCellValue(entry.meaning)
                cellStyle = styles.wrap
            }
        }
    }

    /** The guide says nothing about a catalog the template does not carry. */
    private fun guideLines(
        sheets: List<ImportSheet>,
        marked: Boolean,
    ): List<String> {
        fun has(vararg wanted: ImportSheet) = wanted.any { it in sheets }
        val codes =
            listOfNotNull(
                "Mã tầng".takeIf { has(ImportSheet.FLOORS) },
                "Mã hạng phòng".takeIf { has(ImportSheet.ROOM_TYPES) },
                "Mã phòng".takeIf { has(ImportSheet.ROOMS) },
                "Mã mặt hàng".takeIf { has(ImportSheet.ITEMS) },
                "Mã nhà cung cấp".takeIf { has(ImportSheet.SUPPLIERS) },
            )
        val systemCodes =
            listOfNotNull(
                "Mã mặt hàng".takeIf { has(ImportSheet.ITEMS) },
                "mã nhà cung cấp".takeIf { has(ImportSheet.SUPPLIERS) },
            )
        val byName =
            listOfNotNull(
                "Mặt hàng".takeIf { has(ImportSheet.ITEMS) },
                "nhà cung cấp".takeIf { has(ImportSheet.SUPPLIERS) },
            )
        return listOfNotNull(
            "Ô tô màu vàng là ô cần điền hoặc cần sửa. Điền xong, lưu file rồi tải lên lại bằng cách \"Tự nhập vào file mẫu\"."
                .takeIf { marked },
            "Mỗi trang tính ở bên dưới là một danh mục. Điền thêm dòng mới, hoặc sửa các dòng đã có sẵn, rồi tải file lên lại.",
            "Cột có dấu * là bắt buộc. Cột còn lại có thể để trống.",
            "Hệ thống tìm lại bản ghi cũ theo mã (${codes.joinToString(", ")}).".let {
                if (byName.isEmpty()) it else "$it ${byName.joinToString(" và ")} không có mã thì tìm theo tên."
            },
            "Dòng có mã hoặc tên trùng bản ghi cũ sẽ cập nhật bản ghi đó. Dòng mới sẽ được thêm. Không có gì bị xóa.",
            "Ô để trống ở bản ghi đã có nghĩa là giữ nguyên giá trị hiện tại.",
            "${systemCodes.joinToString(
                " và ",
            )} do hệ thống tạo. Dòng mới thì để trống ${if (systemCodes.size > 1) "hai cột này" else "cột này"}."
                .takeIf { systemCodes.isNotEmpty() },
            "Hàng hóa bắt buộc có đơn vị tính. Dịch vụ không điền thì tự là \"lần\".".takeIf { has(ImportSheet.ITEMS) },
            "Hạng phòng mới cần đủ bốn mức giá. Người lớn tiêu chuẩn mặc định 2, trẻ em tiêu chuẩn mặc định 0, tối đa mặc định bằng tiêu chuẩn."
                .takeIf { has(ImportSheet.ROOM_TYPES) },
            "Phòng mới cần có Hạng phòng và Tầng, ghi theo mã (hoặc tên) của hạng phòng và tầng đã có trong khách sạn."
                .takeIf { has(ImportSheet.ROOMS) },
            "Tên các trang tính và tiêu đề cột cần giữ nguyên.",
        )
    }

    private fun data(
        workbook: XSSFWorkbook,
        styles: Styles,
        entry: ImportSheet,
        rows: List<TemplateRow>,
    ) {
        val sheet = workbook.createSheet(entry.title)
        val columns = entry.columns
        sheet.createFreezePane(0, 1)
        val header = sheet.createRow(0)
        header.heightInPoints = HEADER_POINTS
        columns.forEachIndexed { index, column ->
            sheet.setColumnWidth(index, width(column) * UNIT)
            header.createCell(index).apply {
                setCellValue(if (column.required) "${column.header} *" else column.header)
                cellStyle = if (column.required) styles.requiredHeader else styles.header
            }
        }
        rows.forEachIndexed { rowIndex, templateRow ->
            val row = sheet.createRow(rowIndex + 1)
            columns.forEachIndexed { index, column ->
                val flagged = column in templateRow.toFill
                val value = templateRow.cells[column]
                if (value == null && !flagged) return@forEachIndexed
                row.createCell(index).apply {
                    when {
                        value == null -> {
                            setBlank()
                        }

                        column.kind in NUMERIC_KINDS && plainNumber.matches(value) -> {
                            setCellValue(value.toBigDecimal().toDouble())
                        }

                        else -> {
                            setCellValue(value)
                        }
                    }
                    cellStyle = styles.body(column.kind, flagged, value)
                }
            }
        }
        columns.forEachIndexed { index, column -> choices(sheet, index, column) }
        sheet.setAutoFilter(
            org.apache.poi.ss.util
                .CellRangeAddress(0, 0, 0, columns.lastIndex),
        )
    }

    /** A drop-down on every cell a person could fill, so the few allowed words are picked and never mistyped. */
    private fun choices(
        sheet: XSSFSheet,
        index: Int,
        column: ImportColumn,
    ) {
        val allowed =
            when (column.kind) {
                CellKind.ITEM_TYPE -> ImportLabels.itemTypes.values.toList()
                CellKind.ITEM_GROUP -> ImportLabels.itemGroups.values.toList()
                CellKind.YES_NO -> listOf(ImportLabels.YES, ImportLabels.NO)
                else -> return
            }
        val helper = sheet.dataValidationHelper
        val validation =
            helper.createValidation(
                helper.createExplicitListConstraint(allowed.toTypedArray()),
                CellRangeAddressList(1, VALIDATED_ROWS, index, index),
            )
        validation.showErrorBox = true
        sheet.addValidationData(validation)
    }

    private fun width(column: ImportColumn): Int =
        when (column.kind) {
            CellKind.WHOLE_NUMBER -> NUMBER_WIDTH
            CellKind.MONEY -> MONEY_WIDTH
            CellKind.ITEM_TYPE, CellKind.ITEM_GROUP, CellKind.YES_NO -> CHOICE_WIDTH
            CellKind.TEXT -> maxOf(TEXT_WIDTH, column.header.length + 6)
        }

    private class Styles(
        workbook: XSSFWorkbook,
    ) {
        private val formats = workbook.createDataFormat()
        private val teal = XSSFColor(byteArrayOf(0x1E, 0x91.toByte(), 0xB6.toByte()), null)
        private val deepTeal = XSSFColor(byteArrayOf(0x0F, 0x6A, 0x86.toByte()), null)
        private val white = XSSFColor(byteArrayOf(0xFF.toByte(), 0xFF.toByte(), 0xFF.toByte()), null)
        private val yellow = XSSFColor(byteArrayOf(0xFF.toByte(), 0xEB.toByte(), 0x9C.toByte()), null)
        private val line = XSSFColor(byteArrayOf(0xD9.toByte(), 0xE2.toByte(), 0xE8.toByte()), null)

        val title: XSSFCellStyle =
            workbook.createCellStyle().apply {
                setFont(
                    workbook.createFont().apply {
                        bold = true
                        fontHeightInPoints = TITLE_POINTS
                    },
                )
            }
        val bold: XSSFCellStyle =
            workbook.createCellStyle().apply {
                setFont(workbook.createFont().apply { bold = true })
                verticalAlignment = VerticalAlignment.TOP
            }
        val wrap: XSSFCellStyle =
            workbook.createCellStyle().apply {
                wrapText = true
                verticalAlignment = VerticalAlignment.TOP
            }
        val header: XSSFCellStyle = headerStyle(workbook, teal)
        val requiredHeader: XSSFCellStyle = headerStyle(workbook, deepTeal)
        private val body: XSSFCellStyle = bodyStyle(workbook, null, false)
        private val number: XSSFCellStyle = bodyStyle(workbook, "0", false)
        private val money: XSSFCellStyle = bodyStyle(workbook, "#,##0", false)
        private val flaggedBody: XSSFCellStyle = bodyStyle(workbook, null, true)
        private val flaggedNumber: XSSFCellStyle = bodyStyle(workbook, "0", true)
        private val flaggedMoney: XSSFCellStyle = bodyStyle(workbook, "#,##0", true)

        /** A number is shown as one only when it was written as one; any other text stays as the file had it. */
        fun body(
            kind: CellKind,
            flagged: Boolean,
            value: String?,
        ): XSSFCellStyle {
            val numeric = kind in NUMERIC_KINDS && value != null && plainNumber.matches(value)
            return when {
                numeric && kind == CellKind.MONEY -> if (flagged) flaggedMoney else money
                numeric -> if (flagged) flaggedNumber else number
                else -> if (flagged) flaggedBody else body
            }
        }

        private fun headerStyle(
            workbook: XSSFWorkbook,
            fill: XSSFColor,
        ) = workbook.createCellStyle().apply {
            setFont(
                workbook.createFont().apply {
                    bold = true
                    setColor(white)
                },
            )
            setFillForegroundColor(fill)
            fillPattern = FillPatternType.SOLID_FOREGROUND
            alignment = HorizontalAlignment.LEFT
            verticalAlignment = VerticalAlignment.CENTER
            wrapText = true
        }

        private fun bodyStyle(
            workbook: XSSFWorkbook,
            format: String?,
            flagged: Boolean,
        ) = workbook.createCellStyle().apply {
            format?.let { dataFormat = formats.getFormat(it) }
            if (flagged) {
                setFillForegroundColor(yellow)
                fillPattern = FillPatternType.SOLID_FOREGROUND
            }
            setBottomBorderColor(line)
            borderBottom = BorderStyle.THIN
            verticalAlignment = VerticalAlignment.CENTER
        }
    }

    private companion object {
        val NUMERIC_KINDS = setOf(CellKind.WHOLE_NUMBER, CellKind.MONEY)
        val plainNumber = Regex("^\\d{1,15}$")
        const val UNIT = 256
        const val GUIDE_WIDTH = 60
        const val GUIDE_LINE_POINTS = 32f
        const val HEADER_POINTS = 30f
        const val TITLE_POINTS: Short = 14
        const val NUMBER_WIDTH = 18
        const val MONEY_WIDTH = 22
        const val CHOICE_WIDTH = 16
        const val TEXT_WIDTH = 26
        const val VALIDATED_ROWS = 1000
    }
}
