package com.localcart.dto;

import java.util.List;

public record MendeleyReferenceImportPreviewResponse(
        String sourceName,
        String sourceSha256,
        int sourceRows,
        int categories,
        int subcategories,
        int distinctBrands,
        int validRows,
        int rejectedRows,
        int rowsWithQualityWarnings,
        List<String> warnings,
        List<String> errors
) {
}
