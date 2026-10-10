package com.diid.stayflow.authentication.application.port.inbound

import com.diid.stayflow.authentication.application.result.OwnerContactResult

/** Contacts of the given Owners by id, for a context that already decided the caller may see them; unknown ids are absent. */
fun interface ReadOwnerContactsUseCase {
    fun execute(ownerIds: Set<String>): Map<String, OwnerContactResult>
}
