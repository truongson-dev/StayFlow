package com.diid.stayflow.dataimport.infrastructure.config

import com.diid.stayflow.dataimport.adapter.outbound.ai.JevImportColumnModel
import com.diid.stayflow.dataimport.adapter.outbound.transaction.SpringImportUnitOfWork
import com.diid.stayflow.dataimport.adapter.outbound.xlsx.PoiImportTemplateWriter
import com.diid.stayflow.dataimport.adapter.outbound.xlsx.PoiImportWorkbookReader
import com.diid.stayflow.dataimport.application.port.inbound.ApplyImportUseCase
import com.diid.stayflow.dataimport.application.port.inbound.DownloadImportTemplateUseCase
import com.diid.stayflow.dataimport.application.port.inbound.DownloadReadFileUseCase
import com.diid.stayflow.dataimport.application.port.inbound.PreviewImportUseCase
import com.diid.stayflow.dataimport.application.port.outbound.ImportAccommodations
import com.diid.stayflow.dataimport.application.port.outbound.ImportAuthorization
import com.diid.stayflow.dataimport.application.port.outbound.ImportCatalog
import com.diid.stayflow.dataimport.application.port.outbound.ImportColumnUnderstanding
import com.diid.stayflow.dataimport.application.port.outbound.ImportIdentity
import com.diid.stayflow.dataimport.application.port.outbound.ImportInventory
import com.diid.stayflow.dataimport.application.port.outbound.ImportRates
import com.diid.stayflow.dataimport.application.port.outbound.ImportTemplateWriter
import com.diid.stayflow.dataimport.application.port.outbound.ImportUnitOfWork
import com.diid.stayflow.dataimport.application.port.outbound.ImportWorkbookReader
import com.diid.stayflow.dataimport.application.service.ApplyImportService
import com.diid.stayflow.dataimport.application.service.DownloadImportTemplateService
import com.diid.stayflow.dataimport.application.service.DownloadReadFileService
import com.diid.stayflow.dataimport.application.service.ImportAccess
import com.diid.stayflow.dataimport.application.service.ImportRunner
import com.diid.stayflow.dataimport.application.service.PreviewImportService
import com.diid.stayflow.shared.infrastructure.openrouter.OpenRouterSystemOne
import jakarta.persistence.EntityManager
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.transaction.PlatformTransactionManager

@Configuration(proxyBeanMethods = false)
class DataImportBeans {
    @Bean fun importUnitOfWork(
        manager: PlatformTransactionManager,
        entityManager: EntityManager,
    ): ImportUnitOfWork = SpringImportUnitOfWork(manager, entityManager)

    @Bean fun importWorkbookReader(): ImportWorkbookReader = PoiImportWorkbookReader()

    @Bean fun importTemplateWriter(): ImportTemplateWriter = PoiImportTemplateWriter()

    /** The provider client exists only when chatbot or PMS navigation is on; without it the file cannot be understood. */
    @Bean fun importColumnUnderstanding(
        client: ObjectProvider<OpenRouterSystemOne>,
        @Value("\${stayflow.pmsautomation.jev-model:jev-latest}") model: String,
    ): ImportColumnUnderstanding = JevImportColumnModel(client.getIfAvailable(), model)

    @Bean fun importAccess(
        identity: ImportIdentity,
        authorization: ImportAuthorization,
        accommodations: ImportAccommodations,
    ) = ImportAccess(identity, authorization, accommodations)

    @Bean fun importRunner(
        catalog: ImportCatalog,
        rates: ImportRates,
        inventory: ImportInventory,
    ) = ImportRunner(catalog, rates, inventory)

    @Bean fun downloadImportTemplate(
        access: ImportAccess,
        runner: ImportRunner,
        work: ImportUnitOfWork,
        writer: ImportTemplateWriter,
    ): DownloadImportTemplateUseCase = DownloadImportTemplateService(access, runner, work, writer)

    @Bean fun previewImport(
        access: ImportAccess,
        reader: ImportWorkbookReader,
        understanding: ImportColumnUnderstanding,
        runner: ImportRunner,
        work: ImportUnitOfWork,
    ): PreviewImportUseCase = PreviewImportService(access, reader, understanding, runner, work)

    @Bean fun applyImport(
        access: ImportAccess,
        runner: ImportRunner,
        work: ImportUnitOfWork,
    ): ApplyImportUseCase = ApplyImportService(access, runner, work)

    @Bean fun downloadReadFile(
        access: ImportAccess,
        runner: ImportRunner,
        work: ImportUnitOfWork,
        writer: ImportTemplateWriter,
    ): DownloadReadFileUseCase = DownloadReadFileService(access, runner, work, writer)
}
