package com.diid.stayflow.chatbot.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.ReadReservationFolioUseCase
import com.diid.stayflow.billing.application.query.FolioQuery
import com.diid.stayflow.billing.application.query.ReservationFolioQuery
import com.diid.stayflow.booking.application.port.inbound.ListBookingsUseCase
import com.diid.stayflow.booking.application.port.inbound.ListManagedReservationsUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadBookingUseCase
import com.diid.stayflow.booking.application.query.BookingQuery
import com.diid.stayflow.booking.application.query.ListBookingsQuery
import com.diid.stayflow.booking.application.query.ManagedReservationsQuery
import com.diid.stayflow.chatbot.adapter.outbound.knowledge.HelpDocsChatTools
import com.diid.stayflow.chatbot.application.port.outbound.ChatAccess
import com.diid.stayflow.chatbot.application.port.outbound.ChatReadTools
import com.diid.stayflow.chatbot.application.result.ChatFailure
import com.diid.stayflow.chatbot.domain.model.ChatAliases
import com.diid.stayflow.chatbot.domain.model.ChatHelpDocs
import com.diid.stayflow.chatbot.domain.model.ChatHotel
import com.diid.stayflow.chatbot.domain.model.ChatReference
import com.diid.stayflow.chatbot.domain.model.ChatScope
import com.diid.stayflow.chatbot.domain.model.PrivateBinding
import com.diid.stayflow.chatbot.domain.model.ToolDefinition
import com.diid.stayflow.chatbot.domain.model.ToolEvidence
import com.diid.stayflow.chatbot.domain.model.ToolInvocation
import com.diid.stayflow.finance.application.port.inbound.ListDebtsUseCase
import com.diid.stayflow.finance.application.port.inbound.SummarizeCashEntriesUseCase
import com.diid.stayflow.finance.application.port.inbound.SummarizeDebtsUseCase
import com.diid.stayflow.finance.application.query.CashSummaryQuery
import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import com.diid.stayflow.finance.application.query.ListDebtsQuery
import com.diid.stayflow.inventory.application.port.inbound.ReadStockFactsUseCase
import com.diid.stayflow.inventory.application.query.InventoryFactsQuery
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationContextUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomAvailabilityFactsUseCase
import com.diid.stayflow.property.application.query.RoomAvailabilityFactsQuery
import com.diid.stayflow.reporting.application.port.inbound.ListReportsUseCase
import com.diid.stayflow.reporting.application.port.inbound.ReadDashboardUseCase
import com.diid.stayflow.reporting.application.port.inbound.RunReportUseCase
import com.diid.stayflow.reporting.application.query.DashboardQuery
import com.diid.stayflow.reporting.application.query.ReportCatalogQuery
import com.diid.stayflow.reporting.application.query.ReportQuery
import com.diid.stayflow.staff.application.port.inbound.ListOnDutyStaffUseCase
import com.diid.stayflow.staff.application.port.inbound.ListStaffUseCase
import com.diid.stayflow.staff.application.query.ListOnDutyStaffQuery
import com.diid.stayflow.staff.application.query.ListStaffQuery
import com.diid.stayflow.task.application.port.inbound.ListTasksUseCase
import com.diid.stayflow.task.application.query.ListTasksQuery
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.UUID

