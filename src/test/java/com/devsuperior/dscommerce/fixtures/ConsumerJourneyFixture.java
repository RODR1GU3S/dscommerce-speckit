package com.devsuperior.dscommerce.fixtures;

import com.devsuperior.dscommerce.entities.UserRole;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.sql.SQLException;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;

/** Committed fixtures and independent reads for one disposable journey database. */
public final class ConsumerJourneyFixture {

    private static final String DATABASE_PREFIX = "jdbc:h2:mem:order-test-consumer010-";
    private static final Pattern DATABASE_NAME = Pattern.compile(Pattern.quote(DATABASE_PREFIX) + "[a-zA-Z0-9_-]{1,80}");
    private static final Set<String> DATABASE_OPTIONS = Set.of("DB_CLOSE_DELAY=-1", "DB_CLOSE_DELAY=0",
            "DB_CLOSE_ON_EXIT=FALSE");

    public static final String FILTER = "Fône  Azul %_";
    public static final long LARGE_PRODUCT_ID = 9_007_199_254_740_993L;
    public static final BigDecimal MAX_PRICE = new BigDecimal("99999999999999999.99");

    private final OrderTestFixture orders;
    private final JdbcTemplate jdbc;
    private final DriverManagerDataSource independent;
    private final TransactionTemplate committed;
    private final Map<Account, Long> accountIds;
    private final List<Long> filterIds;
    private final long firstProductId;
    private final long secondProductId;
    private final long legacyProductId;

    public enum Account {
        A("consumer010-a", Set.of(UserRole.CLIENT)),
        B("consumer010-b", Set.of(UserRole.CLIENT)),
        ADMIN_ONLY("consumer010-admin", Set.of(UserRole.ADMIN)),
        NO_ROLES("consumer010-no-roles", Set.of());

        private final String loginName;
        private final Set<UserRole> roles;

        Account(String loginName, Set<UserRole> roles) {
            this.loginName = loginName;
            this.roles = roles;
        }

        public String loginName() {
            return loginName;
        }
    }

    public static String databaseName(String url) {
        if (url != null) {
            var components = url.split(";", -1);
            if (DATABASE_NAME.matcher(components[0]).matches()
                    && Arrays.stream(components).skip(1).allMatch(DATABASE_OPTIONS::contains)) {
                return components[0];
            }
        }
        throw new IllegalArgumentException("Consumer journey requires its own disposable H2 database");
    }

    public ConsumerJourneyFixture(OrderTestFixture orders, JdbcTemplate jdbc,
                                  PlatformTransactionManager transactions, String databaseUrl,
                                  Function<Account, String> passwords) {
        this.orders = orders;
        this.jdbc = jdbc;
        independent = new DriverManagerDataSource(databaseName(databaseUrl) + ";IFEXISTS=TRUE", "sa", "");
        committed = new TransactionTemplate(transactions);
        committed.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        accountIds = Map.of(
                Account.A, createAccount(Account.A, passwords),
                Account.B, createAccount(Account.B, passwords),
                Account.ADMIN_ONLY, createAccount(Account.ADMIN_ONLY, passwords),
                Account.NO_ROLES, createAccount(Account.NO_ROLES, passwords));
        firstProductId = orders.createProduct("Consumer 010 purchase A", new BigDecimal("10.00"));
        secondProductId = orders.createProduct("Consumer 010 purchase B", new BigDecimal("7.50"));
        legacyProductId = orders.createProduct("  " + "Consumer 010 legacy ".repeat(8) + " ",
                BigDecimal.ZERO);
        filterIds = seedFilter();
        committed.executeWithoutResult(status -> {
            jdbc.update("insert into tb_category (id, name) values (1001, ?), (1002, ?)",
                    "Consumer 010 category A", "Consumer 010 category B");
            jdbc.update("insert into tb_product_category (product_id, category_id) values (?, 1001), (?, 1002)",
                    firstProductId, firstProductId);
            jdbc.update("insert into tb_product (id, name, description, image, price) values (?, ?, ?, ?, ?)",
                    LARGE_PRODUCT_ID, "Consumer 010 monetary boundary", "Exact decimal and ID boundary",
                    "https://example.test/order-fixture.jpg", MAX_PRICE);
        });
    }

