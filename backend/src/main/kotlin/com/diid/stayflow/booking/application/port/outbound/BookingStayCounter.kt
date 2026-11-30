package com.diid.stayflow.booking.application.port.outbound

/**
 * Operational counts of completed room stays. Each call is made inside the unit of work that commits the change, once per
 * room stay; the adapter counts it only after that transaction commits, and recording never fails the booking step.
 */
interface BookingStayCounter {
    /** One room stay was checked in at the desk. */
    fun checkedIn()

    /** One room stay's checkout was finalized. */
    fun checkedOut()

    companion object {
        val NONE =
            object : BookingStayCounter {
                override fun checkedIn() = Unit

                override fun checkedOut() = Unit
            }
    }
}
