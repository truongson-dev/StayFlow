package com.diid.stayflow.authentication.application.service

import com.diid.stayflow.authentication.application.result.AuthenticatedIdentityResult
import com.diid.stayflow.authentication.domain.model.Account
import com.diid.stayflow.authentication.domain.model.GuestAccess

/** Copies identity fields while deliberately excluding the credential hash from application output. */
internal fun Account.toIdentityResult() =
    AuthenticatedIdentityResult(
        subject.type.name,
        subject.id,
        subject.accommodationId,
        email,
        emptySet(),
        emptySet(),
        name = name,
        phone = phone,
    )

/** Guests inherit no staff roles or permissions; reservation and accommodation identify their scope. */
internal fun GuestAccess.toIdentityResult() =
    AuthenticatedIdentityResult(
        subject.type.name,
        subject.id,
        subject.accommodationId,
        null,
        emptySet(),
        emptySet(),
        accommodationName = accommodationName,
        roomCode = roomCode,
        nativePms = nativePms,
    )
