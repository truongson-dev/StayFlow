package com.diid.stayflow.chatbot

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.chatbot.adapter.outbound.crosscontext.AdditionalChatTools
import com.diid.stayflow.chatbot.adapter.outbound.crosscontext.BusinessChatTools
import com.diid.stayflow.chatbot.adapter.outbound.knowledge.HelpDocsChatTools
import com.diid.stayflow.chatbot.application.port.outbound.ChatAccess
import com.diid.stayflow.chatbot.application.result.ChatFailure
import com.diid.stayflow.chatbot.application.service.ChatSafety
import com.diid.stayflow.chatbot.domain.model.ChatReference
import com.diid.stayflow.chatbot.domain.model.ChatScope
import com.diid.stayflow.chatbot.domain.model.PrivateBinding
import com.diid.stayflow.chatbot.domain.model.ToolInvocation
import com.diid.stayflow.finance.application.port.inbound.SummarizeCashEntriesUseCase
import com.diid.stayflow.finance.application.query.CashSummaryQuery
import com.diid.stayflow.finance.application.result.CashSummaryResult
import com.diid.stayflow.guest.application.port.inbound.ReadGuestUseCase
import com.diid.stayflow.guest.application.query.GuestQuery
import com.diid.stayflow.guest.application.result.GuestResult
import com.diid.stayflow.guest.domain.model.Guest
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomAvailabilityFactsUseCase
import com.diid.stayflow.property.application.query.RoomAvailabilityFactsQuery
import com.diid.stayflow.property.application.result.AccommodationPmsModeResult
import com.diid.stayflow.property.application.result.RoomAvailabilityFactResult
import com.fasterxml.jackson.databind.ObjectMapper
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.lang.reflect.Proxy
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

class ChatToolCatalogTest {
    private class Fixture {
        val scope = ChatScope("OWNER", "owner-a", "hotel-a")
        var allowed = true
        var calls = 0
        val handlers = mutableMapOf<Class<*>, (Array<out Any?>) -> Any>()
        val access =
            object : ChatAccess {
                override fun current(accommodationId: String) = scope

                override fun allowed(
                    scope: ChatScope,
                    permission: String,
                ) = allowed
            }
        val mapper = ObjectMapper()
        val clock = Clock.fixed(Instant.parse("2026-10-26T07:00:00Z"), ZoneOffset.UTC)

        init {
            handlers[ReadAccommodationPmsModeUseCase::class.java] = { args ->
                assertEquals("hotel-a", args[0])
                AccommodationPmsModeResult("hotel-a", "owner-a", "ACTIVE", "Asia/Ho_Chi_Minh", "StayFlow", true)
            }
        }

        @Suppress("UNCHECKED_CAST")
        fun <T> construct(
            type: Class<T>,
            extra: Map<Class<*>, Any> = emptyMap(),
        ): T {
            val values =
                mapOf<Class<*>, Any>(
                    ChatAccess::class.java to access,
                    ObjectMapper::class.java to mapper,
                    Clock::class.java to clock,
                ) + extra
            val constructor = type.constructors.single()
            return constructor.newInstance(
                *constructor.parameterTypes
                    .map { dependency ->
                        values[dependency]
                            ?: Proxy.newProxyInstance(dependency.classLoader, arrayOf(dependency)) { _, method, args ->
                                if (method.name == "toString") {
                                    dependency.simpleName
                                } else {
                                    calls++
                                    (
                                        handlers[dependency] ?: error(
                                            "Unexpected business call: ${dependency.simpleName}",
                                        )
                                    )(args ?: emptyArray())
                                }
                            }
                    }.toTypedArray(),
            ) as T
        }

        val additional = construct(AdditionalChatTools::class.java)
        val help = HelpDocsChatTools(access, mapper, clock, mapOf("help.md" to "# Help\n\n## Login\n\nSign in."))
        val tools =
            construct(
                BusinessChatTools::class.java,
                mapOf(AdditionalChatTools::class.java to additional, HelpDocsChatTools::class.java to help),
            )
    }

