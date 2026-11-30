package com.diid.stayflow.pmsautomation.application.port.inbound

/**
 * System read for Property, without an actor: whether the hotel has an active reading recipe, that is one a holder of
 * the PMS onboarding permission confirmed. Joins the caller's transaction.
 */
fun interface ReadConfirmedRecipeUseCase {
    fun execute(accommodationId: String): Boolean
}
