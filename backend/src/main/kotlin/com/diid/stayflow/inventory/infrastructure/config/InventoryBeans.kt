package com.diid.stayflow.inventory.infrastructure.config

import com.diid.stayflow.inventory.adapter.outbound.persistence.JdbcCatalogItemRepository
import com.diid.stayflow.inventory.adapter.outbound.persistence.JdbcInternalItemRepository
import com.diid.stayflow.inventory.adapter.outbound.persistence.JdbcInventoryCodeSequences
import com.diid.stayflow.inventory.adapter.outbound.persistence.JdbcInventoryDocumentRepository
import com.diid.stayflow.inventory.adapter.outbound.persistence.JdbcInventoryFactsReader
import com.diid.stayflow.inventory.adapter.outbound.persistence.JdbcInventoryLocks
import com.diid.stayflow.inventory.adapter.outbound.persistence.JdbcOrderStockAdjustmentRepository
import com.diid.stayflow.inventory.adapter.outbound.persistence.JdbcServiceOrderRepository
import com.diid.stayflow.inventory.adapter.outbound.persistence.JdbcServiceSaleJournal
import com.diid.stayflow.inventory.adapter.outbound.persistence.JdbcStockMovementRepository
import com.diid.stayflow.inventory.adapter.outbound.persistence.JdbcSupplierRepository
import com.diid.stayflow.inventory.adapter.outbound.transaction.SpringInventoryUnitOfWork
import com.diid.stayflow.inventory.application.port.inbound.CancelGuestOrderUseCase
import com.diid.stayflow.inventory.application.port.inbound.CancelServiceOrderUseCase
import com.diid.stayflow.inventory.application.port.inbound.ChangeServiceOrderStatusUseCase
import com.diid.stayflow.inventory.application.port.inbound.CreateDocumentUseCase
import com.diid.stayflow.inventory.application.port.inbound.CreateInternalItemUseCase
import com.diid.stayflow.inventory.application.port.inbound.CreateItemUseCase
import com.diid.stayflow.inventory.application.port.inbound.CreateServiceOrderUseCase
import com.diid.stayflow.inventory.application.port.inbound.CreateSupplierUseCase
import com.diid.stayflow.inventory.application.port.inbound.DeliverGuestOrderUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListDocumentsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListGuestItemsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListGuestOrdersUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListInternalItemsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListItemsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListMovementsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListPendingGuestCashUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListServiceOrdersUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListSuppliersUseCase
import com.diid.stayflow.inventory.application.port.inbound.PlaceGuestOrderUseCase
import com.diid.stayflow.inventory.application.port.inbound.PostDocumentUseCase
import com.diid.stayflow.inventory.application.port.inbound.PreviewGuestOrderUseCase
import com.diid.stayflow.inventory.application.port.inbound.PreviewServiceOrderUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadDocumentUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadInternalItemUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadItemUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadOpenBookingOrdersUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadOrderStockAdjustmentsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadPendingGuestCashUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadServiceOrderUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadServiceSalesFactsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadStockFactsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReadSupplierUseCase
import com.diid.stayflow.inventory.application.port.inbound.ReceiveGuestCashUseCase
import com.diid.stayflow.inventory.application.port.inbound.UpdateDocumentUseCase
import com.diid.stayflow.inventory.application.port.inbound.UpdateInternalItemUseCase
import com.diid.stayflow.inventory.application.port.inbound.UpdateItemUseCase
import com.diid.stayflow.inventory.application.port.inbound.UpdateServiceOrderUseCase
import com.diid.stayflow.inventory.application.port.inbound.UpdateSupplierUseCase
import com.diid.stayflow.inventory.application.port.inbound.VoidDocumentUseCase
import com.diid.stayflow.inventory.application.port.outbound.InventoryAccommodations
import com.diid.stayflow.inventory.application.port.outbound.InventoryAudit
import com.diid.stayflow.inventory.application.port.outbound.InventoryAuthorization
import com.diid.stayflow.inventory.application.port.outbound.InventoryBookings
import com.diid.stayflow.inventory.application.port.outbound.InventoryCashBook
import com.diid.stayflow.inventory.application.port.outbound.InventoryCodeSequences
import com.diid.stayflow.inventory.application.port.outbound.InventoryFolio
import com.diid.stayflow.inventory.application.port.outbound.InventoryGuestStays
import com.diid.stayflow.inventory.application.port.outbound.InventoryIdentity
import com.diid.stayflow.inventory.application.port.outbound.InventoryLocks
import com.diid.stayflow.inventory.application.port.outbound.InventoryOrderCustomers
import com.diid.stayflow.inventory.application.port.outbound.InventoryPayables
import com.diid.stayflow.inventory.application.port.outbound.InventoryPayments
import com.diid.stayflow.inventory.application.port.outbound.InventoryStaffNames
import com.diid.stayflow.inventory.application.port.outbound.InventorySupplierPayments
import com.diid.stayflow.inventory.application.port.outbound.InventoryTasks
import com.diid.stayflow.inventory.application.port.outbound.InventoryUnitOfWork
import com.diid.stayflow.inventory.application.port.outbound.InventoryVatRates
import com.diid.stayflow.inventory.application.port.outbound.SupplierBalances
import com.diid.stayflow.inventory.application.service.CancelGuestOrderService
import com.diid.stayflow.inventory.application.service.CancelServiceOrderService
import com.diid.stayflow.inventory.application.service.ChangeServiceOrderStatusService
import com.diid.stayflow.inventory.application.service.CreateDocumentService
import com.diid.stayflow.inventory.application.service.CreateInternalItemService
import com.diid.stayflow.inventory.application.service.CreateItemService
import com.diid.stayflow.inventory.application.service.CreateServiceOrderService
import com.diid.stayflow.inventory.application.service.CreateSupplierService
import com.diid.stayflow.inventory.application.service.DeliverGuestOrderService
import com.diid.stayflow.inventory.application.service.DocumentDrafting
import com.diid.stayflow.inventory.application.service.InventoryAccess
import com.diid.stayflow.inventory.application.service.InventoryCodes
import com.diid.stayflow.inventory.application.service.ListDocumentsService
import com.diid.stayflow.inventory.application.service.ListGuestItemsService
import com.diid.stayflow.inventory.application.service.ListGuestOrdersService
import com.diid.stayflow.inventory.application.service.ListInternalItemsService
import com.diid.stayflow.inventory.application.service.ListItemsService
import com.diid.stayflow.inventory.application.service.ListMovementsService
import com.diid.stayflow.inventory.application.service.ListPendingGuestCashService
import com.diid.stayflow.inventory.application.service.ListServiceOrdersService
import com.diid.stayflow.inventory.application.service.ListSuppliersService
import com.diid.stayflow.inventory.application.service.PendingGuestCash
import com.diid.stayflow.inventory.application.service.PlaceGuestOrderService
import com.diid.stayflow.inventory.application.service.PostDocumentService
import com.diid.stayflow.inventory.application.service.PreviewGuestOrderService
import com.diid.stayflow.inventory.application.service.PreviewServiceOrderService
import com.diid.stayflow.inventory.application.service.ReadDocumentService
import com.diid.stayflow.inventory.application.service.ReadInternalItemService
import com.diid.stayflow.inventory.application.service.ReadItemService
import com.diid.stayflow.inventory.application.service.ReadOpenBookingOrdersService
import com.diid.stayflow.inventory.application.service.ReadOrderStockAdjustmentsService
import com.diid.stayflow.inventory.application.service.ReadPendingGuestCashService
import com.diid.stayflow.inventory.application.service.ReadServiceOrderService
import com.diid.stayflow.inventory.application.service.ReadServiceSalesFactsService
import com.diid.stayflow.inventory.application.service.ReadStockFactsService
import com.diid.stayflow.inventory.application.service.ReadSupplierService
import com.diid.stayflow.inventory.application.service.ReceiveGuestCashService
import com.diid.stayflow.inventory.application.service.ServiceOrderBook
import com.diid.stayflow.inventory.application.service.ServiceOrderDesk
import com.diid.stayflow.inventory.application.service.ServiceOrderIdempotency
import com.diid.stayflow.inventory.application.service.ServiceOrderViews
import com.diid.stayflow.inventory.application.service.StockKeeper
import com.diid.stayflow.inventory.application.service.SupplierDirectory
import com.diid.stayflow.inventory.application.service.UpdateDocumentService
import com.diid.stayflow.inventory.application.service.UpdateInternalItemService
import com.diid.stayflow.inventory.application.service.UpdateItemService
import com.diid.stayflow.inventory.application.service.UpdateServiceOrderService
import com.diid.stayflow.inventory.application.service.UpdateSupplierService
import com.diid.stayflow.inventory.application.service.VoidDocumentService
import com.diid.stayflow.inventory.domain.port.outbound.CatalogItemRepository
import com.diid.stayflow.inventory.domain.port.outbound.InternalItemRepository
import com.diid.stayflow.inventory.domain.port.outbound.InventoryDocumentRepository
import com.diid.stayflow.inventory.domain.port.outbound.InventoryFactsReader
import com.diid.stayflow.inventory.domain.port.outbound.OrderStockAdjustmentRepository
import com.diid.stayflow.inventory.domain.port.outbound.ServiceOrderRepository
import com.diid.stayflow.inventory.domain.port.outbound.ServiceSaleJournal
import com.diid.stayflow.inventory.domain.port.outbound.StockMovementRepository
import com.diid.stayflow.inventory.domain.port.outbound.SupplierRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.JdbcTemplate
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration(proxyBeanMethods = false)
class InventoryBeans {
    @Bean fun inventoryUnitOfWork(manager: PlatformTransactionManager): InventoryUnitOfWork = SpringInventoryUnitOfWork(manager)

