package com.diid.stayflow.authentication.domain.port.outbound

import com.diid.stayflow.authentication.domain.model.OwnerContact

/** Reads Owner contacts without loading their credentials; unknown ids are left out. */
fun interface OwnerContactDirectory {
    fun contacts(ids: Set<String>): List<OwnerContact>
}
