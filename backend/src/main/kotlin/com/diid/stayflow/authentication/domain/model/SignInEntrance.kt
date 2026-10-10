package com.diid.stayflow.authentication.domain.model

/** The application a person signs in to decides which of the roles on their email may be used there. */
enum class SignInEntrance(
    /** The roles it serves, in the order they are offered to a person who has several. */
    val subjectTypes: List<SubjectType>,
) {
    /** The web console serves Owners, Agencies and Staff. */
    CONSOLE(listOf(SubjectType.OWNER, SubjectType.AGENCY, SubjectType.STAFF)),

    /** Mobile and the front-desk extension serve hotel accounts only. */
    HOTEL(listOf(SubjectType.OWNER, SubjectType.STAFF)),
    ;

    fun admits(type: SubjectType) = type in subjectTypes

    /** Position of a role in the offered order. */
    fun rank(type: SubjectType) = subjectTypes.indexOf(type)
}