    @Test fun `catalog includes the self profile and 32 business reads, the help search without duplicate names`() {
        val names = Fixture().tools.definitions().map { it.name }
        assertEquals(
            setOf(
                "current_user",
                "dashboard",
                "run_report",
                "room_status",
                "list_rooms",
                "room_detail",
                "list_bookings",
                "booking_detail",
                "room_availability",
                "list_stays",
                "stay_detail",
                "list_staff",
                "staff_activity",
                "list_tasks",
                "task_detail",
                "cash_summary",
                "cash_entries",
                "debt_summary",
                "list_debts",
                "folio",
                "stock_status",
                "inventory_documents",
                "inventory_document",
                "service_orders",
                "service_order",
                "list_guests",
                "guest_detail",
                "room_rates",
                "seasons",
                "vouchers",
                "process_summary",
                "audit_events",
                "invoices",
                "search_help_docs",
            ),
            names.toSet(),
        )
        assertEquals(34, names.size)
    }

    @Test fun `every tool rejects unauthorized and cross-hotel calls before any business read`() {
        val f = Fixture()
        for (def in f.tools.definitions()) {
            f.allowed = false
            assertThrows(ChatFailure::class.java) { f.tools.read(f.scope, ToolInvocation("call", def.name, emptyMap())) }
            f.allowed = true
            assertThrows(ChatFailure::class.java) {
                f.tools.read(f.scope.copy(accommodationId = "hotel-b"), ToolInvocation("call", def.name, emptyMap()))
            }
        }
        assertEquals(0, f.calls)
    }

    @Test fun `self profile reads only authenticated identity and masks the name`() {
        val f = Fixture()
        f.handlers[com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase::class.java] = {
            com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult(
                "OWNER",
                "owner-a",
                null,
                "private@example.test",
                setOf("owner"),
                setOf("chatbot.chat.use"),
                sessionId = "private-session",
                name = "Nguyễn Văn An",
                phone = "0901234567",
            )
        }
        val result = f.tools.read(f.scope, ToolInvocation("call", "current_user", emptyMap()))
        assertEquals(1, f.calls) // No staff, guest or property query is needed to identify the caller.
        val data = f.mapper.readTree(result.safeText)["data"]
        assertEquals("OWNER", data["account_type"].asText())
        assertEquals(setOf("name", "account_type", "roles"), data.fieldNames().asSequence().toSet())
        assertEquals(result.bindings.single().alias, data["name"].asText())
        listOf("Nguyễn Văn An", "owner-a", "private@example.test", "private-session", "0901234567").forEach {
            assertFalse(result.safeText.contains(it))
        }
        ChatSafety().egress(result.safeText, result.bindings, projectedTool = true)
        assertEquals("Nguyễn Văn An", ChatSafety().hydrate(data["name"].asText(), result.bindings) { true })
        assertEquals("TOOL_RESULT", result.references.single().targetType)
    }

    @Test fun `self profile rejects actor changes and model supplied identity`() {
        val f = Fixture()
        assertThrows(
            ChatFailure::class.java,
        ) { f.tools.read(f.scope, ToolInvocation("call", "current_user", mapOf("userId" to "owner-b"))) }
        assertEquals(0, f.calls)
        for (actor in listOf(
            com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult(
                "OWNER",
                "owner-b",
                null,
                null,
                emptySet(),
                emptySet(),
            ),
            com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult(
                "STAFF",
                "owner-a",
                "hotel-b",
                null,
                emptySet(),
                emptySet(),
            ),
        )) {
            f.handlers[com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase::class.java] = { actor }
            assertThrows(ChatFailure::class.java) { f.tools.read(f.scope, ToolInvocation("call", "current_user", emptyMap())) }
        }
    }

    @Test fun `self profile without a name returns null instead of inventing identity`() {
        val f = Fixture()
        f.handlers[com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase::class.java] = {
            com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult(
                "OWNER",
                "owner-a",
                null,
                null,
                emptySet(),
                emptySet(),
            )
        }
        val result = f.tools.read(f.scope, ToolInvocation("call", "current_user", emptyMap()))
        assertTrue(f.mapper.readTree(result.safeText)["data"]["name"].isNull)
        assertTrue(result.bindings.isEmpty())
    }

    @Test fun `model cannot supply hotel identity or inject unknown parameters to any tool`() {
        val f = Fixture()
        for (def in f.tools.definitions()) {
            assertThrows(
                ChatFailure::class.java,
            ) { f.tools.read(f.scope, ToolInvocation("call", def.name, mapOf("accommodationId" to "hotel-b"))) }
        }
        assertEquals(0, f.calls)
    }

