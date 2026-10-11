package com.diid.stayflow.staff.application.port.outbound

data class StaffActor(
    val type: String,
    val id: String,
    val accommodationId: String?,
)

interface StaffIdentity {
    fun current(): StaffActor

    fun prepareLocks(
        actors: List<StaffActor>,
        emails: List<String>,
    )

    fun lock(actor: StaffActor): Boolean
}
