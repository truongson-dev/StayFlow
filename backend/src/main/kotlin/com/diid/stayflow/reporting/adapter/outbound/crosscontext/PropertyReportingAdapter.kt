package com.diid.stayflow.reporting.adapter.outbound.crosscontext

import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomAvailabilityFactsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomOutOfOrderFactsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomTypeFactsUseCase
import com.diid.stayflow.property.application.query.RoomAvailabilityFactsQuery
import com.diid.stayflow.property.application.query.RoomOutOfOrderFactsQuery
import com.diid.stayflow.reporting.application.port.outbound.ReportingAccommodations
import com.diid.stayflow.reporting.application.port.outbound.ReportingProperty
import com.diid.stayflow.reporting.domain.model.OutOfOrderFact
import com.diid.stayflow.reporting.domain.model.ReportingAccommodation
import com.diid.stayflow.reporting.domain.model.RoomActiveFact
import com.diid.stayflow.reporting.domain.model.RoomFact
import com.diid.stayflow.reporting.domain.model.RoomTypeFact
import java.time.Instant
import java.time.ZoneId

class PropertyReportingAccommodationsAdapter(
    private val accommodations: ReadAccommodationPmsModeUseCase,
) : ReportingAccommodations {
    override fun read(accommodationId: String): ReportingAccommodation =
        reportingContext {
            val mode = accommodations.execute(accommodationId)
            ReportingAccommodation(mode.accommodationId, ZoneId.of(mode.timeZone), mode.native)
        }
}

class PropertyReportingAdapter(
    private val rooms: ReadRoomAvailabilityFactsUseCase,
    private val roomTypes: ReadRoomTypeFactsUseCase,
    private val outOfOrder: ReadRoomOutOfOrderFactsUseCase,
) : ReportingProperty {
    override fun rooms(accommodationId: String): List<RoomFact> =
        reportingContext {
            rooms.execute(RoomAvailabilityFactsQuery(accommodationId)).map {
                RoomFact(
                    it.roomId,
                    it.roomCode,
                    it.isActive,
                    it.statusCode,
                    it.createdAt,
                    it.capacityKnownFrom,
                    it.activePeriods.map { period -> RoomActiveFact(period.startedAt, period.endedAt) },
                )
            }
        }

    override fun roomTypes(accommodationId: String): List<RoomTypeFact> =
        reportingContext { roomTypes.execute(accommodationId).map { RoomTypeFact(it.id, it.name) } }

    override fun outOfOrder(
        accommodationId: String,
        from: Instant,
        until: Instant,
    ): List<OutOfOrderFact> =
        reportingContext {
            outOfOrder
                .execute(
                    RoomOutOfOrderFactsQuery(accommodationId, from, until),
                ).map { OutOfOrderFact(it.roomId, it.startedAt, it.endedAt) }
        }
}
