package com.diid.stayflow.authentication.application.result

/** Only password-proven, available non-Admin roles of one login identity; no identity id or credential is exposed. */
data class ConsoleAccountsResult(
    val roles: List<ConsoleRoleResult>,
)

data class ConsoleRoleResult(
    val type: String,
    val hotelName: String?,
    val otherHotelCount: Int,
    val agencyName: String?,
    val staffRoleCodes: List<String>,
)
