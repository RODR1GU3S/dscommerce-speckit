package com.rodr1gu3s.ecommerce.services;

import com.rodr1gu3s.ecommerce.dto.PageResponseDTO;
import com.rodr1gu3s.ecommerce.dto.ProductCatalogItemDTO;
import com.rodr1gu3s.ecommerce.dto.ProductDetailDTO;
import com.rodr1gu3s.ecommerce.repositories.ProductRepository;
import com.rodr1gu3s.ecommerce.services.exceptions.ProductNotFoundException;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ProductCatalogService {

    private final ProductRepository productRepository;

    public ProductCatalogService(ProductRepository productRepository) {
        this.productRepository = productRepository;
    }

    @Transactional(readOnly = true)
    public ProductDetailDTO findProductDetails(Long id) {
        return productRepository.findByIdWithCategories(id)
                .map(ProductDetailDTO::new)
                .orElseThrow(() -> new ProductNotFoundException("Product not found"));
    }

    @Transactional(readOnly = true)
    public PageResponseDTO<ProductCatalogItemDTO> listProducts(String name, int page, int size) {
        var filter = ProductNameFilter.normalize(name);
        var sort = Sort.by(
                Sort.Order.asc("name"),
                Sort.Order.asc("id")
        );
        var products = filter.isEmpty()
                ? productRepository.findAll(PageRequest.of(page, size, sort))
                : productRepository.findPageByName(filter, PageRequest.of(page, size));
        var content = products.getContent().stream()
                .map(ProductCatalogItemDTO::new)
                .toList();

        return new PageResponseDTO<>(
                content,
                products.getNumber(),
                products.getSize(),
                products.getTotalElements(),
                products.getTotalPages()
        );
    }
}
