package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.EnsureTaskChannelCommand
import com.diid.stayflow.communication.application.port.inbound.EnsureTaskChannelUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.Channel
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import java.time.Clock
import java.util.UUID

/** Trusted internal creation; caller owns and locks the task in the shared transaction. */
class EnsureTaskChannelService(
    private val channels: ChannelRepository,
    private val work: CommunicationUnitOfWork,
    private val boundary: CommunicationBoundary,
    private val clock: Clock,
) : EnsureTaskChannelUseCase {
    override fun execute(command: EnsureTaskChannelCommand): String =
        boundary.execute {
            work.execute {
                channels.findTask(command.taskId)?.let {
                    communicationRequire(
                        it.accommodationId == command.accommodationId,
                        CommunicationFailureKind.CONFLICT,
                        "Task channel scope mismatch",
                    )
                    return@execute it.id
                }
                val now = clock.instant()
                channels
                    .save(
                        Channel.createTask(UUID.randomUUID().toString(), command.accommodationId, command.taskId, command.name.trim(), now),
                    ).id
            }
        }
}
