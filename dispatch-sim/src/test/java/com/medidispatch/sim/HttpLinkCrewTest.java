package com.medidispatch.sim;

import com.medidispatch.core.domain.Location;
import com.medidispatch.core.domain.ResourceType;
import com.medidispatch.sim.WorldSnapshot.UnitState;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.BooleanSupplier;

import static org.junit.jupiter.api.Assertions.*;

/** The link's trip bookkeeping around a backup, against a small stand-in for the service. */
class HttpLinkCrewTest {

    private static final Location BASE = new Location(12.93, 77.62);

    private final BlockingQueue<String> pictures = new LinkedBlockingQueue<>();
    private final List<String> requests = new CopyOnWriteArrayList<>();
    private final AtomicLong nanos = new AtomicLong();
    private final ScaledClock clock = new ScaledClock(Instant.parse("2026-01-05T08:00:00Z"), 1, () -> nanos.get());

    private HttpServer server;
    private ExecutorService serverThreads;
    private HttpLink link;
    private LiveUnit unit;

    @BeforeEach
    void startService() throws IOException {
        server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
        serverThreads = Executors.newCachedThreadPool();
        server.setExecutor(serverThreads);
        server.createContext("/api/live", exchange -> feed(exchange));
        server.createContext("/api/trips/t1", exchange -> answer(exchange,
                "{\"status\":\"CANCELLED\",\"role\":\"BACKUP\"}"));
        server.createContext("/api/trips/t1/arrive", exchange -> answer(exchange,
                "{\"status\":\"ARRIVED\",\"role\":\"PRIMARY\"}"));
        server.createContext("/api/trips/t1/complete", exchange -> answer(exchange, "{}"));
        server.createContext("/api/units/n1", exchange -> answer(exchange, "{\"status\":\"OFFLINE\"}"));
        server.start();

        link = new HttpLink(new ServiceClient(URI.create("http://localhost:" + server.getAddress().getPort())), clock);
        unit = new LiveUnit(new SimulatedUnit("n1", ResourceType.NURSE, BASE, BASE), clock, link, new Random(1),
                LiveConfig.bangalore());
        link.connect(Map.of(), Map.of("n1", unit),
                new BangaloreCity.Plan(List.of(), List.of(), List.of(), Map.of(), Map.of()), new Random(1));
        link.start();
    }

    @AfterEach
    void stopService() {
        link.stop();
        server.stop(0);
        serverThreads.shutdownNow();
    }

    @Test
    void aBackupThatArrivesFirstFinishesTheJobAsTheMainCrew() {
        pictures.add(picture("BACKUP"));
        waitUntil(() -> link.tripsSeen() == 1);

        link.arrived("t1");                                   // the answer says this crew is now the main one
        waitUntil(() -> requests.contains("/api/trips/t1/arrive"));

        waitUntil(() -> {
            nanos.addAndGet(Duration.ofMinutes(1).toNanos());  // until the time on scene is up
            return requests.contains("/api/trips/t1/complete");
        });
    }

    @Test
    void aCrewStoodDownAndTakenOfflineIsRepairedLikeAFailedOne() {
        pictures.add(picture("BACKUP"));
        waitUntil(() -> link.tripsSeen() == 1);
        pictures.add("{\"openCases\":[],\"activeTrips\":[]}");

        waitUntil(() -> {
            unit.run();
            return unit.view().state() == UnitState.OFFLINE;
        });
        waitUntil(() -> {
            nanos.addAndGet(Duration.ofMinutes(1).toNanos());  // until the repair is done
            unit.run();
            return requests.contains("/api/units/n1/back-in-service");
        });
    }

    private static String picture(String role) {
        return "{\"openCases\":[{\"id\":\"c1\",\"patientId\":\"p1\",\"latitude\":12.94,\"longitude\":77.62}],"
                + "\"activeTrips\":[{\"id\":\"t1\",\"unitId\":\"n1\",\"caseId\":\"c1\",\"role\":\"" + role + "\"}]}";
    }

    // the live feed: each queued picture becomes one server-sent event
    private void feed(HttpExchange exchange) throws IOException {
        exchange.sendResponseHeaders(200, 0);
        try (OutputStream out = exchange.getResponseBody()) {
            while (true) {
                out.write(("data:" + pictures.take() + "\n\n").getBytes(StandardCharsets.UTF_8));
                out.flush();
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    // anything not listed above (such as the route) is answered 404 and the unit drives straight
    private void answer(HttpExchange exchange, String body) throws IOException {
        requests.add(exchange.getRequestURI().getPath());
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.sendResponseHeaders(200, bytes.length);
        try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
        }
    }

    private static void waitUntil(BooleanSupplier condition) {
        long deadline = System.nanoTime() + Duration.ofSeconds(8).toNanos();
        while (!condition.getAsBoolean()) {
            if (System.nanoTime() > deadline) {
                fail("condition not reached within 8 seconds");
            }
            try {
                Thread.sleep(20);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                fail("interrupted while waiting");
            }
        }
    }
}