    @Bean fun inventoryLocks(jdbc: JdbcTemplate): InventoryLocks = JdbcInventoryLocks(jdbc)

    @Bean fun inventoryCodeSequences(jdbc: JdbcTemplate): InventoryCodeSequences = JdbcInventoryCodeSequences(jdbc)

    @Bean fun supplierRepository(jdbc: JdbcTemplate): SupplierRepository = JdbcSupplierRepository(jdbc)

    @Bean fun catalogItemRepository(jdbc: JdbcTemplate): CatalogItemRepository = JdbcCatalogItemRepository(jdbc)

    @Bean fun internalItemRepository(jdbc: JdbcTemplate): InternalItemRepository = JdbcInternalItemRepository(jdbc)

    @Bean fun inventoryDocumentRepository(jdbc: JdbcTemplate): InventoryDocumentRepository = JdbcInventoryDocumentRepository(jdbc)

    @Bean fun stockMovementRepository(jdbc: JdbcTemplate): StockMovementRepository = JdbcStockMovementRepository(jdbc)

    @Bean fun serviceOrderRepository(jdbc: JdbcTemplate): ServiceOrderRepository = JdbcServiceOrderRepository(jdbc)

    @Bean fun inventoryFactsReader(jdbc: JdbcTemplate): InventoryFactsReader = JdbcInventoryFactsReader(jdbc)

