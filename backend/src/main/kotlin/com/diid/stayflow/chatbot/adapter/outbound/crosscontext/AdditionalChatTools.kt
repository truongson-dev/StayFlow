package com.diid.stayflow.chatbot.adapter.outbound.crosscontext

import com.diid.stayflow.analytic.application.port.inbound.ListProcessMapsUseCase
import com.diid.stayflow.analytic.application.query.ListProcessMapsQuery
import com.diid.stayflow.audit.application.port.inbound.ReadAuditUseCase
import com.diid.stayflow.audit.application.query.AuditListQuery
import com.diid.stayflow.booking.application.port.inbound.ReadAvailabilityUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadManagedReservationUseCase
import com.diid.stayflow.booking.application.query.AvailabilityQuery
import com.diid.stayflow.booking.application.query.ManagedReservationQuery
import com.diid.stayflow.chatbot.application.port.outbound.ChatAccess
import com.diid.stayflow.chatbot.application.port.outbound.ChatReadTools
import com.diid.stayflow.chatbot.application.result.ChatFailure
import com.diid.stayflow.chatbot.domain.model.ChatAliases
import com.diid.stayflow.chatbot.domain.model.ChatReference
import com.diid.stayflow.chatbot.domain.model.ChatScope
import com.diid.stayflow.chatbot.domain.model.PrivateBinding
import com.diid.stayflow.chatbot.domain.model.ToolDefinition
import com.diid.stayflow.chatbot.domain.model.ToolEvidence
import com.diid.stayflow.chatbot.domain.model.ToolInvocation
import com.diid.stayflow.einvoice.application.port.inbound.ListEinvoicesUseCase
import com.diid.stayflow.einvoice.application.query.ListEinvoicesQuery
import com.diid.stayflow.finance.application.port.inbound.ListCashEntriesUseCase
import com.diid.stayflow.finance.application.port.inbound.SummarizeDebtsUseCase
import com.diid.stayflow.finance.application.query.FinanceScopeQuery
import com.diid.stayflow.finance.application.query.ListCashEntriesQuery
import com.diid.stayflow.guest.application.port.inbound.ListGuestsUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestUseCase
import com.diid.stayflow.guest.application.query.GuestQuery
import com.diid.stayflow.guest.application.query.ListGuestsQuery
import com.diid.stayflow.inventory.application.port.inbound.ListDocumentsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListServiceOrdersUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadDocumentUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadServiceOrderUseCase
import com.diid.stayflow.inventory.application.query.InventoryRecordQuery
import com.diid.stayflow.inventory.application.query.ListDocumentsQuery
import com.diid.stayflow.inventory.application.query.ListServiceOrdersQuery
import com.diid.stayflow.pricing.application.command.PricingActor
import com.diid.stayflow.pricing.application.port.inbound.ListRoomTypeRatesUseCase
import com.diid.stayflow.pricing.application.port.inbound.ListSeasonsUseCase
import com.diid.stayflow.pricing.application.port.inbound.ListVouchersUseCase
import com.diid.stayflow.pricing.application.query.ListRoomTypeRatesQuery
import com.diid.stayflow.pricing.application.query.ListSeasonsQuery
import com.diid.stayflow.pricing.application.query.ListVouchersQuery
import com.diid.stayflow.pricing.application.query.PricingPageQuery
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomAvailabilityFactsUseCase
import com.diid.stayflow.property.application.query.RoomAvailabilityFactsQuery
import com.diid.stayflow.staff.application.port.inbound.ListStaffActivitiesUseCase
import com.diid.stayflow.staff.application.port.inbound.ListStaffUseCase
import com.diid.stayflow.staff.application.query.ListStaffActivitiesQuery
import com.diid.stayflow.staff.application.query.ListStaffQuery
import com.diid.stayflow.task.application.port.inbound.ReadTaskUseCase
import com.diid.stayflow.task.application.query.TaskQuery
import com.fasterxml.jackson.databind.ObjectMapper
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.UUID

