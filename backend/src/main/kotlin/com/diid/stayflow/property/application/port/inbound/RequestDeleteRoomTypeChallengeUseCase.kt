package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.DeleteRoomTypeCommand
import com.diid.stayflow.property.application.result.PropertyChallengeResult
import com.diid.stayflow.property.domain.model.RoomType

interface RequestDeleteRoomTypeChallengeUseCase {
    fun execute(input: DeleteRoomTypeCommand): PropertyChallengeResult
}
