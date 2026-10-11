package com.diid.stayflow.guest.adapter.inbound.web

import com.diid.stayflow.guest.adapter.inbound.web.mapper.checkinHandoffResponse
import com.diid.stayflow.guest.adapter.inbound.web.request.GuestRequestReader
import com.diid.stayflow.guest.application.command.SubscribeCheckinHandoffsCommand
import com.diid.stayflow.guest.application.port.inbound.SendCheckinHandoffUseCase
import com.diid.stayflow.guest.application.port.inbound.SubscribeCheckinHandoffsUseCase
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.CacheControl
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/guest/accommodations/{accommodationId}/checkin-handoffs")
class CheckinHandoffController(
    private val send: SendCheckinHandoffUseCase,
    private val subscribe: SubscribeCheckinHandoffsUseCase,
    private val reader: GuestRequestReader,
) {
    @PostMapping
    fun send(
        @PathVariable accommodationId: String,
        @RequestBody(required = false) body: JsonNode?,
    ) = ResponseEntity
        .accepted()
        .cacheControl(
            CacheControl.noStore(),
        ).body(send.execute(reader.checkinHandoff(accommodationId, body)).checkinHandoffResponse())

    @GetMapping("/stream", produces = [MediaType.TEXT_EVENT_STREAM_VALUE])
    fun stream(
        @PathVariable accommodationId: String,
        @RequestHeader("Authorization") authorization: String,
    ) = CheckinHandoffSseSink(accommodationId)
        .also { sink ->
            subscribe.execute(SubscribeCheckinHandoffsCommand(accommodationId, authorization.removePrefix("Bearer ")), sink)
        }.stream()
}
