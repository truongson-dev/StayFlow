package com.diid.stayflow.reporting

import com.diid.stayflow.reporting.adapter.outbound.xlsx.PoiReportWorkbook
import com.diid.stayflow.reporting.domain.model.GuestFact
import com.diid.stayflow.reporting.domain.model.Report
import com.diid.stayflow.reporting.domain.model.ReportRange
import com.diid.stayflow.reporting.domain.model.RevenueAccountFact
import com.diid.stayflow.reporting.domain.model.RoomTypeFact
import com.diid.stayflow.reporting.domain.model.RoomTypeNightsFact
import com.diid.stayflow.reporting.domain.model.StayRevenueFact
import com.diid.stayflow.reporting.domain.service.ReportBuilders
import com.diid.stayflow.reporting.domain.service.RevenueRecognition
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.time.LocalDate

class ReportingExportLabelsTest {
    private val day = LocalDate.parse("2026-10-22")
    private val range = ReportRange(day, day.plusDays(1))

    @Test fun `exports label native and grouped booking origins without changing distinct period counts`() {
        val accounts =
            listOf(
                RevenueAccountFact("booking-group", "CHECKED_IN", "DIRECT", "guest", 2),
                RevenueAccountFact("native", "IN_HOUSE", "DIRECT", "guest", 2, bookingId = null, reservationId = "native"),
            ).associateBy { it.id }
        // Four room charges still belong to one Booking; direct stays have their own Reservation origin.
        val stays =
            range.dates.flatMap { date ->
                List(4) { StayRevenueFact("booking-group", "deluxe", date, 100) } +
                    StayRevenueFact("native", "deluxe", date, 100)
            }
        val days = RevenueRecognition.days(range, stays, emptyList(), emptyList(), accounts)
        val daily = ReportBuilders.revenueDaily(range, days)
        assertEquals(listOf(2L, 2L), daily.rows.map { it["bookings"] })
        assertEquals(2L, daily.totals["bookings"])
        assertEquals(1_000L, daily.totals["revenue"])
        workbook(daily) { sheet ->
            assertEquals("Số đặt phòng / lưu trú", sheet.getRow(3).getCell(1).stringCellValue)
            assertEquals(2.0, sheet.getRow(6).getCell(1).numericCellValue)
        }

        val origins = RevenueRecognition.bookings(range, stays, emptyList(), emptyList(), accounts)
        val source = ReportBuilders.bySource(range, origins)
        assertEquals(2L, source.totals["bookings"])
        workbook(source) { sheet ->
            assertEquals("Doanh thu theo nguồn", sheet.getRow(0).getCell(0).stringCellValue)
            assertEquals("Số đặt phòng / lưu trú", sheet.getRow(3).getCell(1).stringCellValue)
            assertEquals(2.0, sheet.getRow(4).getCell(1).numericCellValue)
            assertEquals(1_000.0, sheet.getRow(4).getCell(2).numericCellValue)
        }

        val guests = ReportBuilders.guests(range, origins, listOf(GuestFact("guest", "Khách đoàn", null)))
        assertEquals(2L, guests.totals["stays"])
        assertEquals(4L, guests.totals["nights"])
        workbook(guests) { sheet ->
            assertEquals("Lượt lưu trú ghi nhận", sheet.getRow(3).getCell(2).stringCellValue)
            assertEquals("Đêm theo hồ sơ", sheet.getRow(3).getCell(3).stringCellValue)
            assertEquals(4.0, sheet.getRow(4).getCell(3).numericCellValue)
        }
    }

    @Test fun `room type exports distinguish physical room nights from guest account nights`() {
        val report =
            ReportBuilders.byRoomType(
                range,
                listOf(RoomTypeNightsFact("deluxe", 10, 1_000)),
                mapOf("deluxe" to 1_000L),
                listOf(RoomTypeFact("deluxe", "Deluxe")),
            )
        assertEquals(10L, report.totals["nights"])
        workbook(report) { sheet ->
            assertEquals("Phòng-đêm", sheet.getRow(3).getCell(1).stringCellValue)
            assertEquals(10.0, sheet.getRow(4).getCell(1).numericCellValue)
            assertEquals(1_000.0, sheet.getRow(4).getCell(2).numericCellValue)
        }
    }

    private fun workbook(
        report: Report,
        assertSheet: (org.apache.poi.ss.usermodel.Sheet) -> Unit,
    ) {
        XSSFWorkbook(PoiReportWorkbook().render(report).inputStream()).use { assertSheet(it.getSheetAt(0)) }
    }
}
