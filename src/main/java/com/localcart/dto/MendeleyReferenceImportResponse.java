package com.localcart.dto;

import java.util.List;

public record MendeleyReferenceImportResponse(
        String sourceName,
        String sourceSha256,
        int sourceRows,
        int inserted,
        int updated,
        int unchanged,
        int rejected,
        boolean referenceOnly,
        List<String> errors
) {
}
