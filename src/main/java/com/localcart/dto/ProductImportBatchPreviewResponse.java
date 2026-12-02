package com.localcart.dto;

import java.util.List;

public record ProductImportBatchPreviewResponse(
        int receivedRows,
        int validRows,
        int rejectedRows,
        List<String> errors
) {
}
