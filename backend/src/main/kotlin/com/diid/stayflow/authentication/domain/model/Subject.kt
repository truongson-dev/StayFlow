package com.diid.stayflow.authentication.domain.model

/**
 * An identity together with its access scope. Staff and guests belong to one accommodation;
 * an owner account is independent of any single property.
 */
data class Subject(
    val type: SubjectType,
    val id: String,
    val accommodationId: String?,
) {
    init {
        require(id.isNotBlank()) { "A subject needs an identifier" }
        when (type) {
            SubjectType.STAFF, SubjectType.GUEST -> {
                require(!accommodationId.isNullOrBlank()) { "Subject requires an accommodation scope" }
            }

            SubjectType.OWNER, SubjectType.AGENCY, SubjectType.ADMIN -> {
                require(accommodationId == null) {
                    "Owner identity is not scoped to one accommodation"
                }
            }
        }
    }
}