    @Bean fun inventoryAccess(
        identity: InventoryIdentity,
        authorization: InventoryAuthorization,
        accommodations: InventoryAccommodations,
        stays: InventoryGuestStays,
        clock: Clock,
        subscription: com.diid.stayflow.inventory.application.port.outbound.InventorySubscription,
    ) = InventoryAccess(identity, authorization, accommodations, stays, clock, subscription)

    @Bean fun inventoryCodes(
        locks: InventoryLocks,
        sequences: InventoryCodeSequences,
    ) = InventoryCodes(locks, sequences)

    @Bean fun supplierDirectory(
        suppliers: SupplierRepository,
        balances: SupplierBalances,
    ) = SupplierDirectory(suppliers, balances)

    @Bean fun documentDrafting(
        items: CatalogItemRepository,
        internalItems: InternalItemRepository,
        directory: SupplierDirectory,
        stock: StockKeeper,
    ) = DocumentDrafting(items, internalItems, directory, stock)

    @Bean fun stockKeeper(
        items: CatalogItemRepository,
        internalItems: InternalItemRepository,
        movements: StockMovementRepository,
    ) = StockKeeper(items, internalItems, movements)

    @Bean fun readOrderStockAdjustments(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        book: ServiceOrderBook,
        adjustments: OrderStockAdjustmentRepository,
        items: CatalogItemRepository,
    ): ReadOrderStockAdjustmentsUseCase = ReadOrderStockAdjustmentsService(work, access, book, adjustments, items)

