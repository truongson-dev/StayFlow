package com.diid.stayflow.architecture

import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.core.importer.ImportOption
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import org.springframework.scheduling.annotation.EnableScheduling

@Tag("architecture")
class ArchitectureTest {
    @Test
    fun `domain and application remain framework independent`() {
        noClasses()
            .that()
            .resideInAnyPackage("..domain..", "..application..")
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage(
                "org.springframework..",
                "jakarta..",
                "javax.persistence..",
                "com.fasterxml.jackson..",
                "org.hibernate..",
            ).check(classes)
    }

    @Test
    fun `runtime does not create virtual threads while targeting JDK 21`() {
        noClasses().should().callMethod(java.util.concurrent.Executors::class.java, "newVirtualThreadPerTaskExecutor").check(classes)
        noClasses().should().callMethod(Thread::class.java, "ofVirtual").check(classes)
        noClasses().should().callMethod(Thread::class.java, "startVirtualThread", Runnable::class.java).check(classes)
        noClasses()
            .should()
            .dependOnClassesThat()
            .haveFullyQualifiedName("java.lang.Thread\$Builder\$OfVirtual")
            .check(classes)
    }

    @Test
    fun `dependencies point inward`() {
        noClasses()
            .that()
            .resideInAPackage("..domain..")
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage("..application..", "..adapter..", "..infrastructure..")
            .check(classes)
        noClasses()
            .that()
            .resideInAPackage("..application..")
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage("..adapter..", "..infrastructure..")
            .check(classes)
    }

    @Test
    fun `only the bootstrap enables scheduling`() {
        noClasses()
            .that()
            .resideOutsideOfPackage("$ROOT.shared.bootstrap..")
            .should()
            .beAnnotatedWith(EnableScheduling::class.java)
            .check(classes)
    }

    @Test
    fun `inbound adapters do not access repositories or concrete implementations`() {
        // Local actor-reader and streaming-sink port contracts are legitimate
        // boundary dependencies; concrete adapters and repositories are not.
        noClasses()
            .that()
            .resideInAPackage("..adapter.inbound..")
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage(
                "..application.service..",
                "..domain.port.outbound..",
                "..adapter.outbound..",
            ).check(classes)
    }

    @Test
    fun `cross context dependencies use consumer adapters and public contracts`() {
        val violations =
            classes
                .flatMap { source ->
                    source.directDependenciesFromSelf
                        .filter { dependency ->
                            val origin = dependency.originClass.packageName
                            val target = dependency.targetClass.packageName
                            if (!target.startsWith("$ROOT.") || origin.startsWith("$ROOT.shared.bootstrap.")) {
                                false
                            } else if (context(origin) == context(target)) {
                                false
                            } else if (technicalShared.any { target == it || target.startsWith("$it.") }) {
                                // Provider-only implementation sharing (OpenRouter, mail delivery) is allowed at the technical boundary.
                                !(origin.contains(".adapter.outbound.") || origin.endsWith(".infrastructure.config"))
                            } else {
                                val consumerAdapter = origin.contains(".adapter.outbound.crosscontext")
                                val publicContract =
                                    listOf(
                                        ".application.port.inbound",
                                        ".application.command",
                                        ".application.query",
                                        ".application.result",
                                    ).any { target == "$ROOT.${context(target)}$it" || target.startsWith("$ROOT.${context(target)}$it.") }
                                !consumerAdapter || !publicContract
                            }
                        }.map { it.description }
                }.sorted()
        assertTrue(violations.isEmpty(), violations.joinToString("\n"))
    }

    @Test
    fun `shared technical implementations never depend on business contexts or bootstrap`() {
        val violations =
            technicalShared.flatMap { shared ->
                classes
                    .filter { it.packageName == shared || it.packageName.startsWith("$shared.") }
                    .flatMap { it.directDependenciesFromSelf }
                    .filter {
                        it.targetClass.packageName.startsWith("$ROOT.") &&
                            it.targetClass.packageName != shared &&
                            !it.targetClass.packageName.startsWith("$shared.")
                    }
            }
        assertTrue(violations.isEmpty(), violations.joinToString("\n"))
    }

    companion object {
        private const val ROOT = "com.diid.stayflow"
        private val technicalShared =
            listOf(
                "$ROOT.shared.infrastructure.openrouter",
                "$ROOT.shared.infrastructure.mail",
                "$ROOT.shared.infrastructure.metrics",
            )
        private val classes =
            ClassFileImporter()
                .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
                .importPackages(ROOT)
                .also { check(it.iterator().hasNext()) { "No production classes imported" } }

        private fun context(packageName: String): String = packageName.removePrefix("$ROOT.").substringBefore('.')
    }
}
