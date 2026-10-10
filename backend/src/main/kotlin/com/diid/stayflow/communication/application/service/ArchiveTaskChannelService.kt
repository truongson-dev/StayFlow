package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.ArchiveTaskChannelCommand
import com.diid.stayflow.communication.application.port.inbound.ArchiveTaskChannelUseCase
import com.diid.stayflow.communication.application.port.outbound.CommunicationUnitOfWork
import com.diid.stayflow.communication.application.port.outbound.CommunicationUpdates
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.port.outbound.ChannelRepository
import java.time.Clock

class ArchiveTaskChannelService(
    private val channels: ChannelRepository,
    private val work: CommunicationUnitOfWork,
    private val updates: CommunicationUpdates,
    private val boundary: CommunicationBoundary,
    private val clock: Clock,
) : ArchiveTaskChannelUseCase {
    override fun execute(command: ArchiveTaskChannelCommand) =
        boundary.execute {
            work.execute {
                val existing = channels.findTask(command.taskId)
                if (existing != null) {
                    communicationRequire(
                        existing.accommodationId == command.accommodationId,
                        CommunicationFailureKind.CONFLICT,
                        "Task channel scope mismatch",
                    )
                    val channel = channels.findScoped(command.accommodationId, existing.id, true)!!
                    channels.save(channel.archive(clock.instant()))
                    updates.changed(channel.accommodationId, channel.id)
                }
            }
        }
}