    @Bean fun serviceSaleJournal(jdbc: JdbcTemplate): ServiceSaleJournal = JdbcServiceSaleJournal(jdbc)

    @Bean fun serviceOrderBook(
        orders: ServiceOrderRepository,
        journal: ServiceSaleJournal,
    ) = ServiceOrderBook(orders, journal)

    @Bean fun serviceOrderViews(customers: InventoryOrderCustomers) = ServiceOrderViews(customers)

    @Bean fun orderStockAdjustments(jdbc: JdbcTemplate): OrderStockAdjustmentRepository = JdbcOrderStockAdjustmentRepository(jdbc)

    @Bean fun serviceOrderDesk(
        items: CatalogItemRepository,
        bookings: InventoryBookings,
        stock: StockKeeper,
        folio: InventoryFolio,
        cash: InventoryCashBook,
        adjustments: OrderStockAdjustmentRepository,
        stays: InventoryGuestStays,
    ) = ServiceOrderDesk(items, bookings, stock, folio, cash, adjustments, stays)

    @Bean fun serviceOrderIdempotency(
        locks: InventoryLocks,
        cash: InventoryCashBook,
    ) = ServiceOrderIdempotency(locks, cash)

    @Bean fun inventoryListSuppliers(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        suppliers: SupplierRepository,
        directory: SupplierDirectory,
    ): ListSuppliersUseCase = ListSuppliersService(work, access, suppliers, directory)

    @Bean fun inventoryReadSupplier(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        directory: SupplierDirectory,
    ): ReadSupplierUseCase = ReadSupplierService(work, access, directory)

    @Bean fun inventoryCreateSupplier(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        suppliers: SupplierRepository,
        codes: InventoryCodes,
        audit: InventoryAudit,
    ): CreateSupplierUseCase = CreateSupplierService(work, access, suppliers, codes, audit)

    @Bean fun inventoryUpdateSupplier(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        suppliers: SupplierRepository,
        directory: SupplierDirectory,
        audit: InventoryAudit,
    ): UpdateSupplierUseCase = UpdateSupplierService(work, access, suppliers, directory, audit)

    @Bean fun inventoryListItems(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        items: CatalogItemRepository,
    ): ListItemsUseCase = ListItemsService(work, access, items)

    @Bean fun inventoryReadItem(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        items: CatalogItemRepository,
    ): ReadItemUseCase = ReadItemService(work, access, items)

    @Bean fun inventoryCreateItem(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        items: CatalogItemRepository,
        codes: InventoryCodes,
        audit: InventoryAudit,
    ): CreateItemUseCase = CreateItemService(work, access, items, codes, audit)

    @Bean fun inventoryUpdateItem(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        items: CatalogItemRepository,
        audit: InventoryAudit,
    ): UpdateItemUseCase = UpdateItemService(work, access, items, audit)

    @Bean fun inventoryListInternalItems(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        items: InternalItemRepository,
    ): ListInternalItemsUseCase = ListInternalItemsService(work, access, items)

    @Bean fun inventoryReadInternalItem(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        items: InternalItemRepository,
    ): ReadInternalItemUseCase = ReadInternalItemService(work, access, items)

