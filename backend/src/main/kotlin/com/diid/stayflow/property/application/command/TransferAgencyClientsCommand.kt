package com.diid.stayflow.property.application.command

/** Internal Agency lifecycle operation; caller locks and validates both Agency accounts. */
data class TransferAgencyClientsCommand(
    val sourceId: String,
    val targetId: String,
)
