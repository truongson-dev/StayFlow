package com.diid.stayflow.einvoice

import com.diid.stayflow.einvoice.EinvoiceTestInvoices.invoice
import com.diid.stayflow.einvoice.adapter.outbound.security.AesGcmEinvoiceSecretSealer
import com.diid.stayflow.einvoice.adapter.outbound.security.EinvoiceSecretKeys
import com.diid.stayflow.einvoice.adapter.outbound.xlsx.PoiEinvoiceWorkbook
import com.diid.stayflow.einvoice.domain.exception.EinvoiceFailure
import com.diid.stayflow.einvoice.domain.model.EinvoiceBuyer
import com.diid.stayflow.einvoice.domain.model.ProviderSecret
import com.diid.stayflow.einvoice.domain.service.DraftLine
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.util.Base64

class EinvoiceAdaptersTest {
    private val key = Base64.getEncoder().encodeToString(ByteArray(32) { it.toByte() })
    private val oldKey = Base64.getEncoder().encodeToString(ByteArray(32) { (it + 7).toByte() })

    @Test fun `export workbook has the DiPMS columns plus the buyer's company, one row per line and three total rows`() {
        val invoice =
            invoice(
                drafts =
                    listOf(
                        DraftLine("Tiền phòng", null, 2, 500_000, "ROOM", "c1"),
                        DraftLine("Giảm giá", "Lần", 1, -100_000, "DISCOUNT", "c2"),
                    ),
                buyer =
                    EinvoiceBuyer(
                        "Nguyen Van A",
                        legalName = "Cong ty TNHH A",
                        taxCode = "0101234567",
                        address = "Ha Noi",
                        email = "a@example.test",
                    ),
            )
        val bytes = PoiEinvoiceWorkbook().render(invoice, "BK-001")
        XSSFWorkbook(bytes.inputStream()).use { workbook ->
            assertEquals(1, workbook.numberOfSheets)
            val sheet = workbook.getSheet("HDDT")
            val header = sheet.getRow(0)
            assertEquals(19, header.lastCellNum.toInt())
            assertEquals(
                listOf(
                    "Mã nội bộ",
                    "Mẫu số",
                    "Ký hiệu",
                    "Booking",
                    "Người mua",
                    "MST người mua",
                    "Địa chỉ người mua",
                    "Email người mua",
                    "Hình thức thanh toán",
                    "STT",
                    "Tên hàng hóa, dịch vụ",
                    "ĐVT",
                    "Số lượng",
                    "Đơn giá",
                    "Thành tiền",
                    "Thuế suất GTGT",
                    "Tiền thuế GTGT",
                    "Tổng thanh toán",
                    "Tên đơn vị",
                ),
                (0 until 19).map { header.getCell(it).stringCellValue },
            )
            assertTrue(workbook.getFontAt(header.getCell(0).cellStyle.fontIndex).bold)

            val first = sheet.getRow(1)
            assertEquals(
                listOf(
                    "EIV26-0001",
                    "1",
                    "1C26TYY",
                    "BK-001",
                    "Nguyen Van A",
                    "0101234567",
                    "Ha Noi",
                    "a@example.test",
                    "TM/CK",
                ),
                (0 until 9).map { first.getCell(it).stringCellValue },
            )
            assertEquals("Cong ty TNHH A", first.getCell(18).stringCellValue)
            assertEquals(
                listOf(1.0, 2.0, 500_000.0, 1_000_000.0, 8.0, 80_000.0, 1_080_000.0),
                listOf(9, 12, 13, 14, 15, 16, 17).map {
                    first.getCell(it).numericCellValue
                },
            )
            assertEquals("Tiền phòng", first.getCell(10).stringCellValue)
            assertEquals("Lần", first.getCell(11).stringCellValue)
            assertEquals("#,##0", first.getCell(14).cellStyle.dataFormatString)
            val discount = sheet.getRow(2)
            assertEquals(-100_000.0, discount.getCell(14).numericCellValue)
            assertEquals(-8_000.0, discount.getCell(16).numericCellValue)

            assertEquals(5, sheet.lastRowNum)
            assertEquals("Cộng tiền hàng hóa, dịch vụ", sheet.getRow(3).getCell(10).stringCellValue)
            assertEquals(900_000.0, sheet.getRow(3).getCell(14).numericCellValue)
            assertEquals("Tiền thuế GTGT", sheet.getRow(4).getCell(10).stringCellValue)
            assertEquals(72_000.0, sheet.getRow(4).getCell(16).numericCellValue)
            assertEquals("Tổng tiền thanh toán", sheet.getRow(5).getCell(10).stringCellValue)
            assertEquals(972_000.0, sheet.getRow(5).getCell(17).numericCellValue)
        }
    }

