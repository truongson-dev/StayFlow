package com.diid.stayflow.authentication.application.port.inbound

fun interface RequestOwnerPasswordResetLinkUseCase {
    fun execute(ownerId: String)
}
