package com.diid.stayflow.property.application.port.inbound
import com.diid.stayflow.property.application.command.TransferAgencyClientsCommand

interface TransferAgencyClientsUseCase {
    fun execute(command: TransferAgencyClientsCommand): Long
}
