package com.localcart.service;

import com.localcart.dto.InventoryResponse;
import com.localcart.dto.AddInventoryRequest;
import com.localcart.dto.RestockInventoryRequest;
import com.localcart.entity.InventoryMovement;
import com.localcart.entity.Product;
import com.localcart.entity.ProductCatalogueReviewStatus;
import com.localcart.entity.Role;
import com.localcart.entity.Shop;
import com.localcart.entity.ShopInventory;
import com.localcart.entity.User;
import com.localcart.exception.BadRequestException;
import com.localcart.repository.InventoryMovementRepository;
import com.localcart.repository.ProductRepository;
import com.localcart.repository.ShopInventoryRepository;
import com.localcart.repository.ShopRepository;
import com.localcart.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class ShopInventoryServiceTest {

    private ShopInventoryRepository inventoryRepository;
    private InventoryMovementRepository movementRepository;
    private ShopRepository shopRepository;
    private ProductRepository productRepository;
    private UserRepository userRepository;
    private ShopInventoryService inventoryService;

    @BeforeEach
    void setUp() {
        inventoryRepository = mock(ShopInventoryRepository.class);
        movementRepository = mock(InventoryMovementRepository.class);
        shopRepository = mock(ShopRepository.class);
        productRepository = mock(ProductRepository.class);
        userRepository = mock(UserRepository.class);
        inventoryService = new ShopInventoryService(
                inventoryRepository,
                movementRepository,
                shopRepository,
                productRepository,
                userRepository
        );
    }

    @Test
    void restockIncreasesStockAndRecordsMovement() {
        User owner = user(12L, "owner@example.com");
        Shop shop = shop(1L, owner);
        ShopInventory inventory = inventory(shop, product(101L), 5, true, 5);
        arrangeOwnerAndShop(owner, shop);
        when(inventoryRepository.findByIdAndShopIdForUpdate(20L, 1L))
                .thenReturn(Optional.of(inventory));
        when(inventoryRepository.save(inventory)).thenReturn(inventory);

        RestockInventoryRequest request = new RestockInventoryRequest();
        request.setQuantity(10);
        request.setNote("  New supplier delivery  ");

        InventoryResponse response = inventoryService.restock(
                "owner@example.com", 1L, 20L, request);

        assertEquals(15, inventory.getStockQuantity());
        assertTrue(inventory.isAvailable());
        assertEquals(15, response.getStockQuantity());
        verify(movementRepository).save(argThat(movement ->
                movement.getPreviousQuantity() == 5
                        && movement.getNewQuantity() == 15
                        && movement.getQuantityChange() == 10
                        && "New supplier delivery".equals(movement.getNote())
        ));
    }

    @Test
    void restockRejectsIntegerOverflowWithoutSaving() {
        User owner = user(12L, "owner@example.com");
        Shop shop = shop(1L, owner);
        ShopInventory inventory = inventory(shop, product(101L), Integer.MAX_VALUE, true, 5);
        arrangeOwnerAndShop(owner, shop);
        when(inventoryRepository.findByIdAndShopIdForUpdate(20L, 1L))
                .thenReturn(Optional.of(inventory));

        RestockInventoryRequest request = new RestockInventoryRequest();
        request.setQuantity(1);

        assertThrows(BadRequestException.class,
                () -> inventoryService.restock("owner@example.com", 1L, 20L, request));

        verify(inventoryRepository, never()).save(any(ShopInventory.class));
        verify(movementRepository, never()).save(any(InventoryMovement.class));
    }

    @Test
    void shopkeeperCannotRestockAnotherOwnersShop() {
        User currentOwner = user(12L, "owner@example.com");
        User differentOwner = user(99L, "other@example.com");
        Shop shop = shop(1L, differentOwner);
        when(userRepository.findByEmail("owner@example.com"))
                .thenReturn(Optional.of(currentOwner));
        when(shopRepository.findById(1L)).thenReturn(Optional.of(shop));

        RestockInventoryRequest request = new RestockInventoryRequest();
        request.setQuantity(5);

        assertThrows(BadRequestException.class,
                () -> inventoryService.restock("owner@example.com", 1L, 20L, request));

        verify(inventoryRepository, never()).findByIdAndShopIdForUpdate(anyLong(), anyLong());
        verify(inventoryRepository, never()).save(any(ShopInventory.class));
    }

    @Test
    void lowStockUsesDefaultThresholdForLegacyRowsWithNullThreshold() {
        User owner = user(12L, "owner@example.com");
        Shop shop = shop(1L, owner);
        ShopInventory lowStock = inventory(shop, product(101L), 4, true, null);
        ShopInventory healthy = inventory(shop, product(102L), 9, true, null);
        arrangeOwnerAndShop(owner, shop);
        when(inventoryRepository.findByShopId(1L)).thenReturn(List.of(lowStock, healthy));

        List<InventoryResponse> response = inventoryService.getLowStockItems("owner@example.com", 1L);

        assertEquals(1, response.size());
        assertEquals(4, response.get(0).getStockQuantity());
        assertEquals(5, response.get(0).getLowStockThreshold());
        assertTrue(response.get(0).isLowStock());
    }

    @Test
    void shopkeeperCanStageReferenceProductButItRemainsMarkedForAdminReview() {
        User owner = user(12L, "owner@example.com");
        Shop shop = shop(1L, owner);
        Product product = mock(Product.class);
        when(product.getId()).thenReturn(101L);
        when(product.getName()).thenReturn("Reference chips");
        when(product.getCategory()).thenReturn("Snacks");
        when(product.getCatalogueReviewStatus()).thenReturn(ProductCatalogueReviewStatus.NEEDS_REVIEW);
        arrangeOwnerAndShop(owner, shop);
        when(productRepository.findById(101L)).thenReturn(Optional.of(product));
        when(inventoryRepository.findByShopIdAndProductId(1L, 101L)).thenReturn(Optional.empty());
        when(inventoryRepository.save(any(ShopInventory.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        AddInventoryRequest request = new AddInventoryRequest();
        request.setProductId(101L);
        request.setPrice(42.50);
        request.setStockQuantity(12);

        InventoryResponse response = inventoryService.addInventory(
                "owner@example.com", 1L, request);

        assertEquals("NEEDS_REVIEW", response.getCatalogueReviewStatus());
        assertEquals(42.50, response.getPrice());
        assertEquals(12, response.getStockQuantity());
        assertTrue(response.isAvailable());
        verify(inventoryRepository).save(argThat(item ->
                item.getShop().getId().equals(1L)
                        && item.getProduct().getId().equals(101L)
                        && item.getPrice() == 42.50
                        && item.getStockQuantity() == 12));
        verify(movementRepository).save(argThat(movement ->
                movement.getMovementType() == com.localcart.entity.InventoryMovementType.INITIAL_STOCK
                        && movement.getNewQuantity() == 12));
    }

    @Test
    void shopkeeperCannotAddHiddenReferenceProductToInventory() {
        User owner = user(12L, "owner@example.com");
        Shop shop = shop(1L, owner);
        Product product = mock(Product.class);
        when(product.getCatalogueReviewStatus()).thenReturn(ProductCatalogueReviewStatus.HIDDEN);
        arrangeOwnerAndShop(owner, shop);
        when(productRepository.findById(101L)).thenReturn(Optional.of(product));

        AddInventoryRequest request = new AddInventoryRequest();
        request.setProductId(101L);
        request.setPrice(42.50);
        request.setStockQuantity(12);

        assertThrows(BadRequestException.class,
                () -> inventoryService.addInventory("owner@example.com", 1L, request));
        verify(inventoryRepository, never()).save(any(ShopInventory.class));
        verify(movementRepository, never()).save(any(InventoryMovement.class));
    }

    private void arrangeOwnerAndShop(User owner, Shop shop) {
        when(userRepository.findByEmail("owner@example.com")).thenReturn(Optional.of(owner));
        when(shopRepository.findById(1L)).thenReturn(Optional.of(shop));
    }

    private User user(Long id, String email) {
        User user = mock(User.class);
        when(user.getId()).thenReturn(id);
        when(user.getEmail()).thenReturn(email);
        when(user.getName()).thenReturn("Test Shopkeeper");
        when(user.getRole()).thenReturn(Role.SHOPKEEPER);
        when(user.isActive()).thenReturn(true);
        return user;
    }

    private Shop shop(Long id, User owner) {
        Shop shop = mock(Shop.class);
        when(shop.getId()).thenReturn(id);
        when(shop.getName()).thenReturn("Local Fresh");
        when(shop.getOwner()).thenReturn(owner);
        return shop;
    }

    private Product product(Long id) {
        Product product = mock(Product.class);
        when(product.getId()).thenReturn(id);
        when(product.getName()).thenReturn("Rice " + id);
        when(product.getCategory()).thenReturn("Staples");
        return product;
    }

    private ShopInventory inventory(Shop shop, Product product, int stock,
                                    boolean available, Integer threshold) {
        ShopInventory inventory = new ShopInventory();
        inventory.setShop(shop);
        inventory.setProduct(product);
        inventory.setPrice(100.0);
        inventory.setStockQuantity(stock);
        inventory.setAvailable(available);
        inventory.setLowStockThreshold(threshold);
        return inventory;
    }
}
