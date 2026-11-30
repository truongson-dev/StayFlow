package com.diid.stayflow.einvoice.application.port.inbound

import com.diid.stayflow.einvoice.application.command.ProviderConfigCommand
import com.diid.stayflow.einvoice.application.command.VerifiedConnectionTestCommand
import com.diid.stayflow.einvoice.application.command.VerifiedProviderConfigCommand
import com.diid.stayflow.einvoice.application.query.AccommodationEinvoiceQuery
import com.diid.stayflow.einvoice.application.result.ConnectionTestResult
import com.diid.stayflow.einvoice.application.result.ProviderChallengeResult
import com.diid.stayflow.einvoice.application.result.ProviderConfigResult

// MISA connection of an accommodation (`einvoice.provider.manage`); every change needs a one-time code.

fun interface ReadProviderConfigUseCase {
    /** Null when the accommodation has no MISA connection. */
    fun execute(query: AccommodationEinvoiceQuery): ProviderConfigResult?
}

fun interface RequestProviderConfigChallengeUseCase {
    fun execute(command: ProviderConfigCommand): ProviderChallengeResult
}

fun interface SaveProviderConfigUseCase {
    fun execute(command: VerifiedProviderConfigCommand): ProviderConfigResult
}

fun interface RequestConnectionTestChallengeUseCase {
    fun execute(query: AccommodationEinvoiceQuery): ProviderChallengeResult
}

fun interface TestProviderConnectionUseCase {
    fun execute(command: VerifiedConnectionTestCommand): ConnectionTestResult
}
