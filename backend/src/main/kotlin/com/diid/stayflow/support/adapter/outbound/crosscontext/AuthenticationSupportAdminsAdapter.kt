package com.diid.stayflow.support.adapter.outbound.crosscontext

import com.diid.stayflow.authentication.application.port.inbound.ListActiveAdminContactsUseCase
import com.diid.stayflow.authentication.application.port.inbound.ListActiveAdminIdsUseCase
import com.diid.stayflow.support.application.port.outbound.SupportAdmins
import com.diid.stayflow.support.application.port.outbound.SupportMailRecipient

class AuthenticationSupportAdminsAdapter(
    private val ids: ListActiveAdminIdsUseCase,
    private val contacts: ListActiveAdminContactsUseCase,
) : SupportAdmins {
    override fun activeIds() = ids.execute()

    override fun activeContacts() = contacts.execute().map { SupportMailRecipient(it.name, it.email) }
}
