package com.diid.stayflow.staff.application.port.outbound

fun interface StaffRoleDirectory {
    fun read(
        accommodationId: String,
        staffIds: Set<String>,
    ): Map<String, Set<String>>
}
