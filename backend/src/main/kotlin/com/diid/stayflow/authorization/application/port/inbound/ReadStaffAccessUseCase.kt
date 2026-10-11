package com.diid.stayflow.authorization.application.port.inbound

import com.diid.stayflow.authorization.application.query.ReadStaffAccessQuery
import com.diid.stayflow.authorization.application.result.StaffAccessResult

/** Internal snapshot lookup for Authentication; never invokes identity validation and cannot recurse into Authentication. */
fun interface ReadStaffAccessUseCase {
    fun execute(query: ReadStaffAccessQuery): StaffAccessResult?
}
