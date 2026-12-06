package com.devsuperior.dscommerce;

import com.devsuperior.dscommerce.config.ConsumerJourneyTestConfig;
import com.devsuperior.dscommerce.fixtures.ConsumerJourneyFixture;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.env.MapPropertySource;

import java.util.Map;
import java.util.Set;

/** Test-classpath entry point for the real consumer backend. */
public final class ConsumerJourneyTestApplication {

    private ConsumerJourneyTestApplication() {
    }

    public static void main(String[] args) {
        start(args);
    }

    public static ConfigurableApplicationContext start(String... args) {
        var application = new SpringApplication(DscommerceApplication.class, ConsumerJourneyTestConfig.class);
        application.setAdditionalProfiles("test");
        application.setDefaultProperties(Map.of("server.address", "127.0.0.1", "server.port", "0"));
        application.addInitializers(context -> {
            ConsumerJourneyTestConfig.excludeScannedTestComponents(context);
            var environment = context.getEnvironment();
            var address = environment.getProperty("server.address");
            var servletContext = environment.getProperty("server.servlet.context-path", "");
            if (!Set.of(environment.getActiveProfiles()).equals(Set.of("test"))) {
                throw new IllegalArgumentException("Consumer journey requires only the test profile");
            }
            if (!"127.0.0.1".equals(address) && !"::1".equals(address)) {
                throw new IllegalArgumentException("Consumer journey requires a loopback bind");
            }
            if (!servletContext.isEmpty() && !"/api".equals(servletContext)) {
                throw new IllegalArgumentException("Consumer journey requires the root or /api context");
            }
            ConsumerJourneyFixture.databaseName(environment.getProperty("spring.datasource.url"));
            environment.getPropertySources().addFirst(new MapPropertySource("consumerJourneyIsolation", Map.of(
                    "spring.h2.console.enabled", "false",
                    "spring.jpa.hibernate.ddl-auto", "create-drop",
                    "spring.jpa.open-in-view", "false",
                    "spring.jpa.show-sql", "false",
                    "spring.mvc.log-request-details", "false",
                    "server.tomcat.accesslog.enabled", "false")));
        });
        return application.run(args);
    }
}