/** Only public read use cases; no arbitrary HTTP, SQL, reflection, or model-supplied accommodation. */
class BusinessChatTools(
    private val access: ChatAccess,
    private val mapper: ObjectMapper,
    private val clock: Clock,
    private val staff: ListStaffUseCase,
    private val onDuty: ListOnDutyStaffUseCase,
    private val rooms: ReadRoomAvailabilityFactsUseCase,
    private val property: ReadAccommodationPmsModeUseCase,
    private val dashboard: ReadDashboardUseCase,
    private val catalog: ListReportsUseCase,
    private val reports: RunReportUseCase,
    private val stock: ReadStockFactsUseCase,
    private val bookings: ListBookingsUseCase,
    private val booking: ReadBookingUseCase,
    private val stays: ListManagedReservationsUseCase,
    private val tasks: ListTasksUseCase,
    private val cash: SummarizeCashEntriesUseCase,
    private val debts: ListDebtsUseCase,
    private val debtSummary: SummarizeDebtsUseCase,
    private val folio: ReadFolioUseCase,
    private val stayFolio: ReadReservationFolioUseCase,
    private val additional: AdditionalChatTools,
    private val help: HelpDocsChatTools,
    private val identity: ReadCurrentIdentityUseCase,
    private val accommodation: ReadAccommodationContextUseCase,
) : ChatReadTools {
    private fun definition(
        name: String,
        description: String,
        permission: String,
        params: List<String> = emptyList(),
    ): ToolDefinition {
        val properties = params.associateWith { mapOf("type" to "string", "maxLength" to 100) }
        return ToolDefinition(
            name,
            description,
            mapper.writeValueAsString(
                mapOf(
                    "type" to "object",
                    "properties" to properties,
                    "additionalProperties" to false,
                ),
            ),
            permission,
        )
    }

    override fun definitions() =
        listOf(
            definition(
                "current_user",
                "Read the signed-in user's own name, account type and roles. Use for who am I, my name or my role; never infer identity from staff/guest lists. No arguments.",
                "chatbot.chat.use",
            ),
            definition(
                "dashboard",
                "The Tổng quan screen for a date (YYYY-MM-DD, default today). day: that date's revenue (room and fees), " +
                    "room revenue and rooms sold. last_7_days: the 7 days ending that date (OCC, ADR, RevPAR, room revenue); " +
                    "null means not enough history, never zero. Also room status counts and items needing attention.",
                "reporting.dashboard.read",
                listOf("date"),
            ),
            definition(
                "run_report",
                "Run a report for from/to YYYY-MM-DD (max 31 days); omit key to list the reports. Keys (contract 08 §2): " +
                    "revenue-daily=Doanh thu theo ngày, revenue-monthly=Doanh thu theo tháng, occupancy=Công suất, " +
                    "by-room-type=Doanh thu theo hạng phòng, by-source=Doanh thu theo nguồn, services=Dịch vụ, " +
                    "inventory=Kho, guests=Khách lưu trú, debts=Công nợ, cash-shifts=Ca thu ngân, vouchers=Voucher đã dùng, " +
                    "tax=Thuế. First 10 rows; totals cover the full period.",
                "reporting.report.read",
                listOf("key", "from", "to"),
            ),
            definition(
                "room_status",
                "Current room status counts and first 10 active rooms. Optional status code: " +
                    ChatStatusLabels.codes(ChatStatusLabels.room) + ". A free/vacant room is READY.",
                "property.room.read",
                listOf("status"),
            ),
            definition(
                "list_bookings",
                "Find bookings by code/name query, or by check-in from/to YYYY-MM-DD (default today when no query). " +
                    "10 per page; page 2, 3... for the next ones when has_next is true. Includes rooms and the staying guest.",
                "booking.booking.read",
                listOf("query", "from", "to", "page"),
            ),
            definition(
                "booking_detail",
                "Read one booking with its rooms, guests and payment totals. booking: the booking code the user gave " +
                    "(e.g. BK26-0015) or its alias from an earlier result, never an invented ID.",
                "booking.booking.read",
                listOf("booking"),
            ),
            definition(
                "list_stays",
                "First 10 stays with room, room type and primary guest. in_house true (default) or false. " +
                    "room: a room number, for who is staying in that room.",
                "reservation.reservation.read",
                listOf("in_house", "room"),
            ),
            definition(
                "list_staff",
                "Active staff, first 10. on_duty true returns current shifts; omit or false lists active staff. query filters names. Off shift never implies scheduled leave.",
                "staff.account.read",
                listOf("on_duty", "query"),
            ),
            definition(
                "list_tasks",
                "First 10 tasks, optional status code (" + ChatStatusLabels.codes(ChatStatusLabels.task) +
                    ") and query. Content is opaque; never infer masked descriptions. Not a count of all open tasks.",
                "task.task.read",
                listOf("status", "query"),
            ),
            definition(
                "cash_summary",
                "Cash in/out/net and groups for from/to YYYY-MM-DD, default today; max 31 days. Not revenue.",
                "finance.cash_entry.read",
                listOf("from", "to"),
            ),
            definition(
                "list_debts",
                "First 10 debts plus full totals by AR/AP. Optional kind AR or AP and status OPEN/PARTIAL/SETTLED/VOID. Totals are across all kinds and statuses.",
                "finance.debt.read",
                listOf("kind", "status"),
            ),
            definition(
                "folio",
                "Read financial account. target must be opaque booking or reservation code alias fetched from list_bookings/list_stays. Monetary totals come from service.",
                "billing.folio.read",
                listOf("target"),
            ),
            definition(
                "stock_status",
                "Inventory quantities, first 10 low-stock items first. Optional from/to YYYY-MM-DD, max 31 days. Includes full low-stock count.",
                "inventory.item.read",
                listOf("from", "to"),
            ),
        ) + additional.definitions() + help.definitions()

    override fun read(
        scope: ChatScope,
        call: ToolInvocation,
        bindings: List<PrivateBinding>,
    ): ToolEvidence {
        if (access.current(scope.accommodationId) != scope) throw ChatFailure("CHAT_FORBIDDEN", 403)
        val definition = definitions().singleOrNull { it.name == call.name } ?: throw ChatFailure("CHAT_TOOL_DENIED", 403)
        if (!access.allowed(scope, definition.permission)) throw ChatFailure("CHAT_TOOL_DENIED", 403)
        val permitted =
            mapper
                .readTree(definition.schema)
                .get("properties")
                .fieldNames()
                .asSequence()
                .toSet()
        if (call.arguments.keys.any { it !in permitted } ||
            call.arguments.values.any { it.length > 100 }
        ) {
            throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
        }
        if (call.name == "current_user") return currentUser(scope, definition.permission)

        fun trustedBinding(
            key: String,
            types: Set<String>,
        ): PrivateBinding {
            val value = call.arguments[key] ?: throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
            return bindings.firstOrNull {
                (it.alias == value || (it.public && it.value == value)) && it.entityType in types && it.entityId != null &&
                    (it.permission == null || access.allowed(scope, it.permission))
            }
                ?: throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
        }

        fun search(): String? =
            call.arguments["query"]?.let { value ->
                if (value.startsWith("{{")) {
                    bindings
                        .firstOrNull {
                            it.alias == value &&
                                (it.permission == null || access.allowed(scope, it.permission))
                        }?.value
                        ?: throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
                } else {
                    value
                }
            }

        fun flag(
            key: String,
            default: Boolean,
        ): Boolean =
            call.arguments[key]?.let {
                when (it) {
                    "true" -> true
                    "false" -> false
                    else -> throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
                }
            } ?: default
        if (additional.definitions().any { it.name == call.name }) return additional.read(scope, call, bindings)
        if (call.name == ChatHelpDocs.TOOL) return help.read(scope, call, bindings)
        val zone = ZoneId.of(property.execute(scope.accommodationId).timeZone)
        val today = LocalDate.now(clock.withZone(zone))

        // Hotel wall-clock time: the model repeats what it reads, so a UTC instant would be shown hours off.
        fun local(value: Instant?) = value?.atZone(zone)?.format(LOCAL_TIME)

        fun date(key: String): LocalDate? =
            call.arguments[key]?.let {
                if (!it.matches(Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}"))) throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
                try {
                    LocalDate.parse(it)
                } catch (_: java.time.format.DateTimeParseException) {
                    throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
                }
            }
        val from = date("from") ?: today
        val to = date("to") ?: from
        if (from > to || ChronoUnit.DAYS.between(from, to) > 30) throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
        val outputBindings = mutableListOf<PrivateBinding>()
        val refs = mutableListOf<ChatReference>()

        fun mask(
            value: String,
            type: String? = null,
            id: String? = null,
            public: Boolean = false,
        ): String {
            val binding = ChatAliases.bind(value, definition.permission, type, id, public, bindings + outputBindings)
            if (binding !in bindings && binding !in outputBindings) outputBindings.add(binding)
            return binding.alias
        }

        /** A room number or record code is not private: shown as itself, still linked to its record. */
        fun label(
            value: String,
            type: String,
            id: String,
        ) = mask(value, type, id, public = true)

        fun cite(
            type: String,
            id: String,
            label: String,
        ): String {
            // Source keys are unique across repeated tool invocations, without exposing business ids.
            val unique =
                "source_" +
                    UUID
                        .randomUUID()
                        .toString()
                        .replace(
                            "-",
                            "",
                        ).map { if (it.isDigit()) ('g'.code + it.digitToInt()).toChar() else it }
                        .joinToString("")
            refs.add(ChatReference(UUID.randomUUID().toString(), unique, label, type, id, definition.permission, clock.instant()))
            return unique
        }
        val data: Any =
            when (call.name) {
                "list_staff" -> {
                    if (flag("on_duty", false)) {
                        val page = onDuty.execute(ListOnDutyStaffQuery(scope.accommodationId, size = 100))
                        val matching = page.items.filter { search()?.let { q -> it.name.contains(q, true) } ?: true }
                        mapOf(
                            "shown_count" to matching.take(10).size,
                            "has_next" to (page.hasNext || matching.size > 10),
                            "meaning" to "active shifts now; not scheduled leave",
                            "staff" to
                                matching.take(10).map {
                                    mapOf(
                                        "name" to mask(it.name, "STAFF", it.id),
                                        "roles" to it.roleCodes,
                                        "source" to cite("STAFF", it.id, it.name),
                                    )
                                },
                        )
                    } else {
                        staff.execute(ListStaffQuery(scope.accommodationId, name = search(), active = true, size = 10)).let { page ->
                            mapOf(
                                "shown_count" to page.items.size,
                                "has_next" to page.hasNext,
                                "staff" to
                                    page.items.map {
                                        mapOf(
                                            "name" to mask(it.name, "STAFF", it.id),
                                            "source" to cite("STAFF", it.id, it.name),
                                        )
                                    },
                            )
                        }
                    }
                }

                "room_status" -> {
                    val status = call.arguments["status"]
                    if (status != null && status !in ChatStatusLabels.room) throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
                    rooms.execute(RoomAvailabilityFactsQuery(scope.accommodationId)).filter { it.isActive }.let { all ->
                        val items = all.filter { status == null || it.statusCode == status }
                        mapOf(
                            "total" to all.size,
                            "by_status" to all.groupingBy { ChatStatusLabels.of(ChatStatusLabels.room, it.statusCode) }.eachCount(),
                            "matched_count" to items.size,
                            "truncated" to (items.size > 10),
                            "rooms" to
                                items.take(10).map {
                                    mapOf(
                                        "room" to label(it.roomCode, "ROOM", it.roomId),
                                        "status" to ChatStatusLabels.of(ChatStatusLabels.room, it.statusCode),
                                        "source" to cite("ROOM", it.roomId, "Phòng ${it.roomCode}"),
                                    )
                                },
                        )
                    }
                }

                "dashboard" -> {
                    dashboard.execute(DashboardQuery(scope.accommodationId, date("date"))).let {
                        val day = it.kpi.days.firstOrNull { d -> d.date == it.date }
                        // The Tổng quan screen: the date's own revenue is the daily chart's point; KPIs span 7 days.
                        mapOf(
                            "date" to it.date.toString(),
                            "day" to
                                mapOf(
                                    "revenue" to it.revenue.firstOrNull { r -> r.date == it.date }?.revenue,
                                    "room_revenue" to day?.let { d -> d.revenue + d.dayUseRevenue },
                                    "rooms_sold" to day?.sold,
                                    "day_use" to day?.dayUse,
                                ),
                            "last_7_days" to
                                mapOf(
                                    "from" to it.kpi.from.toString(),
                                    "to" to it.kpi.to.toString(),
                                    "room_revenue" to it.kpi.revenue + it.kpi.dayUseRevenue,
                                    "room_nights_sold" to it.kpi.sold,
                                    "room_nights_available" to it.kpi.available,
                                    "occupancy_percent" to it.kpi.occupancy,
                                    "adr" to it.kpi.adr,
                                    "revpar" to it.kpi.revpar,
                                ),
                            "rooms" to it.rooms.byStatus.mapKeys { (code, _) -> ChatStatusLabels.of(ChatStatusLabels.room, code) },
                            "attention" to
                                it.exceptions.associate { e -> ChatStatusLabels.of(ChatStatusLabels.attention, e.key) to e.count },
                            "source" to cite("DASHBOARD", scope.accommodationId, "Tổng quan"),
                        )
                    }
                }

                "run_report" -> {
                    val key = call.arguments["key"]
                    if (key ==
                        null
                    ) {
                        catalog.execute(ReportCatalogQuery(scope.accommodationId)).let { all ->
                            mapOf("report_count" to all.size, "reports" to all.map { mapOf("key" to it.key, "title" to it.title) })
                        }
                    } else {
                        if (catalog
                                .execute(
                                    ReportCatalogQuery(scope.accommodationId),
                                ).none { it.key == key }
                        ) {
                            throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
                        }
                        val report = reports.execute(ReportQuery(scope.accommodationId, key, from, to))

                        // Never serialize an entire result object: omit unknown columns and alias every text cell.
                        fun cells(row: Map<String, Any?>) =
                            report.columns.associate { column ->
                                column.key to
                                    when (val value = row[column.key]) {
                                        null -> {
                                            null
                                        }

                                        is Number -> {
                                            value
                                        }

                                        // Dates, room types and items read as on the report screen; people stay private.
                                        else -> {
                                            if (column.key in PRIVATE_REPORT_COLUMNS) mask(value.toString()) else value.toString()
                                        }
                                    }
                            }
                        mapOf(
                            "from" to from.toString(),
                            "to" to to.toString(),
                            "columns" to report.columns.map { mapOf("key" to it.key, "label" to it.label, "kind" to it.kind) },
                            "totals" to cells(report.totals),
                            "rows" to report.rows.take(10).map(::cells),
                            "truncated" to (report.rows.size > 10),
                            "source" to cite("REPORT", key, "Báo cáo"),
                        )
                    }
                }

                "stock_status" -> {
                    stock.execute(InventoryFactsQuery(scope.accommodationId, from, to)).items.filter { it.active }.let { items ->
                        mapOf(
                            "total" to items.size,
                            "low_count" to items.count { it.low },
                            "truncated" to (items.size > 10),
                            "items" to
                                items.sortedByDescending { it.low }.take(10).map {
                                    mapOf(
                                        "name" to label(it.name, "INVENTORY_ITEM", it.itemId),
                                        "stock" to it.stock,
                                        "low" to it.low,
                                        "source" to cite("INVENTORY_ITEM", it.itemId, it.name),
                                    )
                                },
                        )
                    }
                }

                "list_bookings" -> {
                    val query = search()
                    val number =
                        call.arguments["page"]?.toIntOrNull()?.takeIf { it in 1..20 }
                            ?: if (call.arguments["page"] == null) 1 else throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
                    // A code or name search covers every date unless the user named one.
                    val range = if (query != null && call.arguments["from"] == null) null else from to to
                    bookings
                        .execute(
                            ListBookingsQuery(
                                scope.accommodationId,
                                from = range?.first,
                                to = range?.second,
                                q = query,
                                page = number - 1,
                                size = 10,
                            ),
                        ).let { page ->
                            mapOf(
                                "from" to range?.first?.toString(),
                                "to" to range?.second?.toString(),
                                "page" to number,
                                "has_next" to page.hasNext,
                                "shown_count" to page.items.size,
                                "bookings" to
                                    page.items.map {
                                        mapOf(
                                            "code" to label(it.code, "BOOKING", it.id),
                                            "guest" to it.bookerName?.let { name -> mask(name) },
                                            "staying_guest" to
                                                it.stayingGuestName?.takeIf { name -> name != it.bookerName }?.let { name -> mask(name) },
                                            "status" to ChatStatusLabels.of(ChatStatusLabels.booking, it.status),
                                            "room_count" to it.roomCount,
                                            "rooms" to it.roomCodes,
                                            "rooms_total" to it.roomsTotal,
                                            "check_in" to local(it.checkIn),
                                            "check_out" to local(it.checkOut),
                                            "source" to cite("BOOKING", it.id, it.code),
                                        )
                                    },
                            )
                        }
                }

                "booking_detail" -> {
                    val requested = call.arguments["booking"] ?: throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
                    val id =
                        if (requested.startsWith("{{")) {
                            requireNotNull(trustedBinding("booking", setOf("BOOKING")).entityId)
                        } else {
                            // The code the user typed: only an exact match, never the closest search hit.
                            bookings
                                .execute(ListBookingsQuery(scope.accommodationId, q = requested.trim(), size = 10))
                                .items
                                .singleOrNull { it.code.equals(requested.trim(), ignoreCase = true) }
                                ?.id ?: throw ChatFailure("CHAT_NOT_FOUND", 404)
                        }
                    booking.execute(BookingQuery(scope.accommodationId, id)).let {
                        mapOf(
                            "code" to label(it.code, "BOOKING", it.id),
                            "status" to ChatStatusLabels.of(ChatStatusLabels.booking, it.status),
                            "guest" to it.booker.fullName?.let { name -> mask(name) },
                            "staying_guest" to it.stayingGuest?.fullName?.let { name -> mask(name) },
                            "check_in" to local(it.checkIn),
                            "check_out" to local(it.checkOut),
                            "checked_in_at" to local(it.checkedInAt),
                            "checked_out_at" to local(it.checkedOutAt),
                            "rooms_total" to it.roomsTotal,
                            "rooms" to
                                it.rooms.take(10).map { room ->
                                    mapOf(
                                        "room" to
                                            room.roomCode?.let { code ->
                                                room.roomId?.let { roomId -> label(code, "ROOM", roomId) } ?: code
                                            },
                                        "status" to ChatStatusLabels.of(ChatStatusLabels.stay, room.status),
                                        "nights" to room.nights,
                                        "room_total" to room.roomTotal,
                                        "guests" to
                                            room.occupants.take(10).mapNotNull { guest -> guest.fullName?.let { name -> mask(name) } },
                                    )
                                },
                            "payment" to it.folio?.let { f -> mapOf("total" to f.total, "paid" to f.paid, "balance" to f.balance) },
                            "source" to cite("BOOKING", it.id, it.code),
                        )
                    }
                }

                "list_stays" -> {
                    // Rooms are shown as their own handle, so a follow-up may pass "{{101}}" for room 101.
                    val room = call.arguments["room"]?.trim()?.removeSurrounding("{{", "}}")
                    // No room filter in Booking: scan one wide page, every in-house stay of a hotel fits in it.
                    stays
                        .execute(
                            ManagedReservationsQuery(
                                scope.accommodationId,
                                inHouse = flag("in_house", true),
                                limit =
                                    if (room ==
                                        null
                                    ) {
                                        10
                                    } else {
                                        100
                                    },
                            ),
                        ).let { page ->
                            val items = page.items.filter { room == null || it.roomCode.equals(room, true) }.take(10)
                            mapOf(
                                "room" to room,
                                "shown_count" to items.size,
                                "has_next" to page.hasNext,
                                "stays" to
                                    items.map {
                                        mapOf(
                                            "code" to label(it.code, "RESERVATION", it.id),
                                            "room" to label(it.roomCode, "ROOM", it.roomId),
                                            "room_type" to it.roomTypeName,
                                            "guest" to
                                                (it.occupants.firstOrNull { o -> o.isPrimary } ?: it.occupants.firstOrNull())
                                                    ?.fullName
                                                    ?.let { name -> mask(name) },
                                            "guest_count" to it.occupants.size,
                                            "status" to ChatStatusLabels.of(ChatStatusLabels.stay, it.status),
                                            "check_in" to local(it.checkIn),
                                            "check_out" to local(it.checkOut),
                                            "overdue" to it.overdue,
                                            "source" to cite("RESERVATION", it.id, it.code),
                                        )
                                    },
                            )
                        }
                }

                "list_tasks" -> {
                    tasks
                        .execute(
                            ListTasksQuery(scope.accommodationId, size = 10, search = search(), status = call.arguments["status"]),
                        ).let { page ->
                            mapOf(
                                "shown_count" to page.items.size,
                                "has_next" to page.hasNext,
                                "tasks" to
                                    page.items.map {
                                        mapOf(
                                            "task" to mask(it.content, "TASK", it.id),
                                            "category" to it.category,
                                            "status" to ChatStatusLabels.of(ChatStatusLabels.task, it.status),
                                            "created_at" to local(it.createdAt),
                                            "source" to cite("TASK", it.id, it.content.take(80)),
                                        )
                                    },
                            )
                        }
                }

                "cash_summary" -> {
                    cash.execute(CashSummaryQuery(scope.accommodationId, from = from, to = to)).let {
                        mapOf(
                            "from" to from.toString(),
                            "to" to to.toString(),
                            "total_in" to it.totalIn,
                            "total_out" to it.totalOut,
                            "net" to it.net,
                            "by_group" to
                                it.byGroup.map { group ->
                                    mapOf(
                                        "group" to group.group,
                                        "direction" to group.direction,
                                        "amount" to group.amount,
                                    )
                                },
                        )
                    }
                }

                "list_debts" -> {
                    val kind = call.arguments["kind"]
                    val status = call.arguments["status"]
                    if (kind != null && kind !in setOf("AR", "AP")) throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
                    val page = debts.execute(ListDebtsQuery(scope.accommodationId, kind = kind, status = status, size = 10))
                    val totals = debtSummary.execute(FinanceScopeQuery(scope.accommodationId))
                    mapOf(
                        "as_of" to totals.asOf.toString(),
                        "totals_all" to totals.items.map { mapOf("kind" to it.kind, "remaining" to it.totalRemaining) },
                        "has_next" to page.hasNext,
                        "shown_count" to page.items.size,
                        "debts" to
                            page.items.map {
                                mapOf(
                                    "code" to label(it.code, "DEBT", it.id),
                                    "party" to mask(it.partyName),
                                    "kind" to it.kind,
                                    "remaining" to it.remaining,
                                    "due_date" to it.dueDate?.toString(),
                                    "status" to ChatStatusLabels.of(ChatStatusLabels.debt, it.status),
                                    "source" to cite("DEBT", it.id, it.code),
                                )
                            },
                    )
                }

                "folio" -> {
                    val target = trustedBinding("target", setOf("BOOKING", "RESERVATION"))
                    val targetId = requireNotNull(target.entityId)
                    // A room of a "Trả chung - lưu trú" group sits on two folios; a booking answers its whole group as one.
                    val values =
                        if (target.entityType ==
                            "BOOKING"
                        ) {
                            listOf(folio.execute(FolioQuery(scope.accommodationId, targetId)))
                        } else {
                            stayFolio.execute(ReservationFolioQuery(scope.accommodationId, targetId)).folios.map { it.folio }
                        }
                    mapOf(
                        "account" to
                            mask(
                                target.value,
                                if (target.entityType ==
                                    "BOOKING"
                                ) {
                                    "BOOKING"
                                } else {
                                    "RESERVATION"
                                },
                                targetId,
                            ),
                        "folios" to
                            values.map { value ->
                                mapOf(
                                    "status" to value.status,
                                    "subtotal" to value.subtotal,
                                    "vat" to value.vat,
                                    "total" to value.total,
                                    "paid" to value.paid,
                                    "balance" to value.balance,
                                )
                            },
                        "source" to
                            cite(
                                if (target.entityType ==
                                    "BOOKING"
                                ) {
                                    "BOOKING_FOLIO"
                                } else {
                                    "RESERVATION_FOLIO"
                                },
                                targetId,
                                "Tài khoản ${target.value}",
                            ),
                    )
                }

                else -> {
                    throw ChatFailure("CHAT_TOOL_DENIED", 403)
                }
            }
        // Even an empty result has verifiable provenance.
        val sourceLabel =
            when (call.name) {
                "list_staff" -> "Danh sách nhân viên"
                "room_status" -> "Tình trạng phòng"
                "stock_status" -> "Hàng hóa trong kho"
                "list_bookings", "booking_detail" -> "Đặt phòng"
                "list_stays" -> "Lưu trú"
                "list_tasks" -> "Công việc"
                "cash_summary" -> "Thu chi"
                "list_debts" -> "Công nợ"
                "folio" -> "Tài khoản thanh toán"
                "dashboard" -> "Tổng quan khách sạn"
                "run_report" -> "Báo cáo"
                else -> "Nguồn tra cứu"
            }
        val rootSource = cite("TOOL_RESULT", call.name, sourceLabel)
        return ToolEvidence(
            mapper.writeValueAsString(
                mapOf(
                    "as_of" to clock.instant().truncatedTo(ChronoUnit.SECONDS).toString(),
                    "hotel_date" to today.toString(),
                    "data" to data,
                    "source" to rootSource,
                ),
            ),
            refs,
            outputBindings,
            definition.permission,
        )
    }

    private fun currentUser(
        scope: ChatScope,
        permission: String,
    ): ToolEvidence {
        val actor = identity.execute() ?: throw ChatFailure("CHAT_UNAUTHENTICATED", 401)
        if (actor.id != scope.actorId || actor.type != scope.actorType ||
            (actor.type == "STAFF" && actor.accommodationId != scope.accommodationId)
        ) {
            throw ChatFailure("CHAT_FORBIDDEN", 403)
        }
        val name =
            actor.name?.takeIf { it.isNotBlank() }?.let {
                ChatAliases.bind(it, permission, null, null, false, emptyList())
            }
        // Only a self-profile projection: credentials, contacts, IDs and full grants stay in Authentication.
        val source = "source_current_user"
        val reference =
            ChatReference(
                UUID.randomUUID().toString(),
                source,
                "Tài khoản của bạn",
                "TOOL_RESULT",
                "current_user",
                permission,
                clock.instant(),
            )
        val data = mapOf("name" to name?.alias, "account_type" to actor.type, "roles" to actor.roleCodes)
        return ToolEvidence(
            mapper.writeValueAsString(mapOf("data" to data, "source" to source)),
            listOf(reference),
            listOfNotNull(name),
            permission,
        )
    }

    override fun hotelDate(scope: ChatScope): LocalDate =
        LocalDate.now(clock.withZone(ZoneId.of(property.execute(scope.accommodationId).timeZone)))

    override fun hotel(scope: ChatScope): ChatHotel? =
        accommodation.execute(scope.accommodationId)?.let { ChatHotel(it.name, it.address, it.hotline) }

    private companion object {
        val LOCAL_TIME: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")

        /** Report text columns that name a person or carry their contact or invoice number. */
        val PRIVATE_REPORT_COLUMNS = setOf("guest", "phone", "party", "openedBy", "buyer", "invoiceNo")
    }
}
