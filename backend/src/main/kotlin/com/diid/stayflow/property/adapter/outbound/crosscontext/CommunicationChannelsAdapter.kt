package com.diid.stayflow.property.adapter.outbound.crosscontext

import com.diid.stayflow.communication.application.command.ProvisionDefaultChannelsCommand
import com.diid.stayflow.communication.application.port.inbound.ProvisionDefaultChannelsUseCase
import com.diid.stayflow.communication.application.result.CommunicationOperationException
import com.diid.stayflow.property.application.port.outbound.PropertyChannels
import com.diid.stayflow.property.domain.exception.PropertyFailure
import com.diid.stayflow.property.domain.exception.PropertyFailureKind

/** A failure rolls the whole hotel creation back with the same 409 a failed room status initialization answers. */
class CommunicationChannelsAdapter(
    private val provision: ProvisionDefaultChannelsUseCase,
) : PropertyChannels {
    override fun provisionDefaults(accommodationId: String) {
        try {
            provision.execute(ProvisionDefaultChannelsCommand(accommodationId))
        } catch (failure: CommunicationOperationException) {
            throw PropertyFailure("PROPERTY_CONFLICT", PropertyFailureKind.CONFLICT, "Could not create the default channels")
        }
    }
}
