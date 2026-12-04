package com.devsuperior.dscommerce.config;

import com.devsuperior.dscommerce.controllers.LoginController;
import com.devsuperior.dscommerce.dto.LoginRequestDTO;
import com.devsuperior.dscommerce.fixtures.ConsumerJourneyFixture;
import com.devsuperior.dscommerce.fixtures.OrderTestFixture;
import com.devsuperior.dscommerce.services.AuthenticationService;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.aopalliance.intercept.MethodInterceptor;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Profile;
import org.springframework.core.MethodParameter;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpInputMessage;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.servlet.mvc.method.annotation.RequestBodyAdviceAdapter;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerAdapter;

import java.io.IOException;
import java.lang.reflect.Type;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/** Lite configuration registered as an explicit source only. */
@Profile("test")
public class ConsumerJourneyTestConfig {

    private static final String REQUEST_OBSERVATION = ConsumerJourneyTestConfig.class.getName() + ".observation";

    public static void excludeScannedTestComponents(ConfigurableApplicationContext context) {
        new TestComponentExclusion().initialize(context);
    }

    @Bean
    HikariDataSource consumerJourneyDataSource(Environment environment) {
        var database = ConsumerJourneyFixture.databaseName(environment.getProperty("spring.datasource.url"));
        var dataSource = new HikariDataSource();
        dataSource.setJdbcUrl(database + ";DB_CLOSE_ON_EXIT=FALSE");
        dataSource.setUsername("sa");
        return dataSource;
    }

    @Bean
    ConsumerJourneyFixture consumerJourneyFixture(JdbcTemplate jdbc, PlatformTransactionManager transactions,
                                                   PasswordEncoder passwords, JwtEncoder jwt, Environment environment) {
        var orders = new OrderTestFixture(jdbc, transactions, passwords, jwt);
        return new ConsumerJourneyFixture(orders, jdbc, transactions, environment.getProperty("spring.datasource.url"),
                account -> System.getenv("CONSUMER010_PASSWORD_" + account.name()));
    }

    @Bean(destroyMethod = "close")
    PasswordObserver consumerJourneyPasswordObserver() {
        return new PasswordObserver();
    }

    @Bean
    FilterRegistrationBean<OncePerRequestFilter> consumerJourneyObservationFilter(PasswordObserver observer) {
        return new FilterRegistrationBean<>(new OncePerRequestFilter() {
            @Override
            protected boolean shouldNotFilter(HttpServletRequest request) {
                return !"POST".equals(request.getMethod())
                        || !request.getRequestURI().equals(request.getContextPath() + "/login");
            }

            @Override
            protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
                    throws ServletException, IOException {
                var observation = observer.beginRequest();
                if (observation == null) {
                    chain.doFilter(request, response);
                    return;
                }
                boolean completed = false;
                try {
                    request.setAttribute(REQUEST_OBSERVATION, observation);
                    chain.doFilter(request, response);
                    completed = true;
                } finally {
                    try {
                        request.removeAttribute(REQUEST_OBSERVATION);
                    } finally {
                        observer.finishRequest(observation, completed);
                    }
                }
            }
        });
    }

    @Bean
    static BeanPostProcessor consumerJourneyObservationBoundaries(ObjectProvider<PasswordObserver> observer) {
        return new BeanPostProcessor() {
            @Override
            public Object postProcessBeforeInitialization(Object bean, String name) {
                if (bean instanceof RequestMappingHandlerAdapter adapter) {
                    adapter.setRequestBodyAdvice(List.of(new LoginBodyAdvice(observer)));
                }
                return bean;
            }

            @Override
            public Object postProcessAfterInitialization(Object bean, String name) {
                if (!(bean instanceof AuthenticationService)) {
                    return bean;
                }
                var proxy = new ProxyFactory(bean);
                proxy.setProxyTargetClass(true);
                proxy.addAdvice((MethodInterceptor) invocation -> {
                    var observation = currentObservation();
                    if (observation != null && invocation.getMethod().getName().equals("login")) {
                        observer.getObject().beforeVerification(observation, (String) invocation.getArguments()[1]);
                    }
                    return invocation.proceed();
                });
                return proxy.getProxy();
            }
        };
    }

    private static final class LoginBodyAdvice extends RequestBodyAdviceAdapter {
        private final ObjectProvider<PasswordObserver> observer;

        LoginBodyAdvice(ObjectProvider<PasswordObserver> observer) {
            this.observer = observer;
        }

        @Override
        public boolean supports(MethodParameter parameter, Type targetType,
                                Class<? extends HttpMessageConverter<?>> converterType) {
            return parameter.getDeclaringClass() == LoginController.class && targetType == LoginRequestDTO.class;
        }

