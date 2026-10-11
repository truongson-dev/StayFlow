package com.diid.stayflow.authentication.domain.port.outbound

import com.diid.stayflow.authentication.domain.model.AccountProfile
import com.diid.stayflow.authentication.domain.model.Subject

/** Reads one kind of account profile from the context that owns it. lock=true locks the account row. */
fun interface AccountProfiles {
    fun find(
        subject: Subject,
        lock: Boolean,
    ): AccountProfile?
}
