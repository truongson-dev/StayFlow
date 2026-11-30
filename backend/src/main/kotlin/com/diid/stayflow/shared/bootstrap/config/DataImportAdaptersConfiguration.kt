package com.diid.stayflow.shared.bootstrap.config

import com.diid.stayflow.authentication.application.port.inbound.ReadCurrentIdentityUseCase
import com.diid.stayflow.authorization.application.port.inbound.AuthorizeActionUseCase
import com.diid.stayflow.dataimport.adapter.outbound.crosscontext.AuthenticationImportIdentityAdapter
import com.diid.stayflow.dataimport.adapter.outbound.crosscontext.AuthorizationImportAdapter
import com.diid.stayflow.dataimport.adapter.outbound.crosscontext.InventoryImportAdapter
import com.diid.stayflow.dataimport.adapter.outbound.crosscontext.PricingImportAdapter
import com.diid.stayflow.dataimport.adapter.outbound.crosscontext.PropertyImportAccommodationsAdapter
import com.diid.stayflow.dataimport.adapter.outbound.crosscontext.PropertyImportAdapter
import com.diid.stayflow.dataimport.application.port.outbound.ImportAccommodations
import com.diid.stayflow.dataimport.application.port.outbound.ImportAuthorization
import com.diid.stayflow.dataimport.application.port.outbound.ImportCatalog
import com.diid.stayflow.dataimport.application.port.outbound.ImportIdentity
import com.diid.stayflow.dataimport.application.port.outbound.ImportInventory
import com.diid.stayflow.dataimport.application.port.outbound.ImportRates
import com.diid.stayflow.inventory.application.port.inbound.CreateItemUseCase
import com.diid.stayflow.inventory.application.port.inbound.CreateSupplierUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListItemsUseCase
import com.diid.stayflow.inventory.application.port.inbound.ListSuppliersUseCase
import com.diid.stayflow.inventory.application.port.inbound.UpdateItemUseCase
import com.diid.stayflow.inventory.application.port.inbound.UpdateSupplierUseCase
import com.diid.stayflow.pricing.application.port.inbound.ListRoomTypeRatesUseCase
import com.diid.stayflow.pricing.application.port.inbound.UpdateRoomTypeRateUseCase
import com.diid.stayflow.property.application.port.inbound.ListCatalogUseCase
import com.diid.stayflow.property.application.port.inbound.ReadAccommodationPmsModeUseCase
import com.diid.stayflow.property.application.port.inbound.UpsertFloorUseCase
import com.diid.stayflow.property.application.port.inbound.UpsertRoomTypeUseCase
import com.diid.stayflow.property.application.port.inbound.UpsertRoomUseCase
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class DataImportAdaptersConfiguration {
    @Bean fun importIdentity(identities: ReadCurrentIdentityUseCase): ImportIdentity = AuthenticationImportIdentityAdapter(identities)

    @Bean fun importAuthorization(authorize: AuthorizeActionUseCase): ImportAuthorization = AuthorizationImportAdapter(authorize)

    @Bean fun importAccommodations(modes: ReadAccommodationPmsModeUseCase): ImportAccommodations =
        PropertyImportAccommodationsAdapter(
            modes,
        )

    @Bean fun importCatalog(
        catalog: ListCatalogUseCase,
        floors: UpsertFloorUseCase,
        roomTypes: UpsertRoomTypeUseCase,
        rooms: UpsertRoomUseCase,
    ): ImportCatalog = PropertyImportAdapter(catalog, floors, roomTypes, rooms)

    @Bean fun importRates(
        identity: ImportIdentity,
        list: ListRoomTypeRatesUseCase,
        update: UpdateRoomTypeRateUseCase,
    ): ImportRates = PricingImportAdapter(identity, list, update)

    @Bean fun importInventory(
        listItems: ListItemsUseCase,
        createItem: CreateItemUseCase,
        updateItem: UpdateItemUseCase,
        listSuppliers: ListSuppliersUseCase,
        createSupplier: CreateSupplierUseCase,
        updateSupplier: UpdateSupplierUseCase,
    ): ImportInventory = InventoryImportAdapter(listItems, createItem, updateItem, listSuppliers, createSupplier, updateSupplier)
}
