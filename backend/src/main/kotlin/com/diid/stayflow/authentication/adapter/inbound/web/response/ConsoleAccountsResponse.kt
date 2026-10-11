package com.diid.stayflow.authentication.adapter.inbound.web.response

data class ConsoleAccountsResponse(
    val roles: List<ConsoleRoleResponse>,
)

/** One role the person can sign in with here, with just enough context to tell it from the others. */
data class ConsoleRoleResponse(
    val type: String,
    val hotelName: String?,
    val otherHotelCount: Int,
    val agencyName: String?,
    val staffRoleCodes: List<String>,
)
