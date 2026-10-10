package com.diid.stayflow.authentication.domain.model

/**
 * Selects the owning identity source; it does not replace staff role_codes.
 */
enum class SubjectType {
    STAFF,
    OWNER,
    GUEST,
    AGENCY,
    ADMIN,
}
