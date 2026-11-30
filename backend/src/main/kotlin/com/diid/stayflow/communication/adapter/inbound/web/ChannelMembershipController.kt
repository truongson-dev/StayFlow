package com.diid.stayflow.communication.adapter.inbound.web
import com.diid.stayflow.communication.application.command.ChannelCommand
import com.diid.stayflow.communication.application.port.inbound.JoinChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.LeaveChannelUseCase
import com.diid.stayflow.communication.application.port.inbound.ReadChannelMembershipUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationIdentity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/communication/accommodations/{accommodationId}/channels/{channelId}/membership")
class ChannelMembershipController(
    private val identity: CommunicationIdentity,
    private val join: JoinChannelUseCase,
    private val leave: LeaveChannelUseCase,
    private val read: ReadChannelMembershipUseCase,
) {
    data class MembershipResponse(
        val joined: Boolean,
    )

    @PostMapping("/join")
    fun join(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
    ) = MembershipResponse(join.execute(ChannelCommand(identity.current(), accommodationId, channelId)).joined)

    @PostMapping("/leave")
    fun leave(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
    ) = MembershipResponse(leave.execute(ChannelCommand(identity.current(), accommodationId, channelId)).joined)

    @GetMapping fun read(
        @PathVariable accommodationId: String,
        @PathVariable channelId: String,
    ) = MembershipResponse(read.execute(ChannelCommand(identity.current(), accommodationId, channelId)).joined)
}
