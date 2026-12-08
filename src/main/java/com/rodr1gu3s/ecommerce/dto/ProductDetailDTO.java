package com.rodr1gu3s.ecommerce.dto;

import com.rodr1gu3s.ecommerce.entities.Category;
import com.rodr1gu3s.ecommerce.entities.Product;

import java.math.BigDecimal;
import java.util.List;

public record ProductDetailDTO(
        Long id,
        String name,
        String description,
        String image,
        BigDecimal price,
        List<String> categories
) {

    public ProductDetailDTO {
        categories = List.copyOf(categories);
    }

    public ProductDetailDTO(Product product) {
        this(
                product.getId(),
                product.getName(),
                product.getDescription(),
                product.getImage(),
                product.getPrice(),
                product.getCategories().stream()
                        .map(Category::getName)
                        .distinct()
                        .sorted()
                        .toList()
        );
    }
}
