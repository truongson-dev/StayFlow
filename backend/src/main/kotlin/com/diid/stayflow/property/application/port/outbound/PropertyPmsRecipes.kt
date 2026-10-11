package com.diid.stayflow.property.application.port.outbound

/** The hotel's PMS reading recipe, learned and confirmed outside Property. */
fun interface PropertyPmsRecipes {
    /** Whether a holder of the PMS onboarding permission confirmed the hotel's reading recipe (it is active). */
    fun confirmed(accommodationId: String): Boolean
}