/** Remaining V1 reads. Only explicit projections cross the model boundary. */
class AdditionalChatTools(
    private val access: ChatAccess,
    private val mapper: ObjectMapper,
    private val clock: Clock,
    private val property: ReadAccommodationPmsModeUseCase,
    private val rooms: ReadRoomAvailabilityFactsUseCase,
    private val availability: ReadAvailabilityUseCase,
    private val stay: ReadManagedReservationUseCase,
    private val activities: ListStaffActivitiesUseCase,
    private val staff: ListStaffUseCase,
    private val task: ReadTaskUseCase,
    private val cash: ListCashEntriesUseCase,
    private val debts: SummarizeDebtsUseCase,
    private val documents: ListDocumentsUseCase,
    private val document: ReadDocumentUseCase,
    private val orders: ListServiceOrdersUseCase,
    private val order: ReadServiceOrderUseCase,
    private val guests: ListGuestsUseCase,
    private val guest: ReadGuestUseCase,
    private val rates: ListRoomTypeRatesUseCase,
    private val seasons: ListSeasonsUseCase,
    private val vouchers: ListVouchersUseCase,
    private val processes: ListProcessMapsUseCase,
    private val audit: ReadAuditUseCase,
    private val invoices: ListEinvoicesUseCase,
) : ChatReadTools {
    private fun definition(
        name: String,
        description: String,
        permission: String,
        vararg params: String,
    ) = ToolDefinition(
        name,
        description,
        mapper.writeValueAsString(
            mapOf(
                "type" to "object",
                "properties" to params.associateWith { mapOf("type" to "string", "maxLength" to 100) },
                "additionalProperties" to false,
            ),
        ),
        permission,
    )

    override fun definitions() =
        listOf(
            definition("list_rooms", "First 10 active rooms with their status.", "property.room.read"),
            definition(
                "room_detail",
                "One room. target: the room number the user gave (e.g. 101) or its alias from an earlier result.",
                "property.room.read",
                "target",
            ),
            definition(
                "room_availability",
                "Availability for check_in/check_out ISO instants with offset, max 31 days. First 10 available rooms plus full count.",
                "booking.booking.read",
                "check_in",
                "check_out",
            ),
            definition(
                "stay_detail",
                "One stay with room, guests and times; target is its code or alias from list_stays.",
                "reservation.reservation.read",
                "target",
            ),
            definition(
                "staff_activity",
                "Recent staff activity, first 10. Optional target STAFF alias and from/to dates (max 31 days).",
                "staff.activity.read",
                "target",
                "from",
                "to",
            ),
            definition("task_detail", "One task, target must be opaque TASK alias.", "task.task.read", "target"),
            definition(
                "cash_entries",
                "First 10 cash entries in from/to dates, optional direction IN/OUT. Not a full-period total.",
                "finance.cash_entry.read",
                "from",
                "to",
                "direction",
            ),
            definition("debt_summary", "Current total receivables/payables with age buckets, all debts.", "finance.debt.read"),
            definition(
                "inventory_documents",
                "First 10 inventory documents, optional type IN/OUT/ADJUST and status.",
                "inventory.document.read",
                "type",
                "status",
            ),
            definition(
                "inventory_document",
                "One inventory document; target is INVENTORY_DOCUMENT alias. First 10 lines.",
                "inventory.document.read",
                "target",
            ),
            definition(
                "service_orders",
                "First 10 placed service orders; optional status. This is order history, NOT the hotel service catalog.",
                "inventory.service_order.read",
                "status",
            ),
            definition(
                "service_order",
                "One service order; target is SERVICE_ORDER alias. First 10 lines.",
                "inventory.service_order.read",
                "target",
            ),
            definition(
                "list_guests",
                "Find guest profiles, first 10; optional query (use input alias for private search). No identity documents are returned.",
                "guest.guest.read",
                "query",
            ),
            definition(
                "guest_detail",
                "One guest profile; target is GUEST alias. No identity documents or contact values sent to model.",
                "guest.guest.read",
                "target",
            ),
            definition(
                "room_rates",
                "First 10 room-type accommodation rates; NOT service catalog or service prices. Null rate means unavailable, not zero.",
                "pricing.rate.read",
            ),
            definition("seasons", "First 10 active seasonal prices, dates and percentage adjustments.", "pricing.season.read"),
            definition(
                "vouchers",
                "First 10 active vouchers; optional query. Values retain their declared type.",
                "pricing.voucher.read",
                "query",
            ),
            definition(
                "process_summary",
                "Monitored processes with their status, attention and active case counts. process_count is the full count; " +
                    "null status or counts mean no analysis yet, never zero.",
                "analytic.process.monitor",
            ),
            definition(
                "audit_events",
                "First 10 audit events for from/to dates. Private change payloads are omitted.",
                "audit.event.read",
                "from",
                "to",
            ),
            definition(
                "invoices",
                "First 10 e-invoices, optional status code: " + ChatStatusLabels.codes(ChatStatusLabels.einvoice) +
                    ". Buyers are masked; no tax numbers or external links.",
                "einvoice.invoice.read",
                "status",
            ),
        )

    override fun read(
        scope: ChatScope,
        call: ToolInvocation,
        bindings: List<PrivateBinding>,
    ): ToolEvidence {
        if (access.current(scope.accommodationId) != scope) throw ChatFailure("CHAT_FORBIDDEN", 403)
        val def = definitions().singleOrNull { it.name == call.name } ?: throw ChatFailure("CHAT_TOOL_DENIED", 403)
        if (!access.allowed(scope, def.permission)) throw ChatFailure("CHAT_TOOL_DENIED", 403)
        val keys =
            mapper
                .readTree(def.schema)["properties"]
                .fieldNames()
                .asSequence()
                .toSet()
        if (call.arguments.keys.any { it !in keys } ||
            call.arguments.values.any { it.length > 100 }
        ) {
            throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
        }
        val hotel = scope.accommodationId
        val zone = ZoneId.of(property.execute(hotel).timeZone)
        val today = LocalDate.now(clock.withZone(zone))

        // Hotel wall-clock time: the model repeats what it reads, so a UTC instant would be shown hours off.
        fun local(value: Instant?) = value?.atZone(zone)?.format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"))

        fun date(key: String) =
            call.arguments[key]?.let {
                try {
                    LocalDate.parse(it)
                } catch (_: Exception) {
                    throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
                }
            }
        val from = date("from") ?: today
        val to = date("to") ?: from
        if (from > to || ChronoUnit.DAYS.between(from, to) > 30) throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)

        fun target(type: String): String =
            bindings
                .firstOrNull {
                    // A public label may come back without its braces: it names the same record.
                    (it.alias == call.arguments["target"] || (it.public && it.value == call.arguments["target"])) &&
                        it.entityType == type && it.entityId != null &&
                        (it.permission == null || access.allowed(scope, it.permission))
                }?.entityId ?: throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)

        fun search(): String? =
            call.arguments["query"]?.let { q ->
                if (q.startsWith("{{")) {
                    bindings
                        .firstOrNull {
                            it.alias == q &&
                                (it.permission == null || access.allowed(scope, it.permission))
                        }?.value
                        ?: throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
                } else {
                    q
                }
            }
        val out = mutableListOf<PrivateBinding>()
        val refs = mutableListOf<ChatReference>()

        fun mask(
            value: String,
            type: String? = null,
            id: String? = null,
            public: Boolean = false,
        ): String {
            val binding = ChatAliases.bind(value, def.permission, type, id, public, bindings + out)
            if (binding !in bindings && binding !in out) out.add(binding)
            return binding.alias
        }

        fun cite(
            type: String,
            id: String,
            label: String,
        ): String {
            val key =
                "source_" +
                    UUID
                        .randomUUID()
                        .toString()
                        .replace(
                            "-",
                            "",
                        ).map { if (it.isDigit()) ('g'.code + it.digitToInt()).toChar() else it }
                        .joinToString("")
            refs.add(ChatReference(UUID.randomUUID().toString(), key, label, type, id, def.permission, clock.instant()))
            return key
        }

        fun record(
            type: String,
            id: String,
            label: String,
        ) = mapOf("name" to mask(label, type, id, public = type !in PERSONAL), "source" to cite(type, id, label))

        fun page(
            items: List<Any>,
            more: Boolean,
        ) = mapOf("items" to items, "shown_count" to items.size, "has_next" to more)
        val pricingActor = PricingActor(scope.actorType, scope.actorId, if (scope.actorType == "STAFF") hotel else null)
        val data: Any =
            when (call.name) {
                "list_rooms" -> {
                    rooms.execute(RoomAvailabilityFactsQuery(hotel)).filter { it.isActive }.let { all ->
                        page(
                            all.take(10).map {
                                record("ROOM", it.roomId, it.roomCode) +
                                    mapOf("active" to it.isActive, "status" to ChatStatusLabels.of(ChatStatusLabels.room, it.statusCode))
                            },
                            all.size > 10,
                        )
                    }
                }

                "room_detail" -> {
                    val requested = call.arguments["target"] ?: throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
                    val selected =
                        if (requested.startsWith("{{")) {
                            rooms.execute(RoomAvailabilityFactsQuery(hotel, setOf(target("ROOM")))).singleOrNull()
                        } else {
                            rooms.execute(RoomAvailabilityFactsQuery(hotel)).singleOrNull { it.roomCode.equals(requested.trim(), true) }
                        } ?: throw ChatFailure("CHAT_NOT_FOUND", 404)
                    record("ROOM", selected.roomId, selected.roomCode) +
                        mapOf(
                            "active" to selected.isActive,
                            "status" to ChatStatusLabels.of(ChatStatusLabels.room, selected.statusCode),
                        )
                }

                "room_availability" -> {
                    fun instant(key: String) =
                        try {
                            Instant.parse(call.arguments[key] ?: "")
                        } catch (_: Exception) {
                            throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
                        }
                    val start = instant("check_in")
                    val end = instant("check_out")
                    if (start >= end || Duration.between(start, end) > Duration.ofDays(31)) throw ChatFailure("CHAT_TOOL_ARGUMENTS", 422)
                    val all = availability.execute(AvailabilityQuery(hotel, start, end)).filter { it.available }
                    mapOf(
                        "available_count" to all.size,
                        "truncated" to (all.size > 10),
                        "rooms" to
                            all.take(10).map {
                                record("ROOM", it.roomId, it.roomCode) +
                                    mapOf("status" to ChatStatusLabels.of(ChatStatusLabels.room, it.statusCode))
                            },
                    )
                }

                "stay_detail" -> {
                    stay.execute(ManagedReservationQuery(hotel, target("RESERVATION"))).let {
                        record("RESERVATION", it.id, it.code) +
                            mapOf(
                                "room" to mask(it.roomCode, "ROOM", it.roomId, public = true),
                                "room_type" to it.roomTypeName,
                                "status" to ChatStatusLabels.of(ChatStatusLabels.stay, it.status),
                                "check_in" to local(it.checkIn),
                                "check_out" to local(it.checkOut),
                                "checked_out_at" to local(it.checkedOutAt),
                                "overdue" to it.overdue,
                                "occupants" to it.occupants.take(10).mapNotNull { p -> p.fullName?.let { name -> mask(name) } },
                                "room_total" to it.price?.roomTotal,
                            )
                    }
                }

                "staff_activity" -> {
                    activities
                        .execute(
                            ListStaffActivitiesQuery(
                                hotel,
                                staffId =
                                    call.arguments["target"]?.let {
                                        target("STAFF")
                                    },
                                from = from.atStartOfDay(zone).toInstant(),
                                until = to.plusDays(1).atStartOfDay(zone).toInstant(),
                                size = 10,
                            ),
                        ).let { p ->
                            // Names, like the activity screen, only for a reader who may see the staff list.
                            val names =
                                if (access.allowed(scope, "staff.account.read")) {
                                    staff.execute(ListStaffQuery(hotel, size = 100)).items.associate { it.id to it.name }
                                } else {
                                    emptyMap()
                                }
                            page(
                                p.items.map {
                                    mapOf(
                                        "staff" to names[it.staffId]?.let { name -> mask(name, "STAFF", it.staffId) },
                                        "action" to it.action,
                                        "at" to local(it.occurredAt),
                                    )
                                },
                                p.nextCursor != null,
                            )
                        }
                }

                "task_detail" -> {
                    task.execute(TaskQuery(hotel, target("TASK"))).let {
                        record("TASK", it.id, it.content) +
                            mapOf(
                                "category" to it.category,
                                "status" to ChatStatusLabels.of(ChatStatusLabels.task, it.status),
                                "created_at" to local(it.createdAt),
                            )
                    }
                }

                "cash_entries" -> {
                    cash
                        .execute(
                            ListCashEntriesQuery(hotel, direction = call.arguments["direction"], from = from, to = to, size = 10),
                        ).let { p ->
                            page(
                                p.items.map {
                                    mapOf(
                                        "date" to it.businessDate.toString(),
                                        "direction" to it.direction,
                                        "group" to it.group,
                                        "method" to it.method,
                                        "amount" to it.amount,
                                        "status" to it.status,
                                    )
                                },
                                p.hasNext,
                            )
                        }
                }

                "debt_summary" -> {
                    debts.execute(FinanceScopeQuery(hotel)).let {
                        mapOf(
                            "as_of" to it.asOf.toString(),
                            "totals" to
                                it.items.map { d -> mapOf("kind" to d.kind, "remaining" to d.totalRemaining, "age_buckets" to d.buckets) },
                        )
                    }
                }

                "inventory_documents" -> {
                    documents.execute(ListDocumentsQuery(hotel, call.arguments["type"], null, call.arguments["status"], 0, 10)).let { p ->
                        page(
                            p.items.map {
                                record("INVENTORY_DOCUMENT", it.id, it.code) +
                                    mapOf(
                                        "type" to it.type,
                                        "status" to it.status,
                                        "date" to it.documentDate.toString(),
                                        "total" to it.total,
                                    )
                            },
                            p.hasNext,
                        )
                    }
                }

                "inventory_document" -> {
                    document.execute(InventoryRecordQuery(hotel, target("INVENTORY_DOCUMENT"))).let {
                        record("INVENTORY_DOCUMENT", it.id, it.code) +
                            mapOf(
                                "type" to it.type,
                                "status" to it.status,
                                "total" to it.total,
                                "line_count" to it.lines.size,
                                "lines" to
                                    it.lines.take(10).map { l -> mapOf("qty" to l.qty, "unit_cost" to l.unitCost, "total" to l.lineTotal) },
                            )
                    }
                }

                "service_orders" -> {
                    orders.execute(ListServiceOrdersQuery(hotel, call.arguments["status"], null, 0, 10)).let { p ->
                        page(
                            p.items.map {
                                record("SERVICE_ORDER", it.id, it.code) +
                                    mapOf("status" to it.status, "total" to it.total)
                            },
                            p.hasNext,
                        )
                    }
                }

                "service_order" -> {
                    order.execute(InventoryRecordQuery(hotel, target("SERVICE_ORDER"))).let {
                        record("SERVICE_ORDER", it.id, it.code) +
                            mapOf(
                                "status" to it.status,
                                "total" to it.total,
                                "line_count" to it.items.size,
                                "lines" to
                                    it.items.take(10).map { l ->
                                        mapOf("item" to l.itemName, "qty" to l.qty, "total" to l.lineTotal)
                                    },
                            )
                    }
                }

                "list_guests" -> {
                    guests.execute(ListGuestsQuery(hotel, q = search(), size = 10)).let { p ->
                        page(
                            p.items.map {
                                record("GUEST", it.id, it.fullName) +
                                    mapOf("active" to it.isActive)
                            },
                            p.hasNext,
                        )
                    }
                }

                "guest_detail" -> {
                    guest.execute(GuestQuery(hotel, target("GUEST"))).let {
                        record("GUEST", it.id, it.fullName) +
                            mapOf("code" to mask(it.code), "active" to it.isActive, "nationality" to it.nationality?.let(::mask))
                    }
                }

                "room_rates" -> {
                    rates.execute(ListRoomTypeRatesQuery(pricingActor, hotel)).let { all ->
                        page(
                            all.take(10).map {
                                mapOf(
                                    "room_type" to it.roomTypeName,
                                    "active" to it.roomTypeActive,
                                    "daily" to it.rate?.priceDay,
                                    "first_hour" to it.rate?.priceFirstHour,
                                    "extra_hour" to it.rate?.priceExtraHour,
                                    "overnight" to it.rate?.priceOvernight,
                                )
                            },
                            all.size > 10,
                        )
                    }
                }

                "seasons" -> {
                    seasons.execute(ListSeasonsQuery(pricingActor, hotel, active = true, pagination = PricingPageQuery(0, 10))).let { p ->
                        page(
                            p.items.map {
                                mapOf(
                                    "season" to it.name,
                                    "from" to it.fromDate.toString(),
                                    "to" to it.toDate.toString(),
                                    "delta_percent" to it.deltaPct,
                                )
                            },
                            p.hasNext,
                        )
                    }
                }

                "vouchers" -> {
                    vouchers
                        .execute(
                            ListVouchersQuery(pricingActor, hotel, q = search(), active = true, pagination = PricingPageQuery(0, 10)),
                        ).let { p ->
                            page(
                                p.items.map {
                                    mapOf(
                                        "code" to mask(it.code),
                                        "type" to it.type,
                                        "value" to it.value,
                                        "max_discount" to it.maxDiscount,
                                        "min_spend" to it.minSpend,
                                        "quota" to it.quota,
                                        "used" to it.usedCount,
                                    )
                                },
                                p.hasNext,
                            )
                        }
                }

                "process_summary" -> {
                    processes.execute(ListProcessMapsQuery(hotel)).let {
                        mapOf(
                            "analysis_enabled" to it.analysisEnabled,
                            "process_count" to it.items.size,
                            "processes" to
                                it.items.take(10).map { p ->
                                    mapOf(
                                        "name" to p.name,
                                        "status" to p.status,
                                        "attention" to p.attentionCount,
                                        "active" to p.activeCount,
                                    )
                                },
                            "truncated" to (it.items.size > 10),
                        )
                    }
                }

                "audit_events" -> {
                    audit
                        .list(
                            AuditListQuery(
                                hotel,
                                from.atStartOfDay(zone).toInstant(),
                                to.plusDays(1).atStartOfDay(zone).toInstant(),
                                size = 10,
                            ),
                        ).let { p ->
                            page(
                                p.items.map {
                                    record("AUDIT_EVENT", it.id, it.actionCode) +
                                        mapOf(
                                            "actor" to it.actorName?.let(::mask),
                                            "at" to local(it.occurredAt),
                                        )
                                },
                                p.nextBeforeId != null,
                            )
                        }
                }

                "invoices" -> {
                    invoices.execute(ListEinvoicesQuery(hotel, call.arguments["status"], 0, 10)).let { p ->
                        page(
                            p.items.map {
                                record("EINVOICE", it.id, it.code) +
                                    mapOf(
                                        "status" to ChatStatusLabels.of(ChatStatusLabels.einvoice, it.status),
                                        "buyer" to mask(it.buyerName),
                                        "total" to it.total,
                                    )
                            },
                            p.hasNext,
                        )
                    }
                }

                else -> {
                    throw ChatFailure("CHAT_TOOL_DENIED", 403)
                }
            }
        val sourceLabel =
            when (call.name) {
                "list_rooms" -> "Danh sách phòng"
                "room_detail" -> "Thông tin phòng"
                "room_availability" -> "Phòng còn trống"
                "stay_detail" -> "Lưu trú"
                "staff_activity" -> "Hoạt động nhân viên"
                "task_detail" -> "Công việc"
                "cash_entries" -> "Sổ thu chi"
                "debt_summary" -> "Tổng hợp công nợ"
                "inventory_documents" -> "Chứng từ kho"
                "inventory_document" -> "Chi tiết chứng từ kho"
                "service_orders" -> "Đơn dịch vụ"
                "service_order" -> "Chi tiết đơn dịch vụ"
                "list_guests" -> "Hồ sơ khách hàng"
                "guest_detail" -> "Chi tiết khách hàng"
                "room_rates" -> "Bảng giá phòng"
                "seasons" -> "Giá theo mùa"
                "vouchers" -> "Mã ưu đãi"
                "process_summary" -> "Quy trình vận hành"
                "audit_events" -> "Nhật ký hoạt động"
                "invoices" -> "Hóa đơn điện tử"
                else -> throw ChatFailure("CHAT_TOOL_DENIED", 403)
            }
        val root = cite("TOOL_RESULT", call.name, sourceLabel)
        return ToolEvidence(
            mapper.writeValueAsString(
                mapOf(
                    "as_of" to clock.instant().truncatedTo(ChronoUnit.SECONDS).toString(),
                    "hotel_date" to today.toString(),
                    "data" to data,
                    "source" to root,
                ),
            ),
            refs,
            out,
            def.permission,
        )
    }

    private companion object {
        /** Record types whose label is a person or free text: these stay behind a private alias. */
        val PERSONAL = setOf("GUEST", "STAFF", "TASK", "EINVOICE")
    }
}
