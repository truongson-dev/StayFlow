package com.diid.stayflow.property.adapter.inbound.web
import com.diid.stayflow.property.adapter.inbound.web.mapper.RoomStatusWebMapper
import com.diid.stayflow.property.adapter.inbound.web.request.RoomStatusRequest
import com.diid.stayflow.property.adapter.inbound.web.response.PropertyPageResponse
import com.diid.stayflow.property.adapter.inbound.web.response.RoomStatusResponse
import com.diid.stayflow.property.application.command.CreateRoomStatusCommand
import com.diid.stayflow.property.application.command.DeleteRoomStatusCommand
import com.diid.stayflow.property.application.command.UpdateRoomStatusCommand
import com.diid.stayflow.property.application.command.VerifiedDeleteRoomStatusCommand
import com.diid.stayflow.property.application.port.inbound.CreateRoomStatusUseCase
import com.diid.stayflow.property.application.port.inbound.DeleteRoomStatusUseCase
import com.diid.stayflow.property.application.port.inbound.ListRoomStatusesUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomStatusUseCase
import com.diid.stayflow.property.application.port.inbound.UpdateRoomStatusUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyIdentity
import com.diid.stayflow.property.application.query.ListRoomStatusesQuery
import com.diid.stayflow.property.application.query.PageQuery
import com.diid.stayflow.property.application.query.ReadRoomStatusQuery
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/property/accommodations/{accommodationId}/room-statuses")
class RoomStatusController(
    private val identity: PropertyIdentity,
    private val mapper: RoomStatusWebMapper,
    private val create: CreateRoomStatusUseCase,
    private val update: UpdateRoomStatusUseCase,
    private val read: ReadRoomStatusUseCase,
    private val list: ListRoomStatusesUseCase,
    private val delete: DeleteRoomStatusUseCase,
) {
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        @Valid @RequestBody request: RoomStatusRequest,
    ) = mapper.toResponse(create.execute(CreateRoomStatusCommand(identity.current(), accommodationId, mapper.toDetails(request))))

    @GetMapping
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
        @RequestParam(required = false) active: Boolean?,
        @RequestParam(defaultValue = "false") includeInactive: Boolean,
    ): PropertyPageResponse<RoomStatusResponse> {
        val result =
            list.execute(
                ListRoomStatusesQuery(
                    identity.current(),
                    accommodationId,
                    if (includeInactive) active else active ?: true,
                    PageQuery(page, size),
                ),
            )
        return PropertyPageResponse(result.items.map(mapper::toResponse), result.page, result.size, result.hasNext)
    }

    @GetMapping("/{id}")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = mapper.toResponse(read.execute(ReadRoomStatusQuery(identity.current(), accommodationId, id)))

    @PutMapping("/{id}")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @Valid @RequestBody request: RoomStatusRequest,
    ) = mapper.toResponse(update.execute(UpdateRoomStatusCommand(identity.current(), accommodationId, id, mapper.toDetails(request))))

    @DeleteMapping("/{id}")
    fun delete(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = mapper.toResponse(
        delete.execute(
            VerifiedDeleteRoomStatusCommand(
                DeleteRoomStatusCommand(identity.current(), accommodationId, id),
                "",
                "",
            ),
        ),
    )
}
