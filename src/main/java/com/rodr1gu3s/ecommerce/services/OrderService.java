package com.rodr1gu3s.ecommerce.services;

import com.rodr1gu3s.ecommerce.dto.OrderItemResponseDTO;
import com.rodr1gu3s.ecommerce.dto.OrderRequestDTO;
import com.rodr1gu3s.ecommerce.dto.OrderResponseDTO;
import com.rodr1gu3s.ecommerce.entities.Order;
import com.rodr1gu3s.ecommerce.entities.OrderItem;
import com.rodr1gu3s.ecommerce.entities.Product;
import com.rodr1gu3s.ecommerce.entities.UserRole;
import com.rodr1gu3s.ecommerce.repositories.OrderRepository;
import com.rodr1gu3s.ecommerce.repositories.ProductRepository;
import com.rodr1gu3s.ecommerce.repositories.UserAccountRepository;
import com.rodr1gu3s.ecommerce.security.AuthenticatedAccountPrincipal;
import com.rodr1gu3s.ecommerce.services.exceptions.InvalidOrderException;
import com.rodr1gu3s.ecommerce.services.exceptions.ProductNotFoundException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;

import static com.rodr1gu3s.ecommerce.services.exceptions.InvalidOrderException.Reason.DUPLICATE_PRODUCT;
import static com.rodr1gu3s.ecommerce.services.exceptions.InvalidOrderException.Reason.INVALID_PRODUCT_PRICE;
import static com.rodr1gu3s.ecommerce.services.exceptions.InvalidOrderException.Reason.UNREPRESENTABLE_VALUE;

/** Registers one complete historical aggregate and maps its confirmation in the transaction. */
@Service
public class OrderService {

    private final ProductRepository products;
    private final OrderRepository orders;
    private final UserAccountRepository accounts;
    private final Clock clock;

    public OrderService(ProductRepository products, OrderRepository orders, UserAccountRepository accounts, Clock clock) {
        this.products = products;
        this.orders = orders;
        this.accounts = accounts;
        this.clock = clock;
    }

    @Transactional(propagation = Propagation.REQUIRED, rollbackFor = Exception.class)
    public OrderResponseDTO register(OrderRequestDTO request, AuthenticatedAccountPrincipal principal) {
        if (principal == null || principal.accountId() == null || principal.accountId() <= 0) {
            throw new BadCredentialsException("Authentication required or invalid");
        }
        var buyer = accounts.findByIdWithRoles(principal.accountId())
                .orElseThrow(() -> new BadCredentialsException("Authentication required or invalid"));
        if (!buyer.getRoles().contains(UserRole.CLIENT) && !buyer.getRoles().contains(UserRole.ADMIN)) {
            throw new AccessDeniedException("Order registration not permitted");
        }

        var ids = request.items().stream().map(line -> line.productId()).toList();
        var uniqueIds = new HashSet<Long>();
        for (var id : ids) {
            if (!uniqueIds.add(id)) {
                throw new InvalidOrderException(DUPLICATE_PRODUCT);
            }
        }
        var byId = new HashMap<Long, Product>();
        products.findAllById(ids).forEach(product -> byId.put(product.getId(), product));

        var items = new ArrayList<OrderItem>(request.items().size());
        var total = BigDecimal.ZERO;
        for (var line : request.items()) {
            var product = byId.get(line.productId());
            if (product == null) {
                throw new ProductNotFoundException("Product not found");
            }
            var currentPrice = product.getPrice();
            if (currentPrice == null || currentPrice.signum() <= 0) {
                throw new InvalidOrderException(INVALID_PRODUCT_PRICE);
            }
            var price = exactMoney(currentPrice);
            var item = new OrderItem(product, line.quantity(), price);
            var subtotal = exactMoney(item.getSubtotal());
            total = exactMoney(total.add(subtotal));
            items.add(item);
        }

        var createdAt = clock.instant().truncatedTo(ChronoUnit.MILLIS);
        var order = new Order(buyer, createdAt, items);
        var saved = orders.saveAndFlush(order);
        // Flush executes SQL; the surrounding Spring interceptor still owns transaction completion.
        var responseItems = saved.getItems().stream()
                .map(item -> new OrderItemResponseDTO(item.getProduct().getId(), item.getQuantity(),
                        item.getUnitPrice().toPlainString(), item.getSubtotal().toPlainString()))
                .toList();
        return new OrderResponseDTO(saved.getId(), saved.getBuyer().getId(), saved.getCreatedAt(),
                saved.getStatus(), responseItems, saved.getTotal().toPlainString());
    }

    // Translate only exact decimal normalization/capacity failures, never repository or processing failures.
    private static BigDecimal exactMoney(BigDecimal value) {
        if (value == null || value.signum() <= 0) {
            throw new IllegalArgumentException("Order value must be positive");
        }
        final BigDecimal normalized;
        try {
            normalized = value.setScale(2, RoundingMode.UNNECESSARY);
        } catch (ArithmeticException exception) {
            throw new InvalidOrderException(UNREPRESENTABLE_VALUE);
        }
        if (normalized.precision() > 19) {
            throw new InvalidOrderException(UNREPRESENTABLE_VALUE);
        }
        return normalized;
    }
}
