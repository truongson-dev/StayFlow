package com.diid.stayflow.communication.application.service

import com.diid.stayflow.communication.application.command.CommunicationActorInput
import com.diid.stayflow.communication.domain.exception.CommunicationFailure
import com.diid.stayflow.communication.domain.exception.CommunicationFailureKind
import com.diid.stayflow.communication.domain.exception.communicationRequire
import com.diid.stayflow.communication.domain.model.CommunicationActor
import com.diid.stayflow.communication.domain.model.CommunicationActorKind

fun CommunicationActorInput.toDomainActor(): CommunicationActor {
    val type =
        CommunicationActorKind.entries.firstOrNull { it.name == kind }
            ?: throw CommunicationFailure("COMMUNICATION_UNAUTHENTICATED", CommunicationFailureKind.UNAUTHENTICATED, "Unknown actor type")
    communicationRequire(
        id.isNotBlank() && if (type == CommunicationActorKind.OWNER) accommodationId == null else !accommodationId.isNullOrBlank(),
        CommunicationFailureKind.UNAUTHENTICATED,
        "Invalid actor scope",
    )
    return CommunicationActor(type, id, accommodationId)
}

fun CommunicationActor.toActorInput() = CommunicationActorInput(kind.name, id, accommodationId)
