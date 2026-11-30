package com.diid.stayflow.inventory.application.command

/** What the desk would collect for these items now: it reserves no goods and creates no service order. */
data class PreviewServiceOrderCommand(
    val accommodationId: String,
    val items: List<OrderItemCommand>,
)
