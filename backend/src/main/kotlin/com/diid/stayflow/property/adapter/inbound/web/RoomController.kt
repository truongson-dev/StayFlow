package com.diid.stayflow.property.adapter.inbound.web
import com.diid.stayflow.property.adapter.inbound.web.mapper.RoomWebMapper
import com.diid.stayflow.property.adapter.inbound.web.request.ChangeRoomOperationalStatusRequest
import com.diid.stayflow.property.adapter.inbound.web.request.RoomRequest
import com.diid.stayflow.property.adapter.inbound.web.response.PropertyPageResponse
import com.diid.stayflow.property.adapter.inbound.web.response.RoomResponse
import com.diid.stayflow.property.application.command.ActivateRoomCommand
import com.diid.stayflow.property.application.command.ChangeRoomOperationalStatusCommand
import com.diid.stayflow.property.application.command.CreateRoomCommand
import com.diid.stayflow.property.application.command.DeleteRoomCommand
import com.diid.stayflow.property.application.command.UpdateRoomCommand
import com.diid.stayflow.property.application.command.VerifiedActivateRoomCommand
import com.diid.stayflow.property.application.command.VerifiedDeleteRoomCommand
import com.diid.stayflow.property.application.port.inbound.ActivateRoomUseCase
import com.diid.stayflow.property.application.port.inbound.ChangeRoomOperationalStatusUseCase
import com.diid.stayflow.property.application.port.inbound.CreateRoomUseCase
import com.diid.stayflow.property.application.port.inbound.DeleteRoomUseCase
import com.diid.stayflow.property.application.port.inbound.ListRoomsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomUseCase
import com.diid.stayflow.property.application.port.inbound.UpdateRoomUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyIdentity
import com.diid.stayflow.property.application.query.ListRoomsQuery
import com.diid.stayflow.property.application.query.PageQuery
import com.diid.stayflow.property.application.query.ReadRoomQuery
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
@RequestMapping("/api/property/accommodations/{accommodationId}/rooms")
class RoomController(
    private val identity: PropertyIdentity,
    private val operationalStatus: ChangeRoomOperationalStatusUseCase,
    private val mapper: RoomWebMapper,
    private val create: CreateRoomUseCase,
    private val update: UpdateRoomUseCase,
    private val read: ReadRoomUseCase,
    private val list: ListRoomsUseCase,
    private val delete: DeleteRoomUseCase,
    private val activate: ActivateRoomUseCase,
) {
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        // Not @Valid: the use case authorizes first, so a caller without access gets 403 whatever the body.
        @RequestBody request: RoomRequest,
    ) = mapper.toResponse(create.execute(CreateRoomCommand(identity.current(), accommodationId, mapper.toDetails(request))))

    @GetMapping
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
        @RequestParam(required = false) active: Boolean?,
        @RequestParam(defaultValue = "false") includeInactive: Boolean,
    ): PropertyPageResponse<RoomResponse> {
        val result =
            list.execute(
                ListRoomsQuery(identity.current(), accommodationId, if (includeInactive) active else active ?: true, PageQuery(page, size)),
            )
        return PropertyPageResponse(result.items.map(mapper::toResponse), result.page, result.size, result.hasNext)
    }

    @GetMapping("/{id}")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = mapper.toResponse(read.execute(ReadRoomQuery(identity.current(), accommodationId, id)))

    @PutMapping("/{id}")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @Valid @RequestBody request: RoomRequest,
    ) = mapper.toResponse(update.execute(UpdateRoomCommand(identity.current(), accommodationId, id, mapper.toDetails(request))))

    @PostMapping("/{id}/operational-status")
    fun changeOperationalStatus(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @Valid @RequestBody request: ChangeRoomOperationalStatusRequest,
    ) = mapper.toResponse(
        operationalStatus.execute(
            ChangeRoomOperationalStatusCommand(
                identity.current(),
                accommodationId,
                id,
                request.statusId,
                request.expectedUpdatedAt,
                request.reason,
            ),
        ),
    )

    @DeleteMapping("/{id}")
    fun delete(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = mapper.toResponse(
        delete.execute(
            VerifiedDeleteRoomCommand(DeleteRoomCommand(identity.current(), accommodationId, id), "", ""),
        ),
    )

    @PostMapping("/{id}/activate")
    fun activate(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = mapper.toResponse(
        activate.execute(
            VerifiedActivateRoomCommand(
                ActivateRoomCommand(identity.current(), accommodationId, id),
                null,
                null,
            ),
        ),
    )
}
