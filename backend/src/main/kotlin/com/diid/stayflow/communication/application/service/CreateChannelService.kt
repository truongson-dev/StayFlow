package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.CreateChannelCommand
import com.diid.stayflow.communication.application.port.inbound.CreateChannelUseCase
import com.diid.stayflow.communication.application.port.outbound.ChannelMessageMetric
import com.diid.stayflow.communication.application.port.outbound.CommunicationAuthorization
import com.diid.stayflow.communication.application.port.outbound.CommunicationStaffActivity
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.result.ChannelResult
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.model.CommunicationActorKind
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import java.time.Clock
import java.util.UUID

class CreateChannelService(
    private val channels: ChannelRepository,
    private val authorization: CommunicationAuthorization,
    private val work: CommunicationUnitOfWork,
    private val boundary: CommunicationBoundary,
    private val clock: Clock,
    private val activity: CommunicationStaffActivity,
) : CreateChannelUseCase {
    override fun execute(command: CreateChannelCommand): ChannelResult =
        boundary.execute {
            work.execute {
                val actor = command.actor.toDomainActor()
                authorization.validate(actor, command.accommodationId)
                authorization.requireCapability(actor, command.accommodationId, "communication.channel.manage", true)
                val now = clock.instant()
                channels
                    .save(
                        Channel.createInternal(
                            UUID.randomUUID().toString(),
                            command.accommodationId,
                            command.name.trim(),
                            command.description,
                            command.sortOrder,
                            actor.id.takeIf {
                                actor.kind ==
                                    CommunicationActorKind.STAFF
                            },
                            now,
                        ),
                    ).result(ChannelMessageMetric.NONE)
                    .also { activity.append(actor, command.accommodationId, "communication.channel.create", it.id, now) }
            }
        }
}
