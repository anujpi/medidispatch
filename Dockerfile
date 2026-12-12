# The Java side of the stack, built inside Docker so nothing but Docker is needed on the machine.
# One build stage compiles every module the service and the simulator need; two small final stages each keep only
# what they run. docker-compose.yml picks the stage with "target:".
#
#   docker build --target service -t medidispatch-service .
#   docker build --target sim     -t medidispatch-sim .

# --- build: Maven and a full JDK, thrown away afterwards ---
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY . .
# The cache mount keeps downloaded libraries between builds (only the first build downloads them).
# install (not package), so the second command can find dispatch-core in the local repository.
# -Dmaven.test.skip=true: the tests need Docker themselves (Testcontainers); they run on the laptop, not here.
RUN --mount=type=cache,target=/root/.m2 \
    mvn -q -B -pl dispatch-service,dispatch-sim -am install -Dmaven.test.skip=true \
 && mvn -q -B -pl dispatch-sim dependency:copy-dependencies -DincludeScope=runtime -DoutputDirectory=/out/sim-lib \
 && cp dispatch-sim/target/dispatch-sim-1.0-SNAPSHOT.jar /out/sim-lib/

# --- service: only a Java runtime and the one Spring Boot jar (all libraries are inside it) ---
FROM eclipse-temurin:21-jre AS service
WORKDIR /app
COPY --from=build /src/dispatch-service/target/dispatch-service-1.0-SNAPSHOT.jar app.jar
# The road graph is not baked in (16 MB, rebuilt from OpenStreetMap): compose mounts ./data at /app/data. Without it
# the service runs on straight lines and says so at startup.
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]

# --- sim: the Bangalore city driving the service over HTTP (a plain jar plus its libraries) ---
FROM eclipse-temurin:21-jre AS sim
WORKDIR /app
COPY --from=build /out/sim-lib lib/
ENTRYPOINT ["java", "-cp", "lib/*", "com.medidispatch.sim.HttpSimulatorMain"]
