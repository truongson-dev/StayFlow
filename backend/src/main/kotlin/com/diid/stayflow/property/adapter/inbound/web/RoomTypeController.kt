package com.diid.stayflow.property.adapter.inbound.web
import com.diid.stayflow.property.adapter.inbound.web.mapper.RoomTypeWebMapper
import com.diid.stayflow.property.adapter.inbound.web.request.RoomTypeRequest
import com.diid.stayflow.property.adapter.inbound.web.response.PropertyPageResponse
import com.diid.stayflow.property.adapter.inbound.web.response.RoomTypeResponse
import com.diid.stayflow.property.application.command.CreateRoomTypeCommand
import com.diid.stayflow.property.application.command.DeleteRoomTypeCommand
import com.diid.stayflow.property.application.command.UpdateRoomTypeCommand
import com.diid.stayflow.property.application.command.VerifiedDeleteRoomTypeCommand
import com.diid.stayflow.property.application.port.inbound.CreateRoomTypeUseCase
import com.diid.stayflow.property.application.port.inbound.DeleteRoomTypeUseCase
import com.diid.stayflow.property.application.port.inbound.ListRoomTypesUseCase
import com.diid.stayflow.property.application.port.inbound.ReadRoomTypeUseCase
import com.diid.stayflow.property.application.port.inbound.UpdateRoomTypeUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyIdentity
import com.diid.stayflow.property.application.query.ListRoomTypesQuery
import com.diid.stayflow.property.application.query.PageQuery
import com.diid.stayflow.property.application.query.ReadRoomTypeQuery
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
@RequestMapping("/api/property/accommodations/{accommodationId}/room-types")
class RoomTypeController(
    private val identity: PropertyIdentity,
    private val mapper: RoomTypeWebMapper,
    private val create: CreateRoomTypeUseCase,
    private val update: UpdateRoomTypeUseCase,
    private val read: ReadRoomTypeUseCase,
    private val list: ListRoomTypesUseCase,
    private val delete: DeleteRoomTypeUseCase,
) {
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        @Valid @RequestBody request: RoomTypeRequest,
    ) = mapper.toResponse(create.execute(CreateRoomTypeCommand(identity.current(), accommodationId, mapper.toDetails(request))))

    @GetMapping
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
        @RequestParam(required = false) active: Boolean?,
        @RequestParam(defaultValue = "false") includeInactive: Boolean,
    ): PropertyPageResponse<RoomTypeResponse> {
        val result =
            list.execute(
                ListRoomTypesQuery(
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
    ) = mapper.toResponse(read.execute(ReadRoomTypeQuery(identity.current(), accommodationId, id)))

    @PutMapping("/{id}")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @Valid @RequestBody request: RoomTypeRequest,
    ) = mapper.toResponse(update.execute(UpdateRoomTypeCommand(identity.current(), accommodationId, id, mapper.toDetails(request))))

    @DeleteMapping("/{id}")
    fun delete(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = mapper.toResponse(
        delete.execute(
            VerifiedDeleteRoomTypeCommand(
                DeleteRoomTypeCommand(identity.current(), accommodationId, id),
                "",
                "",
            ),
        ),
    )
}
