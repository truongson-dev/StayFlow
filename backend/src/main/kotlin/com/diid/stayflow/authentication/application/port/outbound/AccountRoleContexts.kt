package com.diid.stayflow.authentication.application.port.outbound

import com.diid.stayflow.authentication.domain.model.Account

/** What identifies an account to the person choosing it at sign-in. Display data only; it grants nothing. */
data class AccountRoleContext(
    /** Owner: one of the owned hotels; Staff: the hotel they work in. */
    val hotelName: String? = null,
    /** Owner only: how many other hotels the same owner has. */
    val otherHotelCount: Int = 0,
    val agencyName: String? = null,
    /** Staff only: role codes in the hotel, sorted. */
    val staffRoleCodes: List<String> = emptyList(),
)

fun interface AccountRoleContexts {
    fun describe(account: Account): AccountRoleContext
}
