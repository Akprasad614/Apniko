package com.localcart.repository;

import com.localcart.entity.Product;
import com.localcart.entity.ProductCatalogueReviewStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;
import java.util.List;

public interface ProductRepository extends JpaRepository<Product, Long> {
    Optional<Product> findByBarcode(String barcode);
    Optional<Product> findByIdentityKey(String identityKey);

    @Query("""
            SELECT product
            FROM Product product
            WHERE product.catalogueReviewStatus IS NULL
               OR product.catalogueReviewStatus = :visibleStatus
            """)
    List<Product> findAllVisible(
            @Param("visibleStatus") ProductCatalogueReviewStatus visibleStatus
    );
    @Query("""
            SELECT product
            FROM Product product
            WHERE (:status IS NULL OR product.catalogueReviewStatus = :status)
              AND (:category IS NULL OR LOWER(COALESCE(product.category, '')) = LOWER(:category))
              AND (:subcategory IS NULL OR LOWER(COALESCE(product.subcategory, '')) = LOWER(:subcategory))
              AND (:brand IS NULL OR LOWER(COALESCE(product.brand, '')) = LOWER(:brand))
              AND (:searchTerm IS NULL
                   OR LOWER(product.name) LIKE LOWER(CONCAT('%', :searchTerm, '%'))
                   OR LOWER(COALESCE(product.brand, '')) LIKE LOWER(CONCAT('%', :searchTerm, '%'))
                   OR COALESCE(product.barcode, '') LIKE CONCAT('%', :searchTerm, '%')
                   OR LOWER(COALESCE(product.category, '')) LIKE LOWER(CONCAT('%', :searchTerm, '%'))
                   OR LOWER(COALESCE(product.subcategory, '')) LIKE LOWER(CONCAT('%', :searchTerm, '%')))
            """)
    Page<Product> searchCatalogueReviewQueue(
            @Param("status") ProductCatalogueReviewStatus status,
            @Param("searchTerm") String searchTerm,
            @Param("category") String category,
            @Param("subcategory") String subcategory,
            @Param("brand") String brand,
            Pageable pageable
    );

    @Query(value = """
            SELECT product
            FROM Product product
            WHERE (product.catalogueReviewStatus IS NULL
                   OR product.catalogueReviewStatus = :visibleStatus
                   OR product.catalogueReviewStatus = :reviewStatus)
              AND (:category IS NULL OR LOWER(COALESCE(product.category, '')) = LOWER(:category))
              AND (:subcategory IS NULL OR LOWER(COALESCE(product.subcategory, '')) = LOWER(:subcategory))
              AND (:brand IS NULL OR LOWER(COALESCE(product.brand, '')) = LOWER(:brand))
              AND NOT EXISTS (
                  SELECT inventory.id
                  FROM ShopInventory inventory
                  WHERE inventory.shop.id = :shopId
                    AND inventory.product.id = product.id
              )
              AND (:searchTerm IS NULL
                   OR LOWER(product.name) LIKE LOWER(CONCAT('%', :searchTerm, '%'))
                   OR LOWER(COALESCE(product.brand, '')) LIKE LOWER(CONCAT('%', :searchTerm, '%'))
                   OR COALESCE(product.barcode, '') LIKE CONCAT('%', :searchTerm, '%')
                   OR LOWER(COALESCE(product.category, '')) LIKE LOWER(CONCAT('%', :searchTerm, '%'))
                   OR LOWER(COALESCE(product.subcategory, '')) LIKE LOWER(CONCAT('%', :searchTerm, '%'))
                   OR LOWER(COALESCE(product.packSize, '')) LIKE LOWER(CONCAT('%', :searchTerm, '%')))
            """,
            countQuery = """
            SELECT COUNT(product)
            FROM Product product
            WHERE (product.catalogueReviewStatus IS NULL
                   OR product.catalogueReviewStatus = :visibleStatus
                   OR product.catalogueReviewStatus = :reviewStatus)
              AND (:category IS NULL OR LOWER(COALESCE(product.category, '')) = LOWER(:category))
              AND (:subcategory IS NULL OR LOWER(COALESCE(product.subcategory, '')) = LOWER(:subcategory))
              AND (:brand IS NULL OR LOWER(COALESCE(product.brand, '')) = LOWER(:brand))
              AND NOT EXISTS (
                  SELECT inventory.id
                  FROM ShopInventory inventory
                  WHERE inventory.shop.id = :shopId
                    AND inventory.product.id = product.id
              )
              AND (:searchTerm IS NULL
                   OR LOWER(product.name) LIKE LOWER(CONCAT('%', :searchTerm, '%'))
                   OR LOWER(COALESCE(product.brand, '')) LIKE LOWER(CONCAT('%', :searchTerm, '%'))
                   OR COALESCE(product.barcode, '') LIKE CONCAT('%', :searchTerm, '%')
                   OR LOWER(COALESCE(product.category, '')) LIKE LOWER(CONCAT('%', :searchTerm, '%'))
                   OR LOWER(COALESCE(product.subcategory, '')) LIKE LOWER(CONCAT('%', :searchTerm, '%'))
                   OR LOWER(COALESCE(product.packSize, '')) LIKE LOWER(CONCAT('%', :searchTerm, '%')))
            """)
    Page<Product> findAddableProductsForShop(
            @Param("shopId") Long shopId,
            @Param("searchTerm") String searchTerm,
            @Param("visibleStatus") ProductCatalogueReviewStatus visibleStatus,
            @Param("reviewStatus") ProductCatalogueReviewStatus reviewStatus,
            @Param("category") String category,
            @Param("subcategory") String subcategory,
            @Param("brand") String brand,
            Pageable pageable
    );

}
