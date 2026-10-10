package com.diid.stayflow.property.application.port.outbound

interface PropertyAgencyAssignments {
    fun lockCreator(
        accountId: String,
        organizationId: String,
    )

    fun created(
        accommodationId: String,
        accountId: String,
        organizationId: String,
    )
}
