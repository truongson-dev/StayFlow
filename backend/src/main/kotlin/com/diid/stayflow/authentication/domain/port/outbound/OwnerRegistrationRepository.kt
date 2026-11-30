package com.diid.stayflow.authentication.domain.port.outbound

import com.diid.stayflow.authentication.domain.model.OwnerRegistration

interface OwnerRegistrationRepository {
    fun create(owner: OwnerRegistration)
}