        @Override
        public Object afterBodyRead(Object body, HttpInputMessage input, MethodParameter parameter,
                                    Type targetType, Class<? extends HttpMessageConverter<?>> converterType) {
            var observation = currentObservation();
            if (observation != null) {
                observer.getObject().afterDeserialization(observation, ((LoginRequestDTO) body).password());
            }
            return body;
        }
    }

    private static Observation currentObservation() {
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes) {
            return (Observation) attributes.getRequest().getAttribute(REQUEST_OBSERVATION);
        }
        return null;
    }

    /** Only one observation may be armed at a time. It is claimed by the next actual login request. */
    public static final class PasswordObserver implements AutoCloseable {
        private Observation pending;
        private Observation active;
        private boolean closed;

        public synchronized Observation observeNextLogin(char[] reference) {
            if (closed || pending != null || active != null) {
                throw new IllegalStateException("Password observation is unavailable");
            }
            pending = new Observation(this, Objects.requireNonNull(reference).clone());
            return pending;
        }

        private synchronized Observation beginRequest() {
            if (pending == null) {
                return null;
            }
            active = pending;
            pending = null;
            active.point = Point.REQUEST_BOUND;
            return active;
        }

        private synchronized void afterDeserialization(Observation observation, String password) {
            if (active != observation || observation.point != Point.REQUEST_BOUND) {
                observation.invalidate();
                return;
            }
            observation.deserialized = password;
            observation.point = Point.DESERIALIZED;
        }

        private synchronized void beforeVerification(Observation observation, String password) {
            // The real controller passes the same String it received from MVC into the real service.
            if (active != observation || observation.point != Point.DESERIALIZED
                    || observation.deserialized != password || password == null) {
                observation.invalidate();
                return;
            }
            observation.exact = matchesUnits(password, observation.reference);
            observation.point = Point.BEFORE_VERIFICATION;
            observation.clearInputs();
        }

        private synchronized void finishRequest(Observation observation, boolean completed) {
            if (active == observation) {
                boolean validPoint = completed && observation.point == Point.BEFORE_VERIFICATION;
                boolean exact = validPoint && observation.exact;
                observation.invalidate();
                active = null;
                observation.complete(validPoint, exact);
            }
        }

        private synchronized void cancel(Observation observation) {
            if (pending == observation) {
                pending = null;
            }
            observation.invalidate();
            observation.complete(false, false);
        }

        private synchronized Receipt expireUnlessFinished(Observation observation) {
            // Completion and expiration decide the receipt under the same lock.
            if (observation.finished.getCount() != 0) {
                if (active == observation) {
                    active = null;
                }
                cancel(observation);
            }
            return observation.receipt;
        }

        @Override
        public synchronized void close() {
            closed = true;
            if (pending != null) {
                cancel(pending);
            }
            if (active != null) {
                cancel(active);
                active = null;
            }
        }

        private static boolean matchesUnits(String password, char[] reference) {
            if (password.length() != reference.length) {
                return false;
            }
            int differences = 0;
            for (int index = 0; index < reference.length; index++) {
                differences |= password.charAt(index) ^ reference[index];
            }
            return differences == 0;
        }
    }

    private enum Point { ARMED, REQUEST_BOUND, DESERIALIZED, BEFORE_VERIFICATION, INVALID }

    public static final class Observation implements AutoCloseable {
        private final PasswordObserver observer;
        private final UUID requestId = UUID.randomUUID();
        private final CountDownLatch finished = new CountDownLatch(1);
        private Point point = Point.ARMED;
        private char[] reference;
        private String deserialized;
        private boolean exact;
        private volatile Receipt receipt = new Receipt(requestId, false, false);

        private Observation(PasswordObserver observer, char[] reference) {
            this.observer = observer;
            this.reference = reference;
        }

        public UUID requestId() {
            return requestId;
        }

        public Receipt receipt() {
            return receipt;
        }

        /** Waits for the request filter and expires an unfinished observation on timeout. */
        public Receipt awaitReceipt(Duration timeout) throws InterruptedException {
            if (finished.await(timeout.toNanos(), TimeUnit.NANOSECONDS)) {
                return receipt;
            }
            return observer.expireUnlessFinished(this);
        }

        @Override
        public void close() {
            observer.cancel(this);
        }

        private void invalidate() {
            point = Point.INVALID;
            exact = false;
            clearInputs();
        }

        private void complete(boolean validPoint, boolean equal) {
            if (finished.getCount() != 0) {
                receipt = new Receipt(requestId, validPoint, equal);
                finished.countDown();
            }
        }

        private void clearInputs() {
            if (reference != null) {
                Arrays.fill(reference, '\0');
                reference = null;
            }
            deserialized = null;
        }
    }

    public record Receipt(UUID requestId, boolean beforeVerification, boolean exact) {
        public boolean validFor(UUID expectedRequestId) {
            return beforeVerification && requestId.equals(expectedRequestId);
        }
    }
}
