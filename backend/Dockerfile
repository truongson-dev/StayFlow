# syntax=docker/dockerfile:1
# Production image. CI selects target ci; local builds use the default production target.
FROM maven:3.9.8-eclipse-temurin-21 AS build
WORKDIR /build
ENV MAVEN_OPTS="-Xmx1536m -XX:ActiveProcessorCount=2"
COPY pom.xml ./
COPY src ./src
# Local-build stage only. CI packages the already checked JAR without invoking Maven.
RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp -Dmaven.test.skip=true package

FROM eclipse-temurin:21-jre-jammy AS runtime
# Pick up Ubuntu security fixes published after the base image (OpenSSL CVE-2026-84782 on 0.1.0).
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --uid 10001 --create-home app
WORKDIR /app
# A fresh named volume mounted here inherits this ownership.
RUN mkdir /app/storage && chown app:app /app/storage
USER app
ENV JAVA_TOOL_OPTIONS="-Xms128m -Xmx768m -XX:ActiveProcessorCount=2"
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/backend.jar"]

# CI uses the exact JAR already compiled, tested and scanned by this workflow run.
FROM runtime AS ci
COPY --chown=app:app target/image/backend.jar /app/backend.jar

# Default target preserves the existing local production-image build command.
FROM runtime AS production
COPY --from=build --chown=app:app /build/target/stayflow-0.1.17.jar /app/backend.jar
