package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadRoomStaysUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationAuthorization
import com.diid.stayflow.booking.application.port.outbound.ReservationCapability
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.application.query.ReadRoomStaysQuery
import com.diid.stayflow.booking.application.result.ReservationResult
import com.diid.stayflow.booking.application.service.mapper.toResult
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import java.time.Clock
import com.diid.stayflow.booking.domain.exception.reservationInvalid as invalid

class ReadRoomStaysService(
    private val repository: ReservationRepository,
    private val scopes: ReservationScopeReader,
    private val authorization: ReservationAuthorization,
    private val work: ReservationUnitOfWork,
    private val boundary: ReservationBoundary,
    private val clock: Clock,
) : ReadRoomStaysUseCase {
    override fun execute(query: ReadRoomStaysQuery): List<ReservationResult> =
        boundary.execute {
            work.execute {
                authorization.requireCapability(query.actor, query.accommodationId, ReservationCapability.READ)
                if (query.roomIds.isEmpty() || query.roomIds.size > 100 || query.roomIds.any { it.isBlank() }) {
                    invalid("Provide between 1 and 100 room IDs")
                }
                val ids = query.roomIds.distinct()
                ids.forEach { scopes.require(query.accommodationId, it, lock = false, available = false) }
                repository.findLatestForRooms(ids, clock.instant()).map { it.toResult() }
            }
        }
}
