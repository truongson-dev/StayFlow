package com.diid.stayflow.inventory.application.command

/** A current basket estimate only: it reserves no goods and creates no service order or process case. */
data class PreviewGuestOrderCommand(
    val accommodationId: String,
    val items: List<OrderItemCommand>,
)
