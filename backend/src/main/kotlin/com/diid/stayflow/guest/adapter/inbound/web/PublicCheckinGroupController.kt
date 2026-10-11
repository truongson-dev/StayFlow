package com.diid.stayflow.guest.adapter.inbound.web

import com.diid.stayflow.guest.adapter.inbound.web.mapper.GuestWebMapper
import com.diid.stayflow.guest.adapter.inbound.web.request.GuestRequestReader
import com.diid.stayflow.guest.adapter.inbound.web.response.CreatedCheckinGroupResponse
import com.diid.stayflow.guest.adapter.inbound.web.response.PublicCheckinGroupResponse
import com.diid.stayflow.guest.application.command.CheckinGroupTokenCommand
import com.diid.stayflow.guest.application.port.inbound.CreateCheckinGroupUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadOwnCheckinGroupUseCase
import com.fasterxml.jackson.databind.JsonNode
import jakarta.servlet.http.HttpServletRequest
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

/** Anonymous PWA self-declaration; after creation the group is named only by the `X-Group-Token` header. */
@RestController
@RequestMapping("/api/guest/public/accommodations/{accommodationId}/checkin-groups")
class PublicCheckinGroupController(
    private val create: CreateCheckinGroupUseCase,
    private val read: ReadOwnCheckinGroupUseCase,
    private val limiter: PublicCheckinRateLimiter,
    private val reader: GuestRequestReader,
    private val mapper: GuestWebMapper,
    private val options: com.diid.stayflow.guest.application.port.inbound.ReadCheckinOptionsUseCase,
) {
    @GetMapping("/options")
    fun options(
        @PathVariable accommodationId: String,
        @org.springframework.web.bind.annotation.RequestParam(required = false) checkInDate: String?,
        @org.springframework.web.bind.annotation.RequestParam(required = false) checkOutDate: String?,
    ): com.diid.stayflow.guest.adapter.inbound.web.response.CheckinOptionsResponse =
        options
            .execute(
                accommodationId,
                reader.optionalDate(checkInDate, "checkInDate"),
                reader.optionalDate(checkOutDate, "checkOutDate"),
            ).let { result ->
                com.diid.stayflow.guest.adapter.inbound.web.response.CheckinOptionsResponse(
                    result.accommodationName,
                    result.today,
                    result.maxCheckInDate,
                    result.roomTypes.map {
                        com.diid.stayflow.guest.adapter.inbound.web.response
                            .CheckinRoomTypeResponse(it.id, it.name, it.maxAdult, it.maxChildren, it.availableCount)
                    },
                    result.asksGroupPayment,
                )
            }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        @RequestBody(required = false) body: JsonNode?,
        request: HttpServletRequest,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
    ): CreatedCheckinGroupResponse {
        limiter.acquire(accommodationId, PublicCheckinRateLimiter.Action.CREATE_GROUP, request)
        return mapper.created(create.execute(reader.createCheckinGroup(accommodationId, body).copy(idempotencyKey = idempotencyKey)))
    }

    @GetMapping("/me")
    fun read(
        @PathVariable accommodationId: String,
        @RequestHeader(TOKEN, required = false) token: String?,
    ): PublicCheckinGroupResponse = mapper.publicGroup(read.execute(CheckinGroupTokenCommand(accommodationId, token)))

    private companion object {
        const val TOKEN = "X-Group-Token"
    }
}
