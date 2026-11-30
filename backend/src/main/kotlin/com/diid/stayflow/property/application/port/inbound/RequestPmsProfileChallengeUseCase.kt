package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.PmsProfileCommand
import com.diid.stayflow.property.application.result.PropertyChallengeResult

interface RequestPmsProfileChallengeUseCase {
    fun execute(input: PmsProfileCommand): PropertyChallengeResult
}
