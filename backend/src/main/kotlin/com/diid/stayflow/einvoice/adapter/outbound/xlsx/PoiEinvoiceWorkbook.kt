package com.diid.stayflow.einvoice.adapter.outbound.xlsx

import com.diid.stayflow.einvoice.application.port.outbound.EinvoiceWorkbook
import com.diid.stayflow.einvoice.domain.model.Einvoice
import org.apache.poi.ss.usermodel.CellStyle
import org.apache.poi.ss.usermodel.FillPatternType
import org.apache.poi.ss.usermodel.Row
import org.apache.poi.xssf.usermodel.XSSFColor
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import java.io.ByteArrayOutputStream

/**
 * Sheet `HDDT` of DiPMS `buildExportWorkbook` plus the buyer's company name as a trailing column (the 18 DiPMS columns keep their positions): 19 columns, one row
 * per line, then the three total rows. Money columns use `#,##0`.
 */
class PoiEinvoiceWorkbook : EinvoiceWorkbook {
    override fun render(
        invoice: Einvoice,
        bookingCode: String?,
    ): ByteArray =
        XSSFWorkbook().use { workbook ->
            val sheet = workbook.createSheet(SHEET)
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
            val money = workbook.createCellStyle().apply { dataFormat = workbook.createDataFormat().getFormat("#,##0") }
            val headerRow = sheet.createRow(0)
            COLUMNS.forEachIndexed { index, (title, width) ->
                sheet.setColumnWidth(index, width * 256)
                headerRow.createCell(index).apply {
                    setCellValue(title)
                    cellStyle = header
                }
            }
            var rowIndex = 1
            invoice.lines.sortedBy { it.lineNo }.forEach { line ->
                val row = sheet.createRow(rowIndex++)
                listOf(
                    invoice.code,
                    invoice.template.orEmpty(),
                    invoice.serial,
                    bookingCode.orEmpty(),
                    invoice.buyer.name,
                    invoice.buyer.taxCode.orEmpty(),
                    invoice.buyer.address.orEmpty(),
                    invoice.buyer.email.orEmpty(),
                    invoice.paymentMethod,
                ).forEachIndexed { index, value -> row.createCell(index).setCellValue(value) }
                row.number(LINE_NO, line.lineNo.toLong(), null)
                row.createCell(DESCRIPTION).setCellValue(line.description)
                row.createCell(UNIT).setCellValue(line.unit)
                row.number(QUANTITY, line.quantity.toLong(), null)
                row.number(UNIT_PRICE, line.unitPrice, money)
                row.number(AMOUNT, line.amount, money)
                // A line not subject to VAT is written as MISA's KCT.
                line.vatPercent?.let { row.number(VAT_PERCENT, it.toLong(), null) } ?: row.createCell(VAT_PERCENT).setCellValue("KCT")
                row.number(VAT_AMOUNT, line.vatAmount, money)
                row.number(TOTAL, line.total, money)
                row.createCell(LEGAL_NAME).setCellValue(invoice.buyer.legalName.orEmpty())
            }
            listOf(
                Triple("Cộng tiền hàng hóa, dịch vụ", AMOUNT, invoice.baseAmount),
                Triple("Tiền thuế GTGT", VAT_AMOUNT, invoice.vatAmount),
                Triple("Tổng tiền thanh toán", TOTAL, invoice.total),
            ).forEach { (label, column, value) ->
                val row = sheet.createRow(rowIndex++)
                row.createCell(DESCRIPTION).setCellValue(label)
                row.number(column, value, money)
            }
            ByteArrayOutputStream().also(workbook::write).toByteArray()
        }

    private fun Row.number(
        column: Int,
        value: Long,
        style: CellStyle?,
    ) {
        createCell(column).apply {
            setCellValue(value.toDouble())
            if (style != null) cellStyle = style
        }
    }

    private companion object {
        const val SHEET = "HDDT"
        const val LINE_NO = 9
        const val DESCRIPTION = 10
        const val UNIT = 11
        const val QUANTITY = 12
        const val UNIT_PRICE = 13
        const val AMOUNT = 14
        const val VAT_PERCENT = 15
        const val VAT_AMOUNT = 16
        const val TOTAL = 17
        const val LEGAL_NAME = 18
        val COLUMNS =
            listOf(
                "Mã nội bộ" to 18,
                "Mẫu số" to 14,
                "Ký hiệu" to 14,
                "Booking" to 16,
                "Người mua" to 28,
                "MST người mua" to 18,
                "Địa chỉ người mua" to 36,
                "Email người mua" to 28,
                "Hình thức thanh toán" to 18,
                "STT" to 8,
                "Tên hàng hóa, dịch vụ" to 36,
                "ĐVT" to 10,
                "Số lượng" to 10,
                "Đơn giá" to 14,
                "Thành tiền" to 14,
                "Thuế suất GTGT" to 14,
                "Tiền thuế GTGT" to 14,
                "Tổng thanh toán" to 16,
                "Tên đơn vị" to 28,
            )
    }
}
