package com.diid.stayflow.inventory.adapter.outbound.crosscontext

import com.diid.stayflow.billing.application.command.BillingActorReference
import com.diid.stayflow.billing.application.command.CapturedChargeVat
import com.diid.stayflow.billing.application.command.PostChargeCommand
import com.diid.stayflow.billing.application.command.UpdateServiceChargeCommand
import com.diid.stayflow.billing.application.port.inbound.PostChargeUseCase
import com.diid.stayflow.billing.application.port.inbound.RequireBookingChargeRoomUseCase
import com.diid.stayflow.billing.application.port.inbound.RequireOpenBookingFolioUseCase
import com.diid.stayflow.billing.application.port.inbound.UpdateServiceChargeUseCase
import com.diid.stayflow.billing.application.query.FolioQuery
import com.diid.stayflow.inventory.application.port.outbound.InventoryFolio
import com.diid.stayflow.inventory.domain.model.InventoryActorRef
import com.diid.stayflow.inventory.domain.model.ServiceCharge

/**
 * One SERVICE line per booking order and VAT part, at its real quantity when the part is one item (`refId = orderId`, `refType = SERVICE_ORDER` for the items with VAT,
 * `SERVICE_ORDER_VAT_EXEMPT` for the others); billing makes the charge idempotent and adds the VAT.
 */
class BillingInventoryFolioAdapter(
    private val charges: PostChargeUseCase,
    private val serviceCharges: UpdateServiceChargeUseCase,
    private val openAccounts: RequireOpenBookingFolioUseCase,
    private val chargeRooms: RequireBookingChargeRoomUseCase,
) : InventoryFolio {
    override fun requireOpenForOrder(
        accommodationId: String,
        bookingId: String,
    ) {
        inventoryContext { openAccounts.execute(FolioQuery(accommodationId, bookingId)) }
    }

    override fun requireChargeRoom(
        accommodationId: String,
        bookingId: String,
    ) {
        inventoryContext { chargeRooms.execute(FolioQuery(accommodationId, bookingId)) }
    }

    override fun charge(
        accommodationId: String,
        bookingId: String?,
        orderId: String,
        charge: ServiceCharge,
        actor: InventoryActorRef,
        reservationId: String?,
    ) {
        inventoryContext {
            charges.execute(
                PostChargeCommand(
                    accommodationId,
                    bookingId,
                    SERVICE,
                    if (charge.hasVat) SERVICE_ORDER_REF else VAT_EXEMPT_REF,
                    orderId,
                    charge.description,
                    charge.quantity,
                    charge.unitAmount,
                    BillingActorReference(actor.type, actor.id),
                    charge.hasVat,
                    fixedVat = CapturedChargeVat(charge.vatPercent),
                    reservationId = reservationId,
                ),
            )
        }
    }

    override fun reprice(
        accommodationId: String,
        bookingId: String?,
        orderId: String,
        charge: ServiceCharge,
        reservationId: String?,
    ) {
        inventoryContext {
            serviceCharges.execute(
                UpdateServiceChargeCommand(
                    accommodationId,
                    bookingId,
                    orderId,
                    charge.amount,
                    charge.description,
                    charge.hasVat,
                    charge.quantity,
                    fixedVat = CapturedChargeVat(charge.vatPercent),
                    reservationId = reservationId,
                ),
            )
        }
    }

    private companion object {
        const val SERVICE = "SERVICE"
        const val SERVICE_ORDER_REF = "SERVICE_ORDER"
        const val VAT_EXEMPT_REF = "SERVICE_ORDER_VAT_EXEMPT"
    }
}
