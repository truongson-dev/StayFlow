package com.diid.stayflow.support.application.query

data class ListSupportInboxQuery(
    val page: Int = 0,
    val size: Int = 20,
    val handlingParty: String? = null,
)