    @Test fun `unknown record aliases never reach the business service`() {
        val f = Fixture()
        for (name in listOf(
            "booking_detail",
            "room_detail",
            "stay_detail",
            "task_detail",
            "guest_detail",
            "inventory_document",
            "service_order",
            "folio",
        )) {
            val key =
                when (name) {
                    "booking_detail" -> "booking"
                    else -> "target"
                }
            assertThrows(ChatFailure::class.java) { f.tools.read(f.scope, ToolInvocation("call", name, mapOf(key to "{{p_forged}}"))) }
        }
    }

    @Test fun `room detail uses public room facts scoped to authenticated hotel and bound room`() {
        val f = Fixture()
        val alias = "{{p_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa}}"
        f.handlers[com.diid.stayflow.property.application.port.inbound.ReadRoomAvailabilityFactsUseCase::class.java] = { args ->
            val q = args[0] as com.diid.stayflow.property.application.query.RoomAvailabilityFactsQuery
            assertEquals("hotel-a", q.accommodationId)
            assertEquals(setOf("room-a"), q.roomIds)
            listOf(
                com.diid.stayflow.property.application.result
                    .RoomAvailabilityFactResult("room-a", "101", "type-a", "floor-a", true, "READY"),
            )
        }
        val result =
            f.tools.read(
                f.scope,
                ToolInvocation("call", "room_detail", mapOf("target" to alias)),
                listOf(PrivateBinding(alias, "101", "property.room.read", "ROOM", "room-a")),
            )
        assertEquals("Sẵn sàng", f.mapper.readTree(result.safeText)["data"]["status"].asText())
        assertFalse(result.safeText.contains("room-a"))
    }

    private fun summary(
        id: String,
        code: String,
    ) = com.diid.stayflow.booking.application.result.BookingSummaryResult(
        id,
        code,
        "CHECKED_IN",
        "WALK_IN",
        "guest-a",
        "Lê Văn An",
        Instant.parse("2026-10-26T07:05:00Z"),
        Instant.parse("2026-10-27T05:00:00Z"),
        null,
        1,
        0,
        625000,
        null,
        0,
        Instant.EPOCH,
        overdue = false,
        roomCodes = listOf("307"),
    )

    @Test fun `booking detail takes the typed code only on an exact match`() {
        val f = Fixture()
        f.handlers[com.diid.stayflow.booking.application.port.inbound.ListBookingsUseCase::class.java] = { args ->
            val q = args[0] as com.diid.stayflow.booking.application.query.ListBookingsQuery
            assertEquals("hotel-a", q.accommodationId)
            com.diid.stayflow.booking.application.result.BookingPageResult(
                listOf(summary("near", "BK26-00150"), summary("exact", "BK26-0015")),
                0,
                10,
                false,
            )
        }
        f.handlers[com.diid.stayflow.booking.application.port.inbound.ReadBookingUseCase::class.java] = { args ->
            val q = args[0] as com.diid.stayflow.booking.application.query.BookingQuery
            error("read ${q.accommodationId}/${q.bookingId}")
        }
        val reached =
            assertThrows(IllegalStateException::class.java) {
                f.tools.read(f.scope, ToolInvocation("call", "booking_detail", mapOf("booking" to "bk26-0015")))
            }
        assertEquals("read hotel-a/exact", reached.message)
        val missing =
            assertThrows(ChatFailure::class.java) {
                f.tools.read(f.scope, ToolInvocation("call", "booking_detail", mapOf("booking" to "BK26-001")))
            }
        assertEquals("CHAT_NOT_FOUND", missing.code)
    }

    @Test fun `booking list shows record codes as themselves, masks names and uses hotel time and labels`() {
        val f = Fixture()
        f.handlers[com.diid.stayflow.booking.application.port.inbound.ListBookingsUseCase::class.java] = { args ->
            val q = args[0] as com.diid.stayflow.booking.application.query.ListBookingsQuery
            assertEquals(1, q.page)
            com.diid.stayflow.booking.application.result
                .BookingPageResult(listOf(summary("b-1", "BK26-0015")), 1, 10, false)
        }
        val result = f.tools.read(f.scope, ToolInvocation("call", "list_bookings", mapOf("page" to "2")))
        val booking = f.mapper.readTree(result.safeText)["data"]["bookings"][0]
        assertEquals("{{BK26-0015}}", booking["code"].asText())
        assertTrue(booking["guest"].asText().matches(Regex("\\{\\{p_[a-z]{6}}}")))
        assertFalse(result.safeText.contains("Lê Văn An"))
        assertEquals("Đang ở", booking["status"].asText())
        assertEquals("2026-10-26 14:05", booking["check_in"].asText())
        assertEquals("307", booking["rooms"][0].asText())
        assertTrue(result.bindings.any { it.alias == "{{BK26-0015}}" && it.entityType == "BOOKING" && it.entityId == "b-1" })
    }

