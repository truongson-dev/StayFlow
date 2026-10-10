package com.diid.stayflow.audit.adapter.inbound.web

import com.diid.stayflow.audit.adapter.inbound.web.mapper.response
import com.diid.stayflow.audit.adapter.inbound.web.response.AuditActorOptionResponse
import com.diid.stayflow.audit.adapter.inbound.web.response.AuditCatalogResponse
import com.diid.stayflow.audit.adapter.inbound.web.response.AuditPageResponse
import com.diid.stayflow.audit.adapter.inbound.web.response.AuditRoomOptionResponse
import com.diid.stayflow.audit.application.port.inbound.ReadAuditUseCase
import com.diid.stayflow.audit.application.query.AuditListQuery
import org.springframework.format.annotation.DateTimeFormat
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.Instant

@RestController
@RequestMapping("/api/audit/accommodations/{accommodationId}/events")
class AuditController(
    private val read: ReadAuditUseCase,
) {
    @GetMapping
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) from: Instant,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) to: Instant,
        @RequestParam(required = false) actions: List<String>?,
        @RequestParam(required = false) actorType: String?,
        @RequestParam(required = false) actorId: String?,
        @RequestParam(required = false) entityType: String?,
        @RequestParam(required = false) entityId: String?,
        @RequestParam(required = false) search: String?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) beforeTime: Instant?,
        @RequestParam(required = false) beforeId: String?,
        @RequestParam(defaultValue = "50") size: Int,
        @RequestParam(required = false) searchActions: List<String>?,
    ): AuditPageResponse {
        val page =
            read.list(
                AuditListQuery(
                    accommodationId,
                    from,
                    to,
                    actions.orEmpty(),
                    actorType,
                    actorId,
                    entityType,
                    entityId,
                    search,
                    beforeTime,
                    beforeId,
                    size,
                    searchActions.orEmpty(),
                ),
            )
        return AuditPageResponse(page.items.map { it.response() }, page.nextBeforeTime, page.nextBeforeId)
    }

    @GetMapping("/catalog")
    fun catalog(
        @PathVariable accommodationId: String,
    ): AuditCatalogResponse {
        val catalog = read.catalog(accommodationId)
        return AuditCatalogResponse(
            catalog.actions,
            catalog.firstRecordedAt,
            catalog.actors.map { AuditActorOptionResponse(it.actorType, it.actorId, it.actorName) },
            catalog.rooms.map { AuditRoomOptionResponse(it.entityId, it.entityLabel) },
            catalog.actorsTruncated,
            catalog.roomsTruncated,
        )
    }

    @GetMapping("/{id}")
    fun detail(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = read.detail(accommodationId, id).response()
}