    @Bean fun inventoryCreateInternalItem(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        items: InternalItemRepository,
        codes: InventoryCodes,
        audit: InventoryAudit,
    ): CreateInternalItemUseCase = CreateInternalItemService(work, access, items, codes, audit)

    @Bean fun inventoryUpdateInternalItem(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        items: InternalItemRepository,
        audit: InventoryAudit,
    ): UpdateInternalItemUseCase = UpdateInternalItemService(work, access, items, audit)

    @Bean fun inventoryListDocuments(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        documents: InventoryDocumentRepository,
    ): ListDocumentsUseCase = ListDocumentsService(work, access, documents)

    @Bean fun inventoryReadDocument(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        documents: InventoryDocumentRepository,
    ): ReadDocumentUseCase = ReadDocumentService(work, access, documents)

    @Bean fun inventoryCreateDocument(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        documents: InventoryDocumentRepository,
        drafting: DocumentDrafting,
        codes: InventoryCodes,
        audit: InventoryAudit,
    ): CreateDocumentUseCase = CreateDocumentService(work, access, documents, drafting, codes, audit)

    @Bean fun inventoryUpdateDocument(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        documents: InventoryDocumentRepository,
        drafting: DocumentDrafting,
        audit: InventoryAudit,
    ): UpdateDocumentUseCase = UpdateDocumentService(work, access, documents, drafting, audit)

    @Bean fun inventoryPostDocument(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        documents: InventoryDocumentRepository,
        stock: StockKeeper,
        directory: SupplierDirectory,
        payables: InventoryPayables,
        supplierPayments: InventorySupplierPayments,
        audit: InventoryAudit,
    ): PostDocumentUseCase = PostDocumentService(work, access, documents, stock, directory, payables, supplierPayments, audit)

    @Bean fun inventoryVoidDocument(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        documents: InventoryDocumentRepository,
        movements: StockMovementRepository,
        stock: StockKeeper,
        payables: InventoryPayables,
        supplierPayments: InventorySupplierPayments,
        audit: InventoryAudit,
    ): VoidDocumentUseCase = VoidDocumentService(work, access, documents, movements, stock, payables, supplierPayments, audit)

    @Bean fun inventoryListMovements(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        movements: StockMovementRepository,
    ): ListMovementsUseCase = ListMovementsService(work, access, movements)

    @Bean fun inventoryListServiceOrders(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        orders: ServiceOrderRepository,
        views: ServiceOrderViews,
    ): ListServiceOrdersUseCase = ListServiceOrdersService(work, access, orders, views)

    @Bean fun inventoryReadServiceOrder(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        orders: ServiceOrderRepository,
        views: ServiceOrderViews,
    ): ReadServiceOrderUseCase = ReadServiceOrderService(work, access, orders, views)

    @Bean fun inventoryCreateServiceOrder(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        orders: ServiceOrderRepository,
        journal: ServiceSaleJournal,
        desk: ServiceOrderDesk,
        codes: InventoryCodes,
        idempotency: ServiceOrderIdempotency,
        views: ServiceOrderViews,
        vat: InventoryVatRates,
        audit: InventoryAudit,
    ): CreateServiceOrderUseCase = CreateServiceOrderService(work, access, orders, journal, desk, codes, idempotency, views, vat, audit)

    @Bean fun inventoryUpdateServiceOrder(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        book: ServiceOrderBook,
        desk: ServiceOrderDesk,
        views: ServiceOrderViews,
        audit: InventoryAudit,
    ): UpdateServiceOrderUseCase = UpdateServiceOrderService(work, access, book, desk, views, audit)

    @Bean fun inventoryChangeServiceOrderStatus(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        book: ServiceOrderBook,
        desk: ServiceOrderDesk,
        idempotency: ServiceOrderIdempotency,
        views: ServiceOrderViews,
        audit: InventoryAudit,
    ): ChangeServiceOrderStatusUseCase = ChangeServiceOrderStatusService(work, access, book, desk, idempotency, views, audit)

