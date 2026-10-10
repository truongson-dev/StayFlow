package com.diid.stayflow.property.adapter.inbound.web
import com.diid.stayflow.property.adapter.inbound.web.mapper.FloorWebMapper
import com.diid.stayflow.property.adapter.inbound.web.request.FloorRequest
import com.diid.stayflow.property.adapter.inbound.web.response.FloorResponse
import com.diid.stayflow.property.adapter.inbound.web.response.PropertyPageResponse
import com.diid.stayflow.property.application.command.CreateFloorCommand
import com.diid.stayflow.property.application.command.DeleteFloorCommand
import com.diid.stayflow.property.application.command.UpdateFloorCommand
import com.diid.stayflow.property.application.command.VerifiedDeleteFloorCommand
import com.diid.stayflow.property.application.port.inbound.CreateFloorUseCase
import com.diid.stayflow.property.application.port.inbound.DeleteFloorUseCase
import com.diid.stayflow.property.application.port.inbound.ListFloorsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadFloorUseCase
import com.diid.stayflow.property.application.port.inbound.UpdateFloorUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyIdentity
import com.diid.stayflow.property.application.query.ListFloorsQuery
import com.diid.stayflow.property.application.query.PageQuery
import com.diid.stayflow.property.application.query.ReadFloorQuery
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
@RequestMapping("/api/property/accommodations/{accommodationId}/floors")
class FloorController(
    private val identity: PropertyIdentity,
    private val mapper: FloorWebMapper,
    private val create: CreateFloorUseCase,
    private val update: UpdateFloorUseCase,
    private val read: ReadFloorUseCase,
    private val list: ListFloorsUseCase,
    private val delete: DeleteFloorUseCase,
) {
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        @Valid @RequestBody request: FloorRequest,
    ) = mapper.toResponse(create.execute(CreateFloorCommand(identity.current(), accommodationId, mapper.toDetails(request))))

    @GetMapping
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
        @RequestParam(required = false) active: Boolean?,
        @RequestParam(defaultValue = "false") includeInactive: Boolean,
    ): PropertyPageResponse<FloorResponse> {
        val result =
            list.execute(
                ListFloorsQuery(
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
    ) = mapper.toResponse(read.execute(ReadFloorQuery(identity.current(), accommodationId, id)))

    @PutMapping("/{id}")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
        @Valid @RequestBody request: FloorRequest,
    ) = mapper.toResponse(update.execute(UpdateFloorCommand(identity.current(), accommodationId, id, mapper.toDetails(request))))

    @DeleteMapping("/{id}")
    fun delete(
        @PathVariable accommodationId: String,
        @PathVariable id: String,
    ) = mapper.toResponse(
        delete.execute(
            VerifiedDeleteFloorCommand(DeleteFloorCommand(identity.current(), accommodationId, id), "", ""),
        ),
    )
}
