package com.diid.stayflow.booking.adapter.inbound.web

import com.diid.stayflow.booking.adapter.inbound.web.mapper.ReservationWebMapper
import com.diid.stayflow.booking.adapter.inbound.web.request.RegisterReservationRequest
import com.diid.stayflow.booking.adapter.inbound.web.request.UpdateReservationExpiryRequest
import com.diid.stayflow.booking.adapter.inbound.web.response.RegisteredReservationResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.ReservationQrResponse
import com.diid.stayflow.booking.adapter.inbound.web.response.ReservationResponse
import com.diid.stayflow.booking.application.command.CloseReservationCommand
import com.diid.stayflow.booking.application.command.GenerateReservationQrCommand
import com.diid.stayflow.booking.application.command.RegisterReservationCommand
import com.diid.stayflow.booking.application.command.UpdateReservationExpiryCommand
import com.diid.stayflow.booking.application.port.inbound.CloseReservationUseCase
import com.diid.stayflow.booking.application.port.inbound.GenerateReservationQrUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationByCodeUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadReservationUseCase
import com.diid.stayflow.booking.application.port.inbound.ReadRoomStaysUseCase
import com.diid.stayflow.booking.application.port.inbound.RegisterReservationUseCase
import com.diid.stayflow.booking.application.port.inbound.UpdateReservationExpiryUseCase
import com.diid.stayflow.booking.application.port.outbound.ReservationIdentity
import com.diid.stayflow.booking.application.query.ReadReservationQuery
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.util.UriComponentsBuilder

@RestController
@RequestMapping("/api/booking/accommodations/{accommodationId}/reservations")
class ReservationController(
    private val identities: ReservationIdentity,
    private val read: ReadReservationUseCase,
    private val update: UpdateReservationExpiryUseCase,
    private val qr: GenerateReservationQrUseCase,
    private val register: RegisterReservationUseCase,
    private val close: CloseReservationUseCase,
    private val mapper: ReservationWebMapper,
    private val roomStays: ReadRoomStaysUseCase,
    private val readByCode: ReadReservationByCodeUseCase,
) {
    @PostMapping
    fun register(
        @PathVariable accommodationId: String,
        @RequestBody request: RegisterReservationRequest,
    ): ResponseEntity<RegisteredReservationResponse> {
        val result =
            register.execute(
                RegisterReservationCommand(identities.current(), accommodationId, request.roomId, request.expiresAt, request.startsAt),
            )
        return ResponseEntity
            .created(
                UriComponentsBuilder
                    .fromPath("/api/booking/accommodations/{accommodationId}/reservations/{id}")
                    .buildAndExpand(accommodationId, result.reservation.id)
                    .encode()
                    .toUri(),
            ).cacheControl(CacheControl.noStore())
            .body(mapper.response(result))
    }

    @PostMapping("/{id}/close")
    fun close(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ): ReservationResponse = mapper.response(close.execute(CloseReservationCommand(identities.current(), accommodationId, id)))

    @GetMapping("/room-stays")
    fun roomStays(
        @PathVariable accommodationId: String,
        // Optional at binding: the use case authorizes first, then rejects an empty list.
        @RequestParam(required = false) roomIds: List<String>?,
    ): ResponseEntity<List<ReservationResponse>> =
        ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(
            roomStays
                .execute(
                    com.diid.stayflow.booking.application.query
                        .ReadRoomStaysQuery(identities.current(), accommodationId, roomIds.orEmpty()),
                ).map { mapper.response(it) },
        )

    @GetMapping("/by-code/{code}")
    fun readByCode(
        @PathVariable accommodationId: String,
        @PathVariable code: String,
    ): ReservationResponse =
        mapper.response(
            readByCode.execute(
                com.diid.stayflow.booking.application.query
                    .ReadReservationByCodeQuery(identities.current(), accommodationId, code),
            ),
        )

    @GetMapping("/{id}")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ): ReservationResponse = mapper.response(read.execute(ReadReservationQuery(identities.current(), accommodationId, id)))

    @PatchMapping("/{id}/expiry")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @RequestBody request: UpdateReservationExpiryRequest,
    ): ReservationResponse =
        mapper.response(update.execute(UpdateReservationExpiryCommand(identities.current(), accommodationId, id, request.expiresAt)))

    @PostMapping("/{id}/qr")
    fun qr(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ): ResponseEntity<ReservationQrResponse> =
        ResponseEntity
            .ok()
            .cacheControl(
                CacheControl.noStore(),
            ).body(mapper.response(qr.execute(GenerateReservationQrCommand(identities.current(), accommodationId, id))))
}