    @Test fun `report shows dates and room types as on screen and keeps guest names private`() {
        val f = Fixture()
        f.handlers[com.diid.stayflow.reporting.application.port.inbound.ListReportsUseCase::class.java] = {
            listOf(
                com.diid.stayflow.reporting.application.result
                    .ReportCatalogEntryResult("guests", "Khách lưu trú", "Khách"),
            )
        }
        f.handlers[com.diid.stayflow.reporting.application.port.inbound.RunReportUseCase::class.java] = {
            com.diid.stayflow.reporting.application.result.ReportResult(
                "guests",
                "Khách lưu trú",
                java.time.LocalDate.parse("2026-10-26"),
                java.time.LocalDate.parse("2026-11-01"),
                listOf(
                    com.diid.stayflow.reporting.application.result
                        .ReportColumnResult("date", "Ngày", "text"),
                    com.diid.stayflow.reporting.application.result
                        .ReportColumnResult("roomType", "Hạng phòng", "text"),
                    com.diid.stayflow.reporting.application.result
                        .ReportColumnResult("guest", "Khách", "text"),
                ),
                listOf(mapOf("date" to "2026-10-26", "roomType" to "Deluxe hướng phố", "guest" to "Lê Văn An")),
                emptyMap(),
            )
        }
        val result =
            f.tools.read(
                f.scope,
                ToolInvocation("call", "run_report", mapOf("key" to "guests", "from" to "2026-10-26", "to" to "2026-11-01")),
            )
        val row = f.mapper.readTree(result.safeText)["data"]["rows"][0]
        assertEquals("2026-10-26", row["date"].asText())
        assertEquals("Deluxe hướng phố", row["roomType"].asText())
        assertTrue(row["guest"].asText().matches(Regex("\\{\\{p_[a-z]{6}}}")))
        assertFalse(result.safeText.contains("Lê Văn An"))
    }

    @Test fun `dashboard separates the date's own revenue from the seven-day figures, as the overview screen does`() {
        val f = Fixture()
        val today = java.time.LocalDate.parse("2026-11-02")
        f.handlers[com.diid.stayflow.reporting.application.port.inbound.ReadDashboardUseCase::class.java] = {
            com.diid.stayflow.reporting.application.result.DashboardResult(
                today,
                com.diid.stayflow.reporting.application.result.KpiResult(
                    today.minusDays(6),
                    today,
                    13,
                    null,
                    12_000_000,
                    null,
                    923_077,
                    null,
                    listOf(
                        com.diid.stayflow.reporting.application.result.KpiDayResult(
                            today,
                            13,
                            null,
                            12_000_000,
                            null,
                            923_077,
                            null,
                            1,
                            100_000,
                        ),
                    ),
                    1,
                    100_000,
                ),
                com.diid.stayflow.reporting.application.result
                    .RoomCountsResult(30, mapOf("READY" to 28L), emptyMap()),
                listOf(
                    com.diid.stayflow.reporting.application.result
                        .DashboardExceptionResult("STOCK_LOW", 10),
                ),
                listOf(
                    com.diid.stayflow.reporting.application.result
                        .DailyRevenueResult(today.minusDays(1), 0),
                    com.diid.stayflow.reporting.application.result
                        .DailyRevenueResult(today, 15_137_500),
                ),
                emptyList(),
            )
        }
        val data = f.mapper.readTree(f.tools.read(f.scope, ToolInvocation("call", "dashboard", emptyMap())).safeText)["data"]
        assertEquals(15_137_500, data["day"]["revenue"].asLong())
        assertEquals(12_100_000, data["day"]["room_revenue"].asLong())
        assertEquals("2026-10-27", data["last_7_days"]["from"].asText())
        assertTrue(data["last_7_days"]["occupancy_percent"].isNull)
        assertEquals(28, data["rooms"]["Sẵn sàng"].asInt())
        assertEquals(10, data["attention"]["Mặt hàng sắp hết"].asInt())
    }

    @Test fun `room status rejects an unknown filter before any business read`() {
        val f = Fixture()
        val failure =
            assertThrows(ChatFailure::class.java) {
                f.tools.read(f.scope, ToolInvocation("call", "room_status", mapOf("status" to "AVAILABLE")))
            }
        assertEquals("CHAT_TOOL_ARGUMENTS", failure.code)
        assertEquals(1, f.calls)
    }

