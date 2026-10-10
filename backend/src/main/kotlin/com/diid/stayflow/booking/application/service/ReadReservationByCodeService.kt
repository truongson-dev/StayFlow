package com.diid.stayflow.booking.application.service

import com.diid.stayflow.booking.application.port.inbound.ReadReservationByCodeUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationAuthorization
import com.diid.stayflow.booking.application.port.outbound.ReservationCapability
import com.diid.stayflow.booking.application.port.outbound.ReservationUnitOfWork
import com.diid.stayflow.booking.application.query.ReadReservationByCodeQuery
import com.diid.stayflow.booking.application.result.ReservationResult
import com.diid.stayflow.booking.application.service.mapper.toResult
import com.diid.stayflow.booking.domain.port.outbound.ReservationRepository
import com.diid.stayflow.booking.domain.exception.reservationMissing as missing

class ReadReservationByCodeService(
    private val repository: ReservationRepository,
    private val scopes: ReservationScopeReader,
    private val authorization: ReservationAuthorization,
    private val work: ReservationUnitOfWork,
    private val boundary: ReservationBoundary,
) : ReadReservationByCodeUseCase {
    override fun execute(query: ReadReservationByCodeQuery): ReservationResult =
        boundary.execute {
            work.execute {
                authorization.requireCapability(query.actor, query.accommodationId, ReservationCapability.READ)
                val reservation =
                    repository.findByCode(
                        query.accommodationId,
                        com.diid.stayflow.booking.domain.model.ReservationCode.requireValid(
                            query.code.trim().uppercase(java.util.Locale.ROOT),
                        ),
                    )
                        ?: missing()
                scopes.require(query.accommodationId, reservation.roomId, lock = false, available = false)
                reservation.toResult()
            }
        }
}
