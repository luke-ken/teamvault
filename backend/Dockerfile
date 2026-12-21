# Build stage: JDK 21 and the Maven wrapper, so the Maven version is the one pinned in
# .mvn/wrapper/maven-wrapper.properties.
FROM eclipse-temurin:21.0.13.1_2-jdk AS build
WORKDIR /build

# Dependency layer. Only the files that decide what is downloaded are copied first, so a
# change in src/ reuses this layer. go-offline misses a few plugin dependencies; the
# package step below fetches the rest.
COPY mvnw pom.xml ./
COPY .mvn .mvn
RUN ./mvnw -B -ntp dependency:go-offline

# No tests here: they need a Docker daemon (Testcontainers), and the pipeline runs them
# before it builds this image. The format check still runs in the validate phase.
COPY src src
RUN ./mvnw -B -ntp -DskipTests package

# Split the jar into Boot's four layers, most stable first.
RUN java -Djarmode=tools -jar target/*.jar extract --layers \
    --application-filename app.jar --destination extracted

# Runtime stage: JRE only, no Maven, no source.
FROM eclipse-temurin:21.0.13.1_2-jre

# A fixed numeric id, so a volume keeps its owner across image rebuilds. The blob
# directory is created here: a named volume mounted on it starts with this owner.
RUN groupadd --system --gid 10001 teamvault \
    && useradd --system --uid 10001 --gid 10001 --no-create-home teamvault \
    && mkdir -p /data/blobs \
    && chown 10001:10001 /data/blobs

WORKDIR /app
COPY --from=build /build/extracted/dependencies/ ./
COPY --from=build /build/extracted/spring-boot-loader/ ./
COPY --from=build /build/extracted/snapshot-dependencies/ ./
COPY --from=build /build/extracted/application/ ./

ENV TEAMVAULT_STORAGE_DIR=/data/blobs
VOLUME /data/blobs
USER 10001:10001
EXPOSE 8080

# Readiness, not liveness: the container counts as healthy once it accepts traffic.
HEALTHCHECK --interval=10s --timeout=3s --start-period=40s --retries=3 \
    CMD curl --fail --silent --output /dev/null http://localhost:8080/actuator/health/readiness || exit 1

ENTRYPOINT ["java", "-jar", "app.jar"]