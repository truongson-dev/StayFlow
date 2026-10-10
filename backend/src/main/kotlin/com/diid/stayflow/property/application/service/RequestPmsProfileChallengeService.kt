package com.diid.stayflow.property.application.service

import com.diid.stayflow.property.application.command.PmsProfileCommand
import com.diid.stayflow.property.application.port.inbound.RequestPmsProfileChallengeUseCase
import com.diid.stayflow.property.application.port.outbound.PropertyActionVerification
import com.diid.stayflow.property.application.port.outbound.PropertyUnitOfWork
import com.diid.stayflow.property.application.result.PropertyChallengeResult

class RequestPmsProfileChallengeService(
    private val work: PropertyUnitOfWork,
    private val selection: PmsProfileSelection,
    private val verification: PropertyActionVerification,
    private val material: PropertyActionMaterial,
) : RequestPmsProfileChallengeUseCase {
    override fun execute(input: PmsProfileCommand): PropertyChallengeResult =
        work.execute {
            val a = selection.require(input)
            selection.apply(input, a)
            PropertyChallengeResult(verification.request(input.actor, material.pmsProfile(input, a)))
        }
}