    public long accountId(Account account) {
        return accountIds.get(Objects.requireNonNull(account));
    }

    public long firstProductId() {
        return firstProductId;
    }

    public long secondProductId() {
        return secondProductId;
    }

    public long legacyProductId() {
        return legacyProductId;
    }

    public List<Long> filterIds() {
        return filterIds;
    }

    public void replaceRoles(Account account, Set<UserRole> roles) {
        long id = accountId(account);
        var replacement = Set.copyOf(roles);
        committed.executeWithoutResult(status -> {
            jdbc.update("delete from tb_user_account_role where user_account_id = ?", id);
            for (var role : replacement) {
                jdbc.update("insert into tb_user_account_role (user_account_id, role) values (?, ?)", id, role.name());
            }
        });
    }

    public void setPurchasePrice(long productId, BigDecimal price) {
        requirePurchaseProduct(productId);
        orders.setProductPrice(productId, price);
    }

    public void removePurchaseProduct(long productId) {
        requirePurchaseProduct(productId);
        committed.executeWithoutResult(status -> {
            jdbc.update("delete from tb_product_category where product_id = ?", productId);
            if (jdbc.update("delete from tb_product where id = ?", productId) != 1) {
                throw new IllegalStateException("Fixture product no longer exists");
            }
        });
    }

    /** Single committed snapshot, using a fresh driver connection outside the application pool. */
    public List<PersistedOrderLine> persistedOrders() {
        try (var connection = independent.getConnection();
             var query = connection.prepareStatement("""
                     select o.id, o.buyer_id, o.created_at, o.status, i.position, i.product_id, i.quantity, i.unit_price
                       from tb_order o left join tb_order_item i on i.order_id = o.id
                      order by o.id, i.position
                     """);
             var rows = query.executeQuery()) {
            var result = new ArrayList<PersistedOrderLine>();
            while (rows.next()) {
                result.add(new PersistedOrderLine(rows.getLong("id"), rows.getLong("buyer_id"),
                        rows.getObject("created_at", OffsetDateTime.class), rows.getString("status"),
                        rows.getObject("position", Integer.class), rows.getObject("product_id", Long.class),
                        rows.getObject("quantity", Integer.class), rows.getBigDecimal("unit_price")));
            }
            return List.copyOf(result);
        } catch (SQLException failure) {
            throw new IllegalStateException("Could not read committed fixture orders", failure);
        }
    }

    public record PersistedOrderLine(long orderId, long buyerId, OffsetDateTime createdAt, String status,
                                     Integer position, Long productId, Integer quantity, BigDecimal unitPrice) {
    }

    private long createAccount(Account account, Function<Account, String> passwords) {
        var password = passwords.apply(account);
        if (password == null || password.isEmpty()) {
            throw new IllegalArgumentException("Missing transient credential for fixture account " + account.name());
        }
        return orders.createAccount(account.loginName, password, account.roles);
    }

    private List<Long> seedFilter() {
        var ids = new ArrayList<Long>();
        for (var name : List.of(FILTER + " A", FILTER + " B", "FÔNE  AZUL %_ C", FILTER + " D", FILTER + " E")) {
            ids.add(orders.createProduct(name, BigDecimal.ONE));
        }
        for (var name : List.of("Fone  Azul %_ decoy", "Fône Azul %_ decoy", "Fône  Azul PX decoy")) {
            orders.createProduct(name, BigDecimal.ONE);
        }
        return List.copyOf(ids);
    }

    private void requirePurchaseProduct(long productId) {
        if (productId != firstProductId && productId != secondProductId) {
            throw new IllegalArgumentException("Only the journey purchase products may be changed");
        }
    }
}