    @Test fun `room detail accepts the room number the user typed`() {
        val f = Fixture()
        f.handlers[com.diid.stayflow.property.application.port.inbound.ReadRoomAvailabilityFactsUseCase::class.java] = {
            listOf(
                RoomAvailabilityFactResult("room-a", "101", "type-a", "floor-a", true, "READY"),
                RoomAvailabilityFactResult("room-b", "307", "type-a", "floor-a", true, "OCCUPIED"),
            )
        }
        val result = f.tools.read(f.scope, ToolInvocation("call", "room_detail", mapOf("target" to "307")))
        val data = f.mapper.readTree(result.safeText)["data"]
        assertEquals("{{307}}", data["name"].asText())
        assertEquals("Đang có khách", data["status"].asText())
    }

    @Test fun `financial result uses existing scoped service values`() {
        val f = Fixture()
        f.handlers[SummarizeCashEntriesUseCase::class.java] = { args ->
            val q = args[0] as com.diid.stayflow.finance.application.query.CashSummaryQuery
            assertEquals("hotel-a", q.accommodationId)
            assertEquals(LocalDate.of(2026, 10, 26), q.from)
            CashSummaryResult(100000, 20000, 80000, emptyList(), emptyList())
        }
        val data = f.tools.read(f.scope, ToolInvocation("call", "cash_summary", emptyMap()))
        assertEquals(80000, f.mapper.readTree(data.safeText)["data"]["net"].asLong())
        ChatSafety().egress(data.safeText, data.bindings, projectedTool = true)
    }

    @Test fun `invalid calendar dates are tool argument errors before financial lookup`() {
        val f = Fixture()
        for (tool in listOf("cash_summary", "cash_entries")) {
            assertEquals(
                "CHAT_TOOL_ARGUMENTS",
                assertThrows(ChatFailure::class.java) {
                    f.tools.read(f.scope, ToolInvocation("call", tool, mapOf("from" to "2026-02-30")))
                }.code,
            )
        }
        assertEquals(2, f.calls) // Only hotel timezone reads; no finance call.
    }

    @Test fun `guest detail resolves trusted alias and omits contact fields before model boundary`() {
        val f = Fixture()
        val alias = "{{p_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa}}"
        f.handlers[ReadGuestUseCase::class.java] = { args ->
            val q = args[0] as GuestQuery
            assertEquals("guest-a", q.guestId)
            assertEquals("hotel-a", q.accommodationId)
            GuestResult(
                "guest-a",
                "G-A",
                "Private Guest",
                "0901234567",
                "private@example.test",
                "VN",
                "DIRECT",
                emptyList(),
                "private note",
                true,
                Instant.EPOCH,
                Instant.EPOCH,
            )
        }
        val result =
            f.tools.read(
                f.scope,
                ToolInvocation("call", "guest_detail", mapOf("target" to alias)),
                listOf(PrivateBinding(alias, "Private Guest", "guest.guest.read", "GUEST", "guest-a")),
            )
        listOf("Private Guest", "0901234567", "private@example.test", "private note", "guest-a").forEach {
            assertFalse(result.safeText.contains(it))
        }
        assertEquals("guest-a", result.references.first().targetId)
        ChatSafety().egress(result.safeText, result.bindings, projectedTool = true)
    }

    @Test fun `citation labels are escaped and only actual bound records get links`() {
        val value =
            PrivateBinding("{{p_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa}}", "Name [x](javascript:bad)", "staff.account.read", "STAFF", "staff-a")
        val ref = ChatReference("action-a", "source-a", value.value, "STAFF", "staff-a", "staff.account.read", Instant.EPOCH)
        val safe = ChatSafety()
        assertTrue(safe.hydrateWithReferences(value.alias, listOf(value), listOf(ref)) { true }.contains("](cite:action-a)"))
        assertFalse(safe.hydrateWithReferences(value.alias, listOf(value), listOf(ref)) { false }.contains("cite:"))
        assertFalse(
            safe.hydrateWithReferences(value.alias, listOf(value), listOf(ref.copy(targetId = "staff-b"))) { true }.contains("cite:"),
        )
        assertThrows(ChatFailure::class.java) { safe.validate("[fake](cite:action-a)", emptyList()) }
    }
}
