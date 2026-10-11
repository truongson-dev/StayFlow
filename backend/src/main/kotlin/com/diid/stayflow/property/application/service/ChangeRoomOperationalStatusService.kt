package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.command.ChangeRoomOperationalStatusCommand
import com.diid.stayflow.property.application.port.inbound.ChangeRoomOperationalStatusUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyAudit
import com.diid.stayflow.property.application.port.outbound.PropertyAuditEvent
import com.diid.stayflow.property.application.port.outbound.PropertyCapability
import com.diid.stayflow.property.application.port.outbound.PropertyCleaningTasks
import com.diid.stayflow.property.application.port.outbound.PropertyReservations
import com.diid.stayflow.property.application.port.outbound.PropertyRoomStatusHistory
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.port.outbound.RoomStatusChangeFact
import com.diid.stayflow.property.application.service.mapper.toResult
import com.diid.stayflow.property.domain.exception.missing
import com.diid.stayflow.property.domain.port.outbound.RoomRepository
import com.diid.stayflow.property.domain.port.outbound.RoomStatusRepository
import com.diid.stayflow.property.domain.service.RoomOperationalPolicy
import java.time.Clock

class ChangeRoomOperationalStatusService(
    private val work: PropertyUnitOfWork,
    private val access: PropertyAccess,
    private val reservations: PropertyReservations,
    private val rooms: RoomRepository,
    private val statuses: RoomStatusRepository,
    private val cleaning: PropertyCleaningTasks,
    private val history: PropertyRoomStatusHistory,
    private val clock: Clock,
    private val audit: PropertyAudit,
) : ChangeRoomOperationalStatusUseCase {
    override fun execute(command: ChangeRoomOperationalStatusCommand) =
        work.execute {
            val reason = RoomOperationalPolicy.reason(command.reason)
            reservations.lockRoom(command.accommodationId, command.roomId)
            val hotel = access.require(command.actor, command.accommodationId, PropertyCapability.ROOM_UPDATE, true)
            RoomOperationalPolicy.requireNative(hotel.native)
            val room = rooms.find(command.accommodationId, command.roomId, true) ?: missing()
            val current = statuses.find(command.accommodationId, room.roomStatusId) ?: missing()
            val target = statuses.find(command.accommodationId, command.statusId) ?: missing()
            val changed =
                RoomOperationalPolicy.change(
                    room,
                    current,
                    target,
                    reservations.inHouse(command.accommodationId, command.roomId),
                    command.expectedUpdatedAt,
                    clock.instant(),
                )
            if (changed === room) return@execute room.toResult()
            rooms.save(changed)
            cleaning.reconcile(command.accommodationId, room.id, target.code, command.actor, reason)
            history.append(
                RoomStatusChangeFact(command.accommodationId, room.id, current.id, target.id, command.actor, reason, changed.updatedAt),
            )
            audit.record(
                PropertyAuditEvent(
                    command.accommodationId,
                    "property.room.operational_status",
                    command.actor.kind.name,
                    command.actor.id,
                    "room",
                    room.id,
                    changed.updatedAt,
                    changes = mapOf("status" to mapOf("before" to current.code, "after" to target.code)),
                    details = mapOf("code" to room.code),
                    reason = reason,
                ),
            )
            changed.toResult()
        }
}
