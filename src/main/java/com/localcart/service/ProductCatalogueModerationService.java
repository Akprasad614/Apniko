package com.localcart.service;

import com.localcart.dto.CatalogueReviewItemResponse;
import com.localcart.dto.CatalogueReviewUpdateRequest;
import com.localcart.dto.CatalogueRetailIdentityRequest;
import com.localcart.entity.Product;
import com.localcart.entity.ProductCatalogueReviewStatus;
import com.localcart.exception.BadRequestException;
import com.localcart.exception.ResourceNotFoundException;
import com.localcart.repository.ProductRepository;
import com.localcart.repository.ProductCatalogueSourceRecordRepository;
import com.localcart.entity.ProductCatalogueSourceRecord;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Set;

@Service
@Transactional
public class ProductCatalogueModerationService {

    private static final int MAX_PAGE_SIZE = 100;

    private final ProductRepository productRepository;
    private final ProductCatalogueSourceRecordRepository sourceRecordRepository;

    public ProductCatalogueModerationService(
            ProductRepository productRepository,
            ProductCatalogueSourceRecordRepository sourceRecordRepository) {
        this.productRepository = productRepository;
        this.sourceRecordRepository = sourceRecordRepository;
    }

    @Transactional(readOnly = true)
    public Page<CatalogueReviewItemResponse> getReviewQueue(
            String requestedStatus, String requestedSearch,
            String requestedCategory, String requestedSubcategory, String requestedBrand, int page, int size) {
        if (page < 0) {
            throw new BadRequestException("Page number cannot be negative");
        }
        if (size < 1 || size > MAX_PAGE_SIZE) {
            throw new BadRequestException("Page size must be between 1 and " + MAX_PAGE_SIZE);
        }

        Pageable pageable = PageRequest.of(page, size,
                Sort.by(Sort.Direction.ASC, "id"));
        String normalizedStatus = requestedStatus == null || requestedStatus.isBlank()
                ? ProductCatalogueReviewStatus.NEEDS_REVIEW.name()
                : requestedStatus.trim().toUpperCase(Locale.ROOT);

        ProductCatalogueReviewStatus status = null;
        if (!"ALL".equals(normalizedStatus)) {
            try {
                status = ProductCatalogueReviewStatus.valueOf(normalizedStatus);
            } catch (IllegalArgumentException exception) {
                throw new BadRequestException(
                        "Status must be NEEDS_REVIEW, ACTIVE, HIDDEN or ALL");
            }
        }

        String searchTerm = requestedSearch == null || requestedSearch.isBlank()
                ? null : requestedSearch.trim();
        if (searchTerm != null && searchTerm.length() > 100) {
            throw new BadRequestException("Search term cannot exceed 100 characters");
        }

        String category = requestedCategory == null || requestedCategory.isBlank()
                ? null : requestedCategory.trim();
        String subcategory = requestedSubcategory == null || requestedSubcategory.isBlank()
                ? null : requestedSubcategory.trim();
        String brand = requestedBrand == null || requestedBrand.isBlank()
                ? null : requestedBrand.trim();
        if (category != null && category.length() > 80) {
            throw new BadRequestException("Category filter cannot exceed 80 characters");
        }
        if (subcategory != null && subcategory.length() > 100) {
            throw new BadRequestException("Subcategory filter cannot exceed 100 characters");
        }
        if (brand != null && brand.length() > 100) {
            throw new BadRequestException("Brand filter cannot exceed 100 characters");
        }

        Page<Product> products = productRepository.searchCatalogueReviewQueue(
                status, searchTerm, category, subcategory, brand, pageable);
        return products.map(this::toResponse);
    }

    public CatalogueReviewItemResponse updateReview(
            Long productId, CatalogueReviewUpdateRequest request, String adminEmail) {
        if (request == null || request.status() == null) {
            throw new BadRequestException("Catalogue review status is required");
        }

        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new ResourceNotFoundException("Product not found"));

        String reason = request.reason() == null ? null : request.reason().trim();
        if (request.status() == ProductCatalogueReviewStatus.HIDDEN
                && (reason == null || reason.isBlank())) {
            throw new BadRequestException("A reason is required when hiding a product");
        }
        if (request.status() == ProductCatalogueReviewStatus.ACTIVE
                && "Mendeley Indian Packaged Foods Dataset (2026)".equals(product.getCatalogueSource())
                && (product.getBarcode() == null || product.getBarcode().isBlank()
                    || product.getPackSize() == null || product.getPackSize().isBlank())) {
            throw new BadRequestException(
                    "This Mendeley row is reference data, not a verified retail variant. "
                    + "A verified GTIN and retail pack size are required before publishing.");
        }

        product.setCatalogueReviewStatus(request.status());
        if (request.status() == ProductCatalogueReviewStatus.NEEDS_REVIEW) {
            product.setCatalogueReviewReason(
                    reason == null || reason.isBlank()
                            ? "Returned to the catalogue review queue" : reason);
            // Keep a manual-review timestamp so future source refreshes cannot
            // replace an administrator's explicit decision to requeue this item.
            product.setCatalogueReviewedAt(Instant.now());
            product.setCatalogueReviewedBy(
                    adminEmail == null || adminEmail.isBlank() ? "admin" : adminEmail.trim());
        } else {
            product.setCatalogueReviewReason(
                    request.status() == ProductCatalogueReviewStatus.HIDDEN ? reason : null);
            product.setCatalogueReviewedAt(Instant.now());
            product.setCatalogueReviewedBy(
                    adminEmail == null || adminEmail.isBlank() ? "admin" : adminEmail.trim());
        }

