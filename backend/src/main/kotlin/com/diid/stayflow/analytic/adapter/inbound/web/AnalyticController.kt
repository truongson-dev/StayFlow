package com.diid.stayflow.analytic.adapter.inbound.web

import com.diid.stayflow.analytic.adapter.inbound.web.mapper.response
import com.diid.stayflow.analytic.application.command.StartGuestServiceRequestCommand
import com.diid.stayflow.analytic.application.port.inbound.ListProcessMapsUseCase
import com.diid.stayflow.analytic.application.port.inbound.ReadProcessMapUseCase
import com.diid.stayflow.analytic.application.port.inbound.StartGuestServiceRequestUseCase
import com.diid.stayflow.analytic.application.port.inbound.WatchProcessActivityUseCase
import com.diid.stayflow.analytic.application.query.ListProcessMapsQuery
import com.diid.stayflow.analytic.application.query.ReadProcessMapQuery
import com.diid.stayflow.analytic.application.query.WatchProcessActivityQuery
import org.springframework.http.CacheControl
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter

@RestController
@RequestMapping("/api/analytic/accommodations/{accommodationId}")
class AnalyticController(
    private val startGuestServiceRequest: StartGuestServiceRequestUseCase,
    private val listProcessMaps: ListProcessMapsUseCase,
    private val readProcessMap: ReadProcessMapUseCase,
    private val watchProcessActivity: WatchProcessActivityUseCase,
) {
    @PostMapping("/guest-service-requests")
    @ResponseStatus(HttpStatus.CREATED)
    fun startGuestServiceRequest(
        @PathVariable accommodationId: String,
    ) = startGuestServiceRequest
        .execute(StartGuestServiceRequestCommand(accommodationId))
        .response()

    @GetMapping("/process-maps")
    fun processMaps(
        @PathVariable accommodationId: String,
        @RequestParam(defaultValue = "true") insights: Boolean,
    ) = listProcessMaps.execute(ListProcessMapsQuery(accommodationId, insights)).response()

    @GetMapping("/process-maps/{processId}")
    fun processMap(
        @PathVariable accommodationId: String,
        @PathVariable processId: String,
        @RequestParam(defaultValue = "true") insights: Boolean,
    ) = readProcessMap.execute(ReadProcessMapQuery(accommodationId, processId, insights)).response()

    @GetMapping("/process-maps/{processId}/stream", produces = [MediaType.TEXT_EVENT_STREAM_VALUE])
    fun processActivity(
        @PathVariable accommodationId: String,
        @PathVariable processId: String,
    ): ResponseEntity<SseEmitter> {
        val sink = ProcessActivitySseSink()
        watchProcessActivity.execute(WatchProcessActivityQuery(accommodationId, processId), sink)
        // A compressing or buffering proxy (the Console's Next server, nginx) would otherwise hold events back.
        return ResponseEntity
            .ok()
            .cacheControl(CacheControl.noStore().noTransform())
            .header("X-Accel-Buffering", "no")
            .body(sink.emitter)
    }
}
