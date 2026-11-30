package com.diid.stayflow.subscription.application.port.outbound

/** The hotels an Owner really has, whoever asks: a purchase must fill the plan from them, not from what the caller may see. */
interface OwnerProperties {
    /** The Owner's hotels that are not deleted, suspended ones included, of every managing Agency. */
    fun count(ownerId: String): Int
}