        return toResponse(productRepository.save(product));
    }

    public CatalogueReviewItemResponse updateRetailIdentity(
            Long productId, CatalogueRetailIdentityRequest request) {
        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new ResourceNotFoundException("Product not found"));

        String barcode = request.barcode().trim();
        if (!validGtin(barcode)) {
            throw new BadRequestException("Enter a valid GTIN barcode with a correct check digit.");
        }
        Product barcodeMatch = productRepository.findByBarcode(barcode).orElse(null);
        if (barcodeMatch != null && !barcodeMatch.getId().equals(productId)) {
            throw new BadRequestException("This barcode is already assigned to another catalogue product.");
        }

        String packSize = request.packSize().trim();
        if (packSize.isBlank() || packSize.length() > 80) {
            throw new BadRequestException("A verified retail pack size is required.");
        }
        if (request.netQuantity() != null) {
            if (request.netQuantity().signum() <= 0
                    || request.netQuantity().compareTo(new BigDecimal("1000000")) > 0
                    || request.netQuantity().scale() > 3) {
                throw new BadRequestException("Net quantity must be positive and have at most 3 decimal places.");
            }
            if (request.netQuantityUnit() == null
                    || !Set.of("g", "kg", "ml", "l", "pcs", "unit")
                            .contains(request.netQuantityUnit().trim().toLowerCase(Locale.ROOT))) {
                throw new BadRequestException("Choose a valid net quantity unit.");
            }
        } else if (request.netQuantityUnit() != null && !request.netQuantityUnit().isBlank()) {
            throw new BadRequestException("Net quantity unit cannot be saved without a net quantity.");
        }

        BigDecimal mrp = request.mrp();
        String mrpSource = request.mrpSource() == null ? null
                : request.mrpSource().trim().toLowerCase(Locale.ROOT);
        if (mrp != null) {
            if (mrp.signum() <= 0 || mrp.compareTo(new BigDecimal("1000000")) > 0
                    || mrp.scale() > 2 || mrpSource == null
                    || !Set.of("pack", "brand", "gov").contains(mrpSource)) {
                throw new BadRequestException("Enter a valid MRP and its verified source.");
            }
        } else if (mrpSource != null && !mrpSource.isBlank()) {
            throw new BadRequestException("MRP source cannot be set without an MRP value.");
        }

        String identityKey = sha256("gtin|" + barcode);
        Product identityMatch = productRepository.findByIdentityKey(identityKey).orElse(null);
        if (identityMatch != null && !identityMatch.getId().equals(productId)) {
            throw new BadRequestException("This retail identity is already assigned to another product.");
        }

        String normalizedUnit = request.netQuantityUnit() == null
                ? null : request.netQuantityUnit().trim().toLowerCase(Locale.ROOT);
        boolean retailIdentityChanged = !java.util.Objects.equals(product.getBarcode(), barcode)
                || !java.util.Objects.equals(product.getPackSize(), packSize)
                || !java.util.Objects.equals(product.getNetQuantity(), request.netQuantity())
                || !java.util.Objects.equals(product.getNetQuantityUnit(), normalizedUnit)
                || !java.util.Objects.equals(product.getMrp(), mrp)
                || !java.util.Objects.equals(product.getMrpSource(), mrpSource);

        product.setBarcode(barcode);
        product.setPackSize(packSize);
        product.setNetQuantity(request.netQuantity());
        product.setNetQuantityUnit(normalizedUnit);
        product.setIdentityKey(identityKey);
        product.setMrp(mrp);
        product.setMrpSource(mrpSource);
        product.setMrpVerifiedAt(mrp == null ? null : Instant.now());

        if (retailIdentityChanged
                && product.getCatalogueReviewStatus() != ProductCatalogueReviewStatus.HIDDEN) {
            product.setCatalogueReviewStatus(ProductCatalogueReviewStatus.NEEDS_REVIEW);
            product.setCatalogueReviewReason(
                    "Retail identity details changed. Confirm the physical package and re-approve "
                    + "before customer discovery.");
            product.setCatalogueReviewedAt(null);
            product.setCatalogueReviewedBy(null);
        }
        return toResponse(productRepository.save(product));
    }

    private boolean validGtin(String barcode) {
        if (barcode == null || !barcode.matches("[0-9]{8}|[0-9]{12}|[0-9]{13}|[0-9]{14}")) {
            return false;
        }
        int sum = 0;
        int weight = 3;
        for (int index = barcode.length() - 2; index >= 0; index--) {
            sum += Character.digit(barcode.charAt(index), 10) * weight;
            weight = weight == 3 ? 1 : 3;
        }
        return (10 - sum % 10) % 10 == Character.digit(barcode.charAt(barcode.length() - 1), 10);
    }

    private String sha256(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception exception) {
            throw new IllegalStateException("Unable to create product identity.", exception);
        }
    }

    private CatalogueReviewItemResponse toResponse(Product product) {
        ProductCatalogueSourceRecord source = sourceRecordRepository
                .findFirstByProduct_IdOrderByImportedAtDesc(product.getId()).orElse(null);
        return new CatalogueReviewItemResponse(
                product.getId(),
                product.getName(),
                product.getBrand(),
                product.getBarcode(),
                product.getPackSize(),
                product.getCategory(),
                product.getSubcategory(),
                product.getCatalogueSource(),
                product.getCatalogueReviewStatus(),
                product.getCatalogueReviewReason(),
                product.getCatalogueImportedAt(),
                product.getCatalogueReviewedAt(),
                product.getCatalogueReviewedBy(),
                source == null ? null : source.getSourceRecordId(),
                source == null ? null : source.getSourceUrl(),
                source == null ? null : source.getSourceLicense(),
                source == null ? null : source.getAttribution(),
                source == null ? null : source.getSourceMetadataJson()
        );
    }
}
