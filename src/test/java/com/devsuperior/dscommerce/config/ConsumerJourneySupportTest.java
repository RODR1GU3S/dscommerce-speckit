package com.devsuperior.dscommerce.config;

import com.devsuperior.dscommerce.ConsumerJourneyTestApplication;
import com.devsuperior.dscommerce.config.ConsumerJourneyTestConfig.Observation;
import com.devsuperior.dscommerce.config.ConsumerJourneyTestConfig.PasswordObserver;
import com.devsuperior.dscommerce.config.ConsumerJourneyTestConfig.Receipt;
import com.devsuperior.dscommerce.entities.UserRole;
import com.devsuperior.dscommerce.fixtures.ConsumerJourneyFixture;
import com.devsuperior.dscommerce.fixtures.ConsumerJourneyFixture.Account;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.web.servlet.context.ServletWebServerApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.security.SecureRandom;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.time.Duration;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ConsumerJourneySupportTest {
    private static final Duration WAIT = Duration.ofSeconds(10);
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String FRAME = "CONSUMER010 ";

    @ParameterizedTest(name = "JH01 [{index}]")
    @ValueSource(strings = {"", "/api"})
    void realLoginUsesTheObservedRequestAndPreservesAuthentication(String path) throws Exception {
        runJvm("JH01", path);
    }

    private static void realLogin(String path) throws Exception {
        try (var backend = Backend.start(path, 0, "PT15M");
             var client = HttpClient.newHttpClient()) {
            String correct = password(Account.A, "plain");
            try (var exact = arm(backend.observer(), correct)) {
                assertTrue(login(client, backend, Account.A.loginName(), correct) == 200, "JH01-real-success");
                assertReceipt(exact.awaitReceipt(WAIT), exact.requestId(), true, "JH01-exact");
                assertCleared(exact, "JH01-exact");
                try (var wrong = arm(backend.observer(), correct)) {
                    String incorrect = UUID.randomUUID().toString();
                    assertTrue(login(client, backend, Account.A.loginName(), incorrect) == 401, "JH01-real-refusal");
                    assertReceipt(wrong.awaitReceipt(WAIT), wrong.requestId(), false, "JH01-different");
                    assertCleared(wrong, "JH01-different");
                    assertFalse(exact.receipt().validFor(wrong.requestId()), "JH01-reused-receipt");
                    assertFalse(wrong.receipt().validFor(exact.requestId()), "JH01-cross-request");
                }
            }
        }
    }

    @ParameterizedTest(name = "JH02 [{index}]")
    @ValueSource(strings = {"", "/api"})
    void comparesCompleteUtf16AtTheRealLoginBoundary(String path) throws Exception {
        runJvm("JH02", path);
    }

    private static void completeUtf16(String path) throws Exception {
        String prefix = UUID.randomUUID().toString().substring(0, 12);
        String suffix = "Z\uD83D\uDE00";
        var pairs = List.of(
                new Vector("initial-exact", "\0" + prefix + suffix, "\0" + prefix + suffix, true),
                new Vector("initial-removed", "\0" + prefix + suffix, prefix + suffix, false),
                new Vector("initial-replaced", "\0" + prefix + suffix, "x" + prefix + suffix, false),
                new Vector("internal-exact", prefix + "\0" + suffix, prefix + "\0" + suffix, true),
                new Vector("internal-truncated", prefix + "\0" + suffix, prefix, false),
                new Vector("internal-replaced", prefix + "\0" + suffix, prefix + "x" + suffix, false),
                new Vector("internal-suffix", prefix + "\0" + suffix, prefix + "\0Y\uD83D\uDE00", false),
                new Vector("final-exact", prefix + suffix + "\0", prefix + suffix + "\0", true),
                new Vector("final-truncated", prefix + suffix + "\0", prefix + suffix, false),
                new Vector("final-replaced", prefix + suffix + "\0", prefix + suffix + "x", false),
                new Vector("surrogate-unit", prefix + suffix, prefix + "Z\uD83D\uDE01", false),
                new Vector("literal", prefix + "\\u0000", prefix + "\\u0000", true),
                new Vector("literal-versus-control", prefix + "\\u0000", prefix + "\0", false));
        try (var backend = Backend.start(path, 0, "PT2S"); var client = HttpClient.newHttpClient()) {
            String missingAccount = "absent-" + UUID.randomUUID();
            for (var vector : pairs) {
                try (var observation = arm(backend.observer(), vector.reference())) {
                    assertTrue(login(client, backend, missingAccount, vector.sent()) == 401, vector.id() + "-real-refusal");
                    assertReceipt(observation.awaitReceipt(WAIT), observation.requestId(), vector.exact(), vector.id());
                    assertCleared(observation, vector.id());
                }
            }
            for (String variant : List.of("literal", "nul-first", "nul-middle", "nul-last", "escaped")) {
                String correct = password(Account.A, variant);
                backend.replacePassword(correct);
                try (var observation = arm(backend.observer(), correct)) {
                    assertTrue(login(client, backend, Account.A.loginName(), correct) == 200, variant + "-real-success");
                    assertReceipt(observation.awaitReceipt(WAIT), observation.requestId(), true, variant);
                    assertCleared(observation, variant);
                }
            }
        }
    }

    @ParameterizedTest(name = "JH03 [{index}]")
    @ValueSource(strings = {"", "/api"})
    void absentMalformedAndFailedLoginReleaseObservation(String path) throws Exception {
        runJvm("JH03", path);
    }

    private static void cleanup(String path) throws Exception {
        try (var backend = Backend.start(path, 0, "PT15M"); var client = HttpClient.newHttpClient()) {
            var observer = backend.observer();
            String correct = password(Account.A, "plain");
            try (var expired = arm(observer, correct)) {
                assertInvalid(expired.awaitReceipt(Duration.ZERO), expired.requestId(), "JH03-absent");
                assertCleared(expired, "JH03-absent");
                assertTrue(login(client, backend, Account.A.loginName(), correct) == 200, "JH03-late-real-login");
                assertInvalid(expired.receipt(), expired.requestId(), "JH03-terminal");
                try (var next = arm(observer, correct)) {
                    assertInvalid(expired.awaitReceipt(Duration.ZERO), expired.requestId(), "JH03-old-wait");
                    assertFreshLogin(client, backend, expired, next, correct, "JH03-after-old-wait");
                }
                try (var malformed = arm(observer, correct)) {
                    assertTrue(post(client, backend, "{") == 400, "JH03-malformed-http");
                    assertInvalid(completedReceipt(observer, malformed, "JH03-malformed"),
                            malformed.requestId(), "JH03-no-deserialized-body");
                }
            }
            try (var failed = arm(observer, correct)) {
                backend.loginReads(false);
                try {
                    assertTrue(login(client, backend, Account.A.loginName(), correct) == 500, "JH03-real-processing-failure");
                    assertReceipt(completedReceipt(observer, failed, "JH03-processing-failure"),
                            failed.requestId(), true, "JH03-capture-before-failure");
                } finally {
                    backend.loginReads(true);
                }
                try (var next = arm(observer, correct)) {
                    assertFreshLogin(client, backend, failed, next, correct, "JH03-recovered");
                }
            }
        }
    }

    @Test
    void wrongPointAndInFlightExpirationCannotPublish() throws Exception {
        runJvm("JH04", "");
    }

    private static void wrongPointAndInFlightExpiration(String path) throws Exception {
        try (var backend = Backend.start(path, 0, "PT15M"); var client = HttpClient.newHttpClient()) {
            var observer = backend.observer();
            String canary = password(Account.A, "plain");
            // Negative control: exercise an impossible MVC ordering without installing
            // a replacement authentication service or weakening the real HTTP probes.
            try (var wrongPoint = arm(observer, canary)) {
                assertTrue(invoke(observer, "beginRequest", new Class<?>[0]) == wrongPoint, "JH04-claim");
                invoke(observer, "beforeVerification", new Class<?>[]{Observation.class, String.class}, wrongPoint, canary);
                invoke(observer, "afterDeserialization", new Class<?>[]{Observation.class, String.class}, wrongPoint, canary);
                invoke(observer, "finishRequest", new Class<?>[]{Observation.class, boolean.class}, wrongPoint, true);
                assertInvalid(completedReceipt(observer, wrongPoint, "JH04-wrong-point"),
                        wrongPoint.requestId(), "JH04-wrong-point");
            }
            try (var active = arm(observer, canary)) {
                assertTrue(invoke(observer, "beginRequest", new Class<?>[0]) == active, "JH04-active");
                invoke(observer, "afterDeserialization", new Class<?>[]{Observation.class, String.class}, active, canary);
                assertInvalid(active.awaitReceipt(Duration.ZERO), active.requestId(), "JH04-active-expiration");
                assertCleared(active, "JH04-active-expiration");
                try (var fresh = arm(observer, canary)) {
                    invoke(observer, "beforeVerification", new Class<?>[]{Observation.class, String.class}, active, canary);
                    invoke(observer, "finishRequest", new Class<?>[]{Observation.class, boolean.class}, active, true);
                    assertInvalid(active.receipt(), active.requestId(), "JH04-late-finish");
                    assertFreshLogin(client, backend, active, fresh, canary, "JH04-after-late-finish");
                }
            }
            try (var failed = arm(observer, canary)) {
                assertTrue(invoke(observer, "beginRequest", new Class<?>[0]) == failed, "JH04-failure-claimed");
                invoke(observer, "afterDeserialization", new Class<?>[]{Observation.class, String.class}, failed, canary);
                invoke(observer, "beforeVerification", new Class<?>[]{Observation.class, String.class}, failed, canary);
                invoke(observer, "finishRequest", new Class<?>[]{Observation.class, boolean.class}, failed, false);
                assertInvalid(completedReceipt(observer, failed, "JH04-filter-failure"),
                        failed.requestId(), "JH04-filter-failure");
                try (var fresh = arm(observer, canary)) {
                    assertFreshLogin(client, backend, failed, fresh, canary, "JH04-after-filter-failure");
                }
            }
            try (var closing = arm(observer, canary)) {
                observer.close();
                assertInvalid(completedReceipt(observer, closing, "JH04-shutdown"), closing.requestId(), "JH04-shutdown");
            }
        }
    }

    @ParameterizedTest(name = "JH05 [{index}]")
    @ValueSource(strings = {"", "/api"})
    void isolatedLauncherExposesFixtureOnlyWithinItsDatabase(String path) throws Exception {
        runJvm("JH05", path);
    }

    private static void isolatedLauncher(String path) throws Exception {
        String discarded;
        long port;
        try (var backend = Backend.start(path, 0, "PT2S"); var other = Backend.start(path, 0, "PT2S");
             var client = HttpClient.newHttpClient()) {
            discarded = backend.database;
            port = backend.context.getWebServer().getPort();
            assertNotEquals(port, other.context.getWebServer().getPort(), "JH05-distinct-ports");
            assertNotEquals(discarded, other.database, "JH05-distinct-databases");
            assertTrue(Duration.parse(backend.context.getEnvironment().getRequiredProperty("security.jwt.ttl"))
                    .equals(Duration.ofSeconds(2)), "JH05-configured-ttl");
            assertRealExpiry(client, backend);
            assertTrue(backend.fixture.filterIds().size() == 5, "JH05-filter-fixtures");
            backend.fixture.removePurchaseProduct(backend.fixture.secondProductId());
            assertTrue(get(client, backend, "/products/" + backend.fixture.secondProductId()) == 404, "JH05-mutation");
            assertTrue(get(client, other, "/products/" + other.fixture.secondProductId()) == 200, "JH05-independent");
            assertFalse(backend.context.getEnvironment().getProperty("spring.h2.console.enabled", Boolean.class, true),
                    "JH05-no-console");
        }
        assertThrows(SQLException.class, () -> {
            try (var ignored = DriverManager.getConnection(discarded + ";IFEXISTS=TRUE", "sa", "")) {
                // A successful connection means the database has outlived its owner.
            }
        }, "JH05-database-discarded");
    }

    /** Browser harness entry point. Private stdio, same test launcher and observer as JH. */
    public static void main(String[] args) {
        if ("--jh".equals(args[0])) {
            childCase(args[1], args[2]);
            return;
        }
        try (var backend = Backend.start(args[0], Integer.parseInt(args[1]), args[2]);
             var input = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8))) {
            String variant = args[3];
            if (!"plain".equals(variant)) {
                backend.replacePassword(password(Account.A, variant));
            }
            try (var control = new Control(backend, variant)) {
                send(backend.identities());
                for (String line; (line = input.readLine()) != null;) {
                    var request = JSON.readTree(line);
                    if ("stop".equals(request.path("command").asText())) break;
                    send(control.handle(request));
                }
            }
        } catch (Exception failure) {
            System.err.println("CONSUMER010_BACKEND_FAILED");
            System.exit(1);
        }
    }

    // The existing fixture reads process environment. Each child owns new
    // transient synthetic credentials, including in ordinary Surefire runs.
    private static void runJvm(String scenario, String path) throws Exception {
        String executable = System.getProperty("os.name").startsWith("Windows") ? "java.exe" : "java";
        String java = Path.of(System.getProperty("java.home"), "bin", executable).toString();
        String cp = System.getProperty("surefire.test.class.path", System.getProperty("java.class.path"));
        var command = new ProcessBuilder(java, "-cp", cp, ConsumerJourneySupportTest.class.getName(), "--jh", scenario, path)
                .redirectError(ProcessBuilder.Redirect.DISCARD);
        var environment = command.environment();
        for (var account : Account.values()) environment.put("CONSUMER010_PASSWORD_" + account.name(), UUID.randomUUID().toString());
        var key = new byte[32];
        new SecureRandom().nextBytes(key);
        try {
            environment.put("JWT_SECRET_BASE64", Base64.getEncoder().encodeToString(key));
            environment.remove("SPRING_PROFILES_ACTIVE");
        } finally {
            Arrays.fill(key, (byte) 0);
        }
        var child = command.start();
        environment.keySet().removeIf(name -> name.startsWith("CONSUMER010_PASSWORD_") || name.equals("JWT_SECRET_BASE64"));
        try (var output = child.inputReader(StandardCharsets.UTF_8)) {
            child.getOutputStream().close();
            assertTrue(child.waitFor(100, TimeUnit.SECONDS), scenario + "-deadline");
            var result = output.lines().filter(line -> line.matches("JH_RESULT [A-Za-z0-9-]+=(true|false)")).toList();
            assertTrue(child.exitValue() == 0 && result.equals(List.of("JH_RESULT " + scenario + "=true")),
                    () -> scenario + " " + String.join(" ", result));
        } finally {
            if (child.isAlive()) child.destroyForcibly();
        }
    }

    private static void childCase(String scenario, String path) {
        try {
            switch (scenario) {
                case "JH01" -> realLogin(path);
                case "JH02" -> completeUtf16(path);
                case "JH03" -> cleanup(path);
                case "JH04" -> wrongPointAndInFlightExpiration(path);
                case "JH05" -> isolatedLauncher(path);
                default -> throw new IllegalArgumentException("Unknown JH scenario");
            }
            System.out.println("JH_RESULT " + scenario + "=true");
        } catch (AssertionError failure) {
            // Only the neutral assertion label ever crosses the child boundary.
            String message = failure.getMessage();
            String label = message == null ? "" : message.split(" ", 2)[0];
            System.out.println("JH_RESULT " + (label.matches("[A-Za-z0-9-]+") ? label : scenario) + "=false");
            System.exit(1);
        } catch (Exception failure) {
            System.out.println("JH_RESULT " + scenario + "-setup=false");
            System.exit(2);
        }
    }

    private static void send(Object reply) throws Exception {
        System.out.println(FRAME + JSON.writeValueAsString(reply));
    }

    private static final class Control implements AutoCloseable {
        private final Backend backend;
        private final String variant;
        private Observation observation;

        Control(Backend backend, String variant) {
            this.backend = backend;
            this.variant = variant;
        }

        Object handle(JsonNode request) throws Exception {
            return switch (request.path("command").asText()) {
                case "arm" -> {
                    if (observation != null) throw new IllegalStateException("Observation already active");
                    var account = Account.valueOf(request.path("account").asText());
                    observation = arm(backend.observer(), password(account, variant));
                    yield Map.of("requestId", observation.requestId());
                }
                case "receipt" -> {
                    try {
                        yield observation.awaitReceipt(WAIT);
                    } finally {
                        close();
                    }
                }
                case "cancel" -> {
                    close();
                    yield true;
                }
                case "price" -> {
                    backend.fixture.setPurchasePrice(request.path("product").asLong(),
                            new BigDecimal(request.path("price").asText()));
                    yield true;
                }
                case "remove" -> {
                    backend.fixture.removePurchaseProduct(request.path("product").asLong());
                    yield true;
                }
                case "revoke" -> {
                    backend.fixture.replaceRoles(Account.valueOf(request.path("account").asText()), Set.<UserRole>of());
                    yield true;
                }
                case "login-reads" -> {
                    backend.loginReads(request.path("enabled").asBoolean());
                    yield true;
                }
                case "orders" -> backend.fixture.persistedOrders().stream().map(line ->
                        new OrderLine(Long.toString(line.orderId()), Long.toString(line.buyerId()), line.createdAt().toString(),
                                line.status(), line.position(), line.productId() == null ? null : line.productId().toString(),
                                line.quantity(), line.unitPrice() == null ? null : line.unitPrice().toPlainString())).toList();
                default -> throw new IllegalArgumentException("Unknown test command");
            };
        }

        @Override
        public void close() {
            if (observation != null) {
                observation.close();
                observation = null;
            }
        }
    }

    private static final class Backend implements AutoCloseable {
        final ServletWebServerApplicationContext context;
        final ConsumerJourneyFixture fixture;
        final JdbcTemplate jdbc;
        final String database;
        final String path;

        private Backend(ServletWebServerApplicationContext context, String database, String path) {
            this.context = context;
            this.database = database;
            this.path = path;
            fixture = context.getBean(ConsumerJourneyFixture.class);
            jdbc = context.getBean(JdbcTemplate.class);
        }

        static Backend start(String path, int port, String ttl) {
            String database = "jdbc:h2:mem:order-test-consumer010-" + UUID.randomUUID();
            var context = (ServletWebServerApplicationContext) ConsumerJourneyTestApplication.start(
                    "--spring.datasource.url=" + database, "--server.address=127.0.0.1", "--server.port=" + port,
                    "--server.servlet.context-path=" + path, "--security.jwt.ttl=" + ttl,
                    "--spring.main.banner-mode=off", "--logging.level.root=OFF",
                    "--security.jwt.secret-base64=${JWT_SECRET_BASE64}");
            return new Backend(context, database, path);
        }

        PasswordObserver observer() {
            return context.getBean(PasswordObserver.class);
        }

        URI uri(String endpoint) {
            return URI.create("http://127.0.0.1:" + context.getWebServer().getPort() + path + endpoint);
        }

        Map<String, Object> identities() {
            return Map.of("A", Long.toString(fixture.accountId(Account.A)), "B", Long.toString(fixture.accountId(Account.B)),
                    "ADMIN_ONLY", Long.toString(fixture.accountId(Account.ADMIN_ONLY)),
                    "NO_ROLES", Long.toString(fixture.accountId(Account.NO_ROLES)),
                    "first", Long.toString(fixture.firstProductId()), "second", Long.toString(fixture.secondProductId()),
                    "legacy", Long.toString(fixture.legacyProductId()), "large", Long.toString(ConsumerJourneyFixture.LARGE_PRODUCT_ID),
                    "filter", fixture.filterIds().stream().map(String::valueOf).toList());
        }

        void loginReads(boolean enabled) {
            // This backend owns a disposable H2 database. A real lookup fails at
            // the repository boundary while the table is temporarily unavailable.
            jdbc.execute(enabled ? "alter table journey_unavailable_account rename to tb_user_account"
                    : "alter table tb_user_account rename to journey_unavailable_account");
        }

        void replacePassword(String credential) {
            var encoder = context.getBean(PasswordEncoder.class);
            jdbc.update("update tb_user_account set password_hash = ? where id = ?",
                    encoder.encode(credential), fixture.accountId(Account.A));
        }

        @Override
        public void close() {
            context.close();
        }
    }

    private static String password(Account account, String variant) {
        String seed = System.getenv("CONSUMER010_PASSWORD_" + account.name());
        if (seed == null || seed.isEmpty()) throw new IllegalStateException("Missing transient fixture credential");
        if (account != Account.A) return seed;
        return switch (variant) {
            case "plain" -> seed;
            case "literal" -> " " + seed + "\\u0000 ";
            case "nul-first" -> "\0" + seed;
            case "nul-middle" -> seed + "\0Z";
            case "nul-last" -> seed + "\0";
            case "escaped" -> " " + seed + "\r\n\u00E7\uD83D\uDE00\"\\u0000 ";
            default -> throw new IllegalArgumentException("Unknown canary variant");
        };
    }

    private static Observation arm(PasswordObserver observer, String password) {
        char[] reference = password.toCharArray();
        try {
            return observer.observeNextLogin(reference);
        } finally {
            Arrays.fill(reference, '\0');
        }
    }

    private static void assertReceipt(Receipt receipt, UUID id, boolean exact, String label) {
        assertTrue(id.equals(receipt.requestId()) && receipt.validFor(id) && receipt.beforeVerification(), label + "-point");
        assertTrue(receipt.exact() == exact, label + "-equality");
    }

    private static void assertInvalid(Receipt receipt, UUID id, String label) {
        assertTrue(id.equals(receipt.requestId()) && !receipt.validFor(id) && !receipt.beforeVerification() && !receipt.exact(), label);
    }

    private static Receipt completedReceipt(PasswordObserver observer, Observation observation, String label) throws Exception {
        // Wait on the test-only latch directly. Unlike awaitReceipt(), this wait
        // cannot expire, cancel or clean the observation on a deadline.
        var finished = (CountDownLatch) field(Observation.class, observation, "finished");
        assertTrue(finished.await(WAIT.toNanos(), TimeUnit.NANOSECONDS), label + "-completed-without-expiration");
        synchronized (observer) {
            assertTrue(field(PasswordObserver.class, observer, "active") == null
                    && field(PasswordObserver.class, observer, "pending") == null, label + "-observer-idle");
            assertCleared(observation, label);
            return observation.receipt();
        }
    }

    private static void assertFreshLogin(HttpClient client, Backend backend, Observation previous, Observation fresh,
                                         String credential, String label) throws Exception {
        assertFalse(previous.requestId().equals(fresh.requestId()), label + "-distinct-id");
        assertTrue(login(client, backend, Account.A.loginName(), credential) == 200, label + "-real-login");
        var receipt = completedReceipt(backend.observer(), fresh, label);
        assertReceipt(receipt, fresh.requestId(), true, label);
        assertFalse(receipt.validFor(previous.requestId()) || previous.receipt().validFor(fresh.requestId()), label + "-no-reuse");
    }

    private static void assertCleared(Observation observation, String label) throws Exception {
        assertTrue(field(Observation.class, observation, "reference") == null
                && field(Observation.class, observation, "deserialized") == null, label + "-cleared");
    }

    private static Object field(Class<?> owner, Object instance, String name) throws Exception {
        var member = owner.getDeclaredField(name);
        member.setAccessible(true);
        return member.get(instance);
    }

    private static int login(HttpClient client, Backend backend, String name, String password) throws Exception {
        return post(client, backend, JSON.createObjectNode().put("name", name).put("password", password).toString());
    }

    private static int post(HttpClient client, Backend backend, String body) throws Exception {
        return client.send(loginRequest(backend, body), HttpResponse.BodyHandlers.discarding()).statusCode();
    }

    private static HttpRequest loginRequest(Backend backend, String body) {
        return HttpRequest.newBuilder(backend.uri("/login")).timeout(WAIT).header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body)).build();
    }

    private static void assertRealExpiry(HttpClient client, Backend backend) throws Exception {
        String body = JSON.createObjectNode().put("name", Account.A.loginName())
                .put("password", password(Account.A, "plain")).toString();
        var login = client.send(loginRequest(backend, body), HttpResponse.BodyHandlers.ofString());
        assertTrue(login.statusCode() == 200, "JH05-real-login");
        String bearer = JSON.readTree(login.body()).path("accessToken").asText();
        assertFalse(bearer.isEmpty(), "JH05-token-issued");
        var own = HttpRequest.newBuilder(backend.uri("/orders")).timeout(WAIT)
                .header("Authorization", "Bearer " + bearer).build();
        assertTrue(client.send(own, HttpResponse.BodyHandlers.discarding()).statusCode() == 200, "JH05-before-expiry");
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(6);
        while (System.nanoTime() < deadline) {
            int status = client.send(own, HttpResponse.BodyHandlers.discarding()).statusCode();
            if (status == 401) return;
            assertTrue(status == 200, "JH05-expiry-status");
            Thread.sleep(125);
        }
        assertTrue(false, "JH05-expiry-deadline");
    }

    private static int get(HttpClient client, Backend backend, String endpoint) throws Exception {
        return client.send(HttpRequest.newBuilder(backend.uri(endpoint)).timeout(WAIT).build(),
                HttpResponse.BodyHandlers.discarding()).statusCode();
    }

    private static Object invoke(PasswordObserver target, String method, Class<?>[] types, Object... args) throws Exception {
        var member = PasswordObserver.class.getDeclaredMethod(method, types);
        member.setAccessible(true);
        return member.invoke(target, args);
    }

    private record Vector(String id, String reference, String sent, boolean exact) {}

    private record OrderLine(String orderId, String buyerId, String createdAt, String status, Integer position,
                             String productId, Integer quantity, String unitPrice) {}
}
