package com.localcart.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

public record CatalogueRetailIdentityRequest(
        @NotBlank
        @Pattern(regexp = "([0-9]{8}|[0-9]{12}|[0-9]{13}|[0-9]{14})")
        String barcode,
        @NotBlank @Size(max = 80) String packSize,
        @DecimalMin("0.001") @Digits(integer = 9, fraction = 3) BigDecimal netQuantity,
        @Size(max = 20) String netQuantityUnit,
        @DecimalMin("0.01") @Digits(integer = 10, fraction = 2) BigDecimal mrp,
        @Pattern(regexp = "(pack|brand|gov)", flags = Pattern.Flag.CASE_INSENSITIVE) String mrpSource
) {
}
