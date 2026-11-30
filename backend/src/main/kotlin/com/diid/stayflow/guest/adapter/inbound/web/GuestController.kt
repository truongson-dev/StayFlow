package com.diid.stayflow.guest.adapter.inbound.web

import com.diid.stayflow.guest.adapter.inbound.web.mapper.GuestWebMapper
import com.diid.stayflow.guest.adapter.inbound.web.request.GuestRequestReader
import com.diid.stayflow.guest.adapter.inbound.web.response.CheckinLinkResponse
import com.diid.stayflow.guest.adapter.inbound.web.response.GuestPageResponse
import com.diid.stayflow.guest.adapter.inbound.web.response.GuestResponse
import com.diid.stayflow.guest.adapter.inbound.web.response.IdentityResponse
import com.diid.stayflow.guest.adapter.inbound.web.response.ReceptionCheckinGroupResponse
import com.diid.stayflow.guest.application.port.inbound.CorrectGuestIdentityUseCase
import com.diid.stayflow.guest.application.port.inbound.CreateGuestUseCase
import com.diid.stayflow.guest.application.port.inbound.ListGuestsUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadCheckinGroupUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadCheckinLinkUseCase
import com.diid.stayflow.guest.application.port.inbound.ReadGuestUseCase
import com.diid.stayflow.guest.application.port.inbound.UpdateGuestUseCase
import com.diid.stayflow.guest.application.port.inbound.ViewGuestIdentityUseCase
import com.diid.stayflow.guest.application.query.CheckinGroupCodeQuery
import com.diid.stayflow.guest.application.query.CheckinLinkQuery
import com.diid.stayflow.guest.application.query.GuestIdentityQuery
import com.diid.stayflow.guest.application.query.GuestQuery
import com.diid.stayflow.guest.application.query.ListGuestsQuery
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

/** Staff API; each use case authorizes the Bearer identity through the Authorization context. */
@RestController
@RequestMapping("/api/guest/accommodations/{accommodationId}")
class GuestController(
    private val list: ListGuestsUseCase,
    private val read: ReadGuestUseCase,
    private val create: CreateGuestUseCase,
    private val update: UpdateGuestUseCase,
    private val identity: ViewGuestIdentityUseCase,
    private val correctIdentity: CorrectGuestIdentityUseCase,
    private val updateDeclaredPerson: com.diid.stayflow.guest.application.port.inbound.UpdateDeclaredPersonUseCase,
    private val deleteSensitive: com.diid.stayflow.guest.application.port.inbound.DeleteGuestSensitiveUseCase,
    private val group: ReadCheckinGroupUseCase,
    private val checkinLink: ReadCheckinLinkUseCase,
    private val reader: GuestRequestReader,
    private val mapper: GuestWebMapper,
) {
    @GetMapping("/guests")
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) q: String?,
        @RequestParam(required = false) tag: String?,
        @RequestParam(required = false) source: String?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ): GuestPageResponse = mapper.page(list.execute(ListGuestsQuery(accommodationId, q, tag, source, page, size)))

    @GetMapping("/guests/{guestId}")
    fun read(
        @PathVariable accommodationId: String,
        @PathVariable guestId: String,
    ): GuestResponse = mapper.guest(read.execute(GuestQuery(accommodationId, guestId)))

    @PostMapping("/guests")
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        @RequestBody(required = false) body: JsonNode?,
    ): GuestResponse = mapper.guest(create.execute(reader.createGuest(accommodationId, body)))

    @PatchMapping("/guests/{guestId}")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable guestId: String,
        @RequestBody(required = false) body: JsonNode?,
    ): GuestResponse = mapper.guest(update.execute(reader.updateGuest(accommodationId, guestId, body)))

    @org.springframework.web.bind.annotation.PutMapping("/identities/{identityId}/declaration")
    fun updateDeclaration(
        @PathVariable accommodationId: String,
        @PathVariable identityId: String,
        @RequestBody(required = false) body: JsonNode?,
    ): IdentityResponse =
        mapper.identity(
            updateDeclaredPerson.execute(
                com.diid.stayflow.guest.application.command
                    .UpdateDeclaredPersonCommand(accommodationId, identityId, reader.declaredPerson(body)),
            ),
        )

    @GetMapping("/identities/{identityId}")
    fun identity(
        @PathVariable accommodationId: String,
        @PathVariable identityId: String,
    ): IdentityResponse = mapper.identity(identity.execute(GuestIdentityQuery(accommodationId, identityId)))

    @org.springframework.web.bind.annotation.PutMapping("/identities/{identityId}/correction")
    fun correctIdentity(
        @PathVariable accommodationId: String,
        @PathVariable identityId: String,
        @RequestBody(required = false) body: JsonNode?,
    ): IdentityResponse = mapper.identity(correctIdentity.execute(reader.correctIdentity(accommodationId, identityId, body)))

    @org.springframework.web.bind.annotation.DeleteMapping("/identities/{identityId}/sensitive")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteSensitive(
        @PathVariable accommodationId: String,
        @PathVariable identityId: String,
    ) = deleteSensitive.execute(GuestIdentityQuery(accommodationId, identityId))

    @GetMapping("/checkin-groups/{code}")
    fun group(
        @PathVariable accommodationId: String,
        @PathVariable code: String,
    ): ReceptionCheckinGroupResponse = mapper.reception(group.execute(CheckinGroupCodeQuery(accommodationId, code)))

    @GetMapping("/checkin-link")
    fun checkinLink(
        @PathVariable accommodationId: String,
    ): CheckinLinkResponse = mapper.checkinLink(checkinLink.execute(CheckinLinkQuery(accommodationId)))
}
