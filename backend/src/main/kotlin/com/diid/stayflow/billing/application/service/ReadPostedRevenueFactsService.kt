package com.diid.stayflow.billing.application.service

import com.diid.stayflow.billing.application.port.inbound.ReadPostedRevenueFactsUseCase
import com.diid.stayflow.billing.application.port.outbound.BillingStays
import com.diid.stayflow.billing.application.port.outbound.BillingUnitOfWork
import com.diid.stayflow.billing.application.query.PostedRevenueFactsQuery
import com.diid.stayflow.billing.application.result.PostedChargeFactResult
import com.diid.stayflow.billing.application.result.PostedRevenueFactsResult
import com.diid.stayflow.billing.application.result.RoomChargeFactResult
import com.diid.stayflow.billing.domain.exception.invalidField
import com.diid.stayflow.billing.domain.port.outbound.FolioRepository
import java.time.temporal.ChronoUnit

class ReadPostedRevenueFactsService(
    private val work: BillingUnitOfWork,
    private val access: BillingAccess,
    private val folios: FolioRepository,
    private val stays: BillingStays,
) : ReadPostedRevenueFactsUseCase {
    override fun execute(query: PostedRevenueFactsQuery) =
        billingOperation {
            work.execute {
                if (query.from.isAfter(query.to)) invalidField("from", "from must not be after to")
                if (ChronoUnit.DAYS.between(query.from, query.to) >= MAX_DAYS) invalidField("to", "The range is at most $MAX_DAYS days")
                val scope = access.system(query.accommodationId, write = false)
                val accommodation = scope.accommodation
                val origins = mutableMapOf<String, Pair<String?, String?>>()

                fun origin(
                    bookingId: String?,
                    reservationId: String?,
                ): Pair<String?, String?> {
                    if (reservationId == null) return bookingId to null
                    return origins.getOrPut(reservationId) {
                        val stay =
                            stays.find(scope.id, reservationId)
                                ?: throw IllegalStateException("Revenue reservation origin is missing")
                        stay.bookingId?.let { it to null } ?: (null to reservationId)
                    }
                }
                val lines =
                    folios
                        .postedCharges(
                            scope.id,
                            accommodation.startOf(query.from),
                            accommodation.startOf(query.to.plusDays(1)),
                            accommodation.zone,
                        ).map { line ->
                            val subject = origin(line.bookingId, line.reservationId)
                            PostedChargeFactResult(
                                subject.first,
                                line.postedOn,
                                line.type.name,
                                line.amount,
                                line.vat,
                                line.feeWaiver,
                                subject.second,
                            )
                        }.groupBy { listOf(it.bookingId, it.reservationId, it.postedOn, it.type, it.feeWaiver) }
                        .values
                        .map { parts ->
                            parts.first().copy(
                                amount = parts.fold(0L) { total, part -> Math.addExact(total, part.amount) },
                                vat = parts.fold(0L) { total, part -> Math.addExact(total, part.vat) },
                            )
                        }
                val requested = query.bookingIds.map { it to null } + query.reservationIds.map { null to it }
                val rooms =
                    requested
                        .chunked(ID_PAGE)
                        .flatMap { page ->
                            folios.roomCharges(scope.id, page.mapNotNull { it.first }.toSet(), page.mapNotNull { it.second }.toSet())
                        }.distinct()
                        .map { line ->
                            val subject = origin(line.bookingId, line.reservationId)
                            RoomChargeFactResult(subject.first, line.room, line.roomVat, line.discount, line.discountVat, subject.second)
                        }.groupBy { it.bookingId to it.reservationId }
                        .values
                        .map { parts ->
                            fun sum(value: (RoomChargeFactResult) -> Long) =
                                parts.fold(0L) { total, part -> Math.addExact(total, value(part)) }
                            parts.first().copy(
                                room = sum { it.room },
                                roomVat = sum { it.roomVat },
                                discount = sum { it.discount },
                                discountVat = sum { it.discountVat },
                            )
                        }
                PostedRevenueFactsResult(lines, rooms)
            }
        }

    private companion object {
        const val MAX_DAYS = 366L
        const val ID_PAGE = 500
    }
}
