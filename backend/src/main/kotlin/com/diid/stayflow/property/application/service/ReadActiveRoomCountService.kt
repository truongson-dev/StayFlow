package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.port.inbound.ReadActiveRoomCountUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.domain.port.outbound.RoomRepository

class ReadActiveRoomCountService(
    private val work: PropertyUnitOfWork,
    private val rooms: RoomRepository,
) : ReadActiveRoomCountUseCase {
    override fun execute(accommodationId: String): Int =
        work.execute {
            var count = 0
            do {
                val page = rooms.list(accommodationId, true, count, 500)
                count += page.size
            } while (page.size == 500)
            count
        }
}
