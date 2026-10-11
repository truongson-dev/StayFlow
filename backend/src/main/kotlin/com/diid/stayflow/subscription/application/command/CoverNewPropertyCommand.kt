package com.diid.stayflow.subscription.application.command

data class CoverNewPropertyCommand(
    val ownerId: String,
    /** The hotel the Owner has just created. */
    val accommodationId: String,
)