    @Bean fun inventoryCancelServiceOrder(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        book: ServiceOrderBook,
        desk: ServiceOrderDesk,
        tasks: InventoryTasks,
        views: ServiceOrderViews,
        audit: InventoryAudit,
    ): CancelServiceOrderUseCase = CancelServiceOrderService(work, access, book, desk, tasks, views, audit)

    @Bean fun inventoryListGuestItems(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        items: CatalogItemRepository,
        vat: InventoryVatRates,
    ): ListGuestItemsUseCase = ListGuestItemsService(work, access, items, vat)

    @Bean fun inventoryListGuestOrders(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        orders: ServiceOrderRepository,
    ): ListGuestOrdersUseCase = ListGuestOrdersService(work, access, orders)

    @Bean fun inventoryPreviewGuestOrder(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        desk: ServiceOrderDesk,
        vat: InventoryVatRates,
    ): PreviewGuestOrderUseCase = PreviewGuestOrderService(work, access, desk, vat)

    @Bean fun inventoryPreviewServiceOrder(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        desk: ServiceOrderDesk,
        vat: InventoryVatRates,
    ): PreviewServiceOrderUseCase = PreviewServiceOrderService(work, access, desk, vat)

    @Bean fun inventoryPlaceGuestOrder(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        orders: ServiceOrderRepository,
        desk: ServiceOrderDesk,
        codes: InventoryCodes,
        tasks: InventoryTasks,
        locks: InventoryLocks,
        vat: InventoryVatRates,
        audit: InventoryAudit,
    ): PlaceGuestOrderUseCase = PlaceGuestOrderService(work, access, orders, desk, codes, tasks, locks, vat, audit)

    @Bean fun inventoryDeliverGuestOrder(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        orders: ServiceOrderRepository,
        book: ServiceOrderBook,
        desk: ServiceOrderDesk,
        audit: InventoryAudit,
    ): DeliverGuestOrderUseCase = DeliverGuestOrderService(work, access, orders, book, desk, audit)

    @Bean fun pendingGuestCash(
        orders: ServiceOrderRepository,
        bookings: InventoryBookings,
        stays: InventoryGuestStays,
        names: InventoryStaffNames,
    ) = PendingGuestCash(orders, bookings, stays, names)

    @Bean fun inventoryListPendingGuestCash(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        pending: PendingGuestCash,
    ): ListPendingGuestCashUseCase = ListPendingGuestCashService(work, access, pending)

    @Bean fun inventoryReadPendingGuestCash(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        pending: PendingGuestCash,
    ): ReadPendingGuestCashUseCase = ReadPendingGuestCashService(work, access, pending)

    @Bean fun inventoryReadOpenBookingOrders(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        orders: ServiceOrderRepository,
    ): ReadOpenBookingOrdersUseCase = ReadOpenBookingOrdersService(work, access, orders)

    @Bean fun inventoryReceiveGuestCash(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        book: ServiceOrderBook,
        payments: InventoryPayments,
        views: ServiceOrderViews,
        audit: InventoryAudit,
    ): ReceiveGuestCashUseCase = ReceiveGuestCashService(work, access, book, payments, views, audit)

    @Bean fun inventoryCancelGuestOrder(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        orders: ServiceOrderRepository,
        book: ServiceOrderBook,
        desk: ServiceOrderDesk,
        audit: InventoryAudit,
    ): CancelGuestOrderUseCase = CancelGuestOrderService(work, access, orders, book, desk, audit)

    @Bean fun inventoryReadStockFacts(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        facts: InventoryFactsReader,
    ): ReadStockFactsUseCase = ReadStockFactsService(work, access, facts)

    @Bean fun inventoryReadServiceSalesFacts(
        work: InventoryUnitOfWork,
        access: InventoryAccess,
        facts: InventoryFactsReader,
    ): ReadServiceSalesFactsUseCase = ReadServiceSalesFactsService(work, access, facts)
}