    @Test fun `sealed MISA credentials open only for their accommodation and survive a key rotation`() {
        val secret = ProviderSecret("client-id", "client-secret", "pa:ss")
        val sealer = AesGcmEinvoiceSecretSealer(EinvoiceSecretKeys.parse("k1", key, ""))
        val sealed = sealer.seal("hotel-a", secret)
        assertTrue(sealed.startsWith("v1:k1:"))
        assertFalse(sealed.contains("client-secret") || sealed.contains("pa:ss"))
        assertNotEquals(sealed, sealer.seal("hotel-a", secret))
        val opened = sealer.open("hotel-a", sealed)
        assertEquals(listOf("client-id", "client-secret", "pa:ss"), listOf(opened.clientId, opened.clientSecret, opened.password))
        assertEquals("ProviderSecret(***)", opened.toString())

        assertEquals("EINVOICE_UNAVAILABLE", assertThrows(EinvoiceFailure::class.java) { sealer.open("hotel-b", sealed) }.code)
        val parts = sealed.split(':')
        val tampered = listOf(parts[0], parts[1], parts[2], Base64.getEncoder().encodeToString(ByteArray(40))).joinToString(":")
        assertEquals("EINVOICE_UNAVAILABLE", assertThrows(EinvoiceFailure::class.java) { sealer.open("hotel-a", tampered) }.code)
        assertEquals("EINVOICE_UNAVAILABLE", assertThrows(EinvoiceFailure::class.java) { sealer.open("hotel-a", "plain") }.code)

        val rotated = AesGcmEinvoiceSecretSealer(EinvoiceSecretKeys.parse("k2", oldKey, "k1=$key"))
        assertEquals("client-secret", rotated.open("hotel-a", sealed).clientSecret)
        assertTrue(rotated.seal("hotel-a", secret).startsWith("v1:k2:"))

        val unset = AesGcmEinvoiceSecretSealer(EinvoiceSecretKeys.parse("", "", ""))
        assertEquals("EINVOICE_UNAVAILABLE", assertThrows(EinvoiceFailure::class.java) { unset.seal("hotel-a", secret) }.code)
        assertEquals("EINVOICE_UNAVAILABLE", assertThrows(EinvoiceFailure::class.java) { unset.open("hotel-a", sealed) }.code)
    }

    @Test fun `malformed key settings fail startup`() {
        assertThrows(IllegalArgumentException::class.java) { EinvoiceSecretKeys.parse("k1", "", "") }
        assertThrows(
            IllegalArgumentException::class.java,
        ) { EinvoiceSecretKeys.parse("k1", Base64.getEncoder().encodeToString(ByteArray(16)), "") }
        assertThrows(IllegalArgumentException::class.java) { EinvoiceSecretKeys.parse("bad id", key, "") }
        assertThrows(IllegalArgumentException::class.java) { EinvoiceSecretKeys.parse("k1", key, "k1=$oldKey") }
        assertThrows(IllegalArgumentException::class.java) { EinvoiceSecretKeys.parse("k1", key, "nokey") }
        assertThrows(IllegalStateException::class.java) { EinvoiceSecretKeys.parse("k1", "%%%", "") }
    }
}
