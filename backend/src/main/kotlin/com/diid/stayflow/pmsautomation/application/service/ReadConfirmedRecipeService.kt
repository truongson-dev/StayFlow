package com.diid.stayflow.pmsautomation.application.service

import com.diid.stayflow.pmsautomation.application.port.inbound.ReadConfirmedRecipeUseCase
import com.diid.stayflow.pmsautomation.domain.port.outbound.NavigationRepository

class ReadConfirmedRecipeService(
    private val store: NavigationRepository,
) : ReadConfirmedRecipeUseCase {
    override fun execute(accommodationId: String): Boolean {
        require(accommodationId.isNotBlank() && accommodationId.length <= 100)
        return store.confirmed(accommodationId)
    }
}
