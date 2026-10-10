package com.diid.stayflow.staff.adapter.inbound.web

import com.diid.stayflow.staff.adapter.inbound.web.mapper.StaffWebMapper
import com.diid.stayflow.staff.adapter.inbound.web.request.CreateStaffRequest
import com.diid.stayflow.staff.adapter.inbound.web.request.StaffStatusRequest
import com.diid.stayflow.staff.adapter.inbound.web.request.StartMyWorkShiftRequest
import com.diid.stayflow.staff.adapter.inbound.web.request.UpdateStaffProfileRequest
import com.diid.stayflow.staff.adapter.inbound.web.response.StaffChallengeResponse
import com.diid.stayflow.staff.application.command.ChangeStaffStatusCommand
import com.diid.stayflow.staff.application.command.ExtendCurrentWorkShiftCommand
import com.diid.stayflow.staff.application.command.StartMyWorkShiftCommand
import com.diid.stayflow.staff.application.command.StopCurrentWorkShiftCommand
import com.diid.stayflow.staff.application.command.UpdateStaffProfileCommand
import com.diid.stayflow.staff.application.port.inbound.ChangeStaffStatusUseCase
import com.diid.stayflow.staff.application.port.inbound.CreateStaffUseCase
import com.diid.stayflow.staff.application.port.inbound.ExtendCurrentWorkShiftUseCase
import com.diid.stayflow.staff.application.port.inbound.ListOnDutyStaffUseCase
import com.diid.stayflow.staff.application.port.inbound.ListStaffActivitiesUseCase
import com.diid.stayflow.staff.application.port.inbound.ListStaffRosterUseCase
import com.diid.stayflow.staff.application.port.inbound.ListStaffUseCase
import com.diid.stayflow.staff.application.port.inbound.ReadMyWorkShiftUseCase
import com.diid.stayflow.staff.application.port.inbound.RequestCreateStaffChallengeUseCase
import com.diid.stayflow.staff.application.port.inbound.StartMyWorkShiftUseCase
import com.diid.stayflow.staff.application.port.inbound.StopCurrentWorkShiftUseCase
import com.diid.stayflow.staff.application.port.inbound.UpdateStaffProfileUseCase
import com.diid.stayflow.staff.application.query.ListOnDutyStaffQuery
import com.diid.stayflow.staff.application.query.ListStaffActivitiesQuery
import com.diid.stayflow.staff.application.query.ListStaffQuery
import com.diid.stayflow.staff.application.query.ListStaffRosterQuery
import com.diid.stayflow.staff.application.query.ReadMyWorkShiftQuery
import jakarta.validation.Valid
import org.springframework.format.annotation.DateTimeFormat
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
import java.time.Instant

@RestController
@RequestMapping("/api/staff/accommodations/{accommodationId}")
class StaffController(
    private val create: CreateStaffUseCase,
    private val challenge: RequestCreateStaffChallengeUseCase,
    private val status: ChangeStaffStatusUseCase,
    private val update: UpdateStaffProfileUseCase,
    private val list: ListStaffUseCase,
    private val onDuty: ListOnDutyStaffUseCase,
    private val roster: ListStaffRosterUseCase,
    private val activities: ListStaffActivitiesUseCase,
    private val stop: StopCurrentWorkShiftUseCase,
    private val extend: ExtendCurrentWorkShiftUseCase,
    private val mapper: StaffWebMapper,
    private val myShift: ReadMyWorkShiftUseCase,
    private val startShift: StartMyWorkShiftUseCase,
) {
    @GetMapping("/staff")
    fun list(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) name: String?,
        @RequestParam(required = false) email: String?,
        @RequestParam(required = false) active: Boolean?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = mapper.page(list.execute(ListStaffQuery(accommodationId, name, email, active, page, size)))

    @GetMapping("/staff/roster")
    fun roster(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) name: String?,
        @RequestParam(required = false) roleCode: String?,
        @RequestParam(required = false) onDuty: Boolean?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = mapper.roster(roster.execute(ListStaffRosterQuery(accommodationId, name, roleCode, onDuty, page, size)))

    @GetMapping("/staff/on-duty")
    fun onDuty(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) roleCode: String?,
        @RequestParam(defaultValue = "0") page: Int,
        @RequestParam(defaultValue = "20") size: Int,
    ) = mapper.onDuty(onDuty.execute(ListOnDutyStaffQuery(accommodationId, roleCode, page, size)))

    @PostMapping("/staff/challenge")
    fun challenge(
        @PathVariable accommodationId: String,
        @Valid @RequestBody input: CreateStaffRequest,
    ) = StaffChallengeResponse(challenge.execute(mapper.command(accommodationId, input)).challengeId)

    @PostMapping("/staff")
    @ResponseStatus(HttpStatus.CREATED)
    fun create(
        @PathVariable accommodationId: String,
        @Valid @RequestBody input: CreateStaffRequest,
    ) = mapper.profile(create.execute(mapper.command(accommodationId, input)))

    @PutMapping("/staff/{staffId}")
    fun update(
        @PathVariable accommodationId: String,
        @PathVariable staffId: String,
        @Valid @RequestBody input: UpdateStaffProfileRequest,
    ) = mapper.profile(update.execute(UpdateStaffProfileCommand(accommodationId, staffId, input.name, input.email, input.phone)))

    @PutMapping("/staff/{staffId}/status")
    fun status(
        @PathVariable accommodationId: String,
        @PathVariable staffId: String,
        @Valid @RequestBody input: StaffStatusRequest,
    ) = mapper.profile(status.execute(ChangeStaffStatusCommand(accommodationId, staffId, requireNotNull(input.active))))

    @GetMapping("/activities")
    fun activities(
        @PathVariable accommodationId: String,
        @RequestParam(required = false) staffId: String?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) from: Instant?,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) until: Instant?,
        @RequestParam(required = false) cursor: String?,
        @RequestParam(defaultValue = "20") size: Int,
    ) = mapper.activities(activities.execute(ListStaffActivitiesQuery(accommodationId, staffId, from, until, cursor, size)))

    @PostMapping("/work-shifts/current/stop")
    fun stop(
        @PathVariable accommodationId: String,
    ) = mapper.shift(stop.execute(StopCurrentWorkShiftCommand(accommodationId)))

    @GetMapping("/work-shifts/current")
    fun current(
        @PathVariable accommodationId: String,
    ) = mapper.myShift(myShift.execute(ReadMyWorkShiftQuery(accommodationId)))

    @PostMapping("/work-shifts/current/start")
    fun start(
        @PathVariable accommodationId: String,
        @RequestBody input: StartMyWorkShiftRequest,
    ) = mapper.myShift(
        startShift.execute(StartMyWorkShiftCommand(accommodationId, input.durationHours, input.resume, input.durationMinutes)),
    )

    /** Query parameters only: the mobile client sends a stray byte as the body of a body-less POST. */
    @PostMapping("/work-shifts/current/extend")
    fun extend(
        @PathVariable accommodationId: String,
        @RequestParam minutes: Int,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) expectedEndAt: Instant,
    ) = mapper.shift(extend.execute(ExtendCurrentWorkShiftCommand(accommodationId, minutes, expectedEndAt)))
}
