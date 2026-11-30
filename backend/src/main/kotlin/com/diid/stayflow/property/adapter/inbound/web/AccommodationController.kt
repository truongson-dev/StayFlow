package com.diid.stayflow.property.adapter.inbound.web
import com.diid.stayflow.property.adapter.inbound.web.mapper.AccommodationWebMapper
import com.diid.stayflow.property.adapter.inbound.web.mapper.PmsWebMapper
import com.diid.stayflow.property.adapter.inbound.web.request.AccommodationRequest
import com.diid.stayflow.property.adapter.inbound.web.request.CreateAccommodationRequest
import com.diid.stayflow.property.adapter.inbound.web.request.PmsProfileSelectionRequest
import com.diid.stayflow.property.adapter.inbound.web.request.PropertyVerificationRequest
import com.diid.stayflow.property.adapter.inbound.web.response.AccommodationResponse
import com.diid.stayflow.property.adapter.inbound.web.response.PropertyChallengeResponse
import com.diid.stayflow.property.adapter.inbound.web.response.PropertyPageResponse
import com.diid.stayflow.property.application.command.AvailabilityCommand
import com.diid.stayflow.property.application.command.CreateAccommodationCommand
import com.diid.stayflow.property.application.command.CustomerDetails
import com.diid.stayflow.property.application.command.PmsProfileCommand
import com.diid.stayflow.property.application.command.UpdateAccommodationCommand
import com.diid.stayflow.property.application.command.VerifiedAvailabilityCommand
import com.diid.stayflow.property.application.command.VerifiedPmsProfileCommand
import com.diid.stayflow.property.application.port.inbound.ChangeAccommodationAvailabilityUseCase
import com.diid.stayflow.property.application.port.inbound.CreateAccommodationUseCase
import com.diid.stayflow.property.application.port.inbound.ListAccommodationsUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationOwnerUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationUseCase
import com.diid.stayflow.property.application.port.inbound.ReadPmsHoldsUseCase
import com.diid.stayflow.property.application.port.inbound.RequestAvailabilityChallengeUseCase
import com.diid.stayflow.property.application.port.inbound.SelectPmsProfileUseCase
import com.diid.stayflow.property.application.port.inbound.UpdateAccommodationUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyIdentity
import com.diid.stayflow.property.application.query.ListAccommodationsQuery
import com.diid.stayflow.property.application.query.PageQuery
import com.diid.stayflow.property.application.query.PmsHoldsQuery
import com.diid.stayflow.property.application.query.ReadAccommodationQuery
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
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
@RequestMapping("/api/property/accommodations")
class AccommodationController(
    private val identity: PropertyIdentity,
    private val mapper: AccommodationWebMapper,
    private val create: CreateAccommodationUseCase,
    private val update: UpdateAccommodationUseCase,
    private val read: ReadAccommodationUseCase,
    private val readOwner: ReadAccommodationOwnerUseCase,
    private val list: ListAccommodationsUseCase,
    private val challenge: RequestAvailabilityChallengeUseCase,
    private val availability: ChangeAccommodationAvailabilityUseCase,
    private val profile: SelectPmsProfileUseCase,
    private val pmsHolds: ReadPmsHoldsUseCase,
    private val pmsMapper: PmsWebMapper,
) {
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @Valid @RequestBody request: CreateAccommodationRequest,
    ) = mapper.toResponse(
        create.execute(
            CreateAccommodationCommand(
                identity.current(),
                mapper.toDetails(
                    request.accommodation,
                ),
                request.customer?.let {
                    CustomerDetails(it.name, it.email, it.phone, it.password)
                },
                request.ownerId,
            ),
        ),
    )

    @GetMapping
    fun list(
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ): PropertyPageResponse<AccommodationResponse> {
        val result = list.execute(ListAccommodationsQuery(identity.current(), PageQuery(page, size)))
        return PropertyPageResponse(result.items.map(mapper::toResponse), result.page, result.size, result.hasNext)
    }

    @GetMapping("/{id}")
    fun read(
        @PathVariable id: String,
    ) = mapper.toResponse(read.execute(ReadAccommodationQuery(identity.current(), id)))

    @GetMapping("/{id}/owner")
    fun owner(
        @PathVariable id: String,
    ) = mapper.toOwnerResponse(readOwner.execute(ReadAccommodationQuery(identity.current(), id)))

    @PutMapping("/{id}")
    fun update(
        @PathVariable id: String,
        @Valid @RequestBody request: AccommodationRequest,
    ) = mapper.toResponse(update.execute(UpdateAccommodationCommand(identity.current(), id, mapper.toDetails(request))))

    @PostMapping("/{id}/suspend/challenge")
    fun suspendChallenge(
        @PathVariable id: String,
    ) = PropertyChallengeResponse(challenge.execute(AvailabilityCommand(identity.current(), id, true)).challengeId)

    @PostMapping("/{id}/suspend")
    fun suspend(
        @PathVariable id: String,
        @Valid @RequestBody request: PropertyVerificationRequest,
    ) = mapper.toResponse(
        availability.execute(
            VerifiedAvailabilityCommand(AvailabilityCommand(identity.current(), id, true), request.challengeId, request.code),
        ),
    )

    @PostMapping("/{id}/resume")
    fun resume(
        @PathVariable id: String,
    ) = mapper.toResponse(
        availability.execute(
            VerifiedAvailabilityCommand(AvailabilityCommand(identity.current(), id, false), "", ""),
        ),
    )

    /** What StayFlow still holds that blocks leaving native mode; guarded exactly as the switch below. */
    @GetMapping("/{id}/pms-profile/holds")
    fun pmsHolds(
        @PathVariable id: String,
    ) = pmsMapper.holds(pmsHolds.execute(PmsHoldsQuery(identity.current(), id)))

    @PutMapping("/{id}/pms-profile")
    fun pmsProfile(
        @PathVariable id: String,
        @Valid @RequestBody request: PmsProfileSelectionRequest,
    ) = mapper.toResponse(
        profile.execute(
            VerifiedPmsProfileCommand(PmsProfileCommand(identity.current(), id, request.profileId), request.challengeId, request.code),
        ),
    )
}
