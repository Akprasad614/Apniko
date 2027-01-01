package com.localcart.controller;

import com.localcart.dto.ProductImportBatchRequest;
import com.localcart.dto.ProductImportBatchResponse;
import com.localcart.dto.MendeleyReferenceImportResponse;
import com.localcart.dto.MendeleyReferenceImportPreviewResponse;
import com.localcart.service.ProductCatalogImportService;
import com.localcart.service.MendeleyReferenceDatasetImportService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.http.MediaType;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/catalogue")
@PreAuthorize("hasRole('ADMIN')")
public class ProductCatalogImportController {

    private final ProductCatalogImportService importService;
    private final MendeleyReferenceDatasetImportService referenceImportService;

    public ProductCatalogImportController(
            ProductCatalogImportService importService,
            MendeleyReferenceDatasetImportService referenceImportService) {
        this.importService = importService;
        this.referenceImportService = referenceImportService;
    }

    @PostMapping(value = "/preview-mendeley-reference", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<MendeleyReferenceImportPreviewResponse> previewMendeleyReference(
            @RequestParam("file") MultipartFile file) {
        return ResponseEntity.ok(referenceImportService.previewReferenceDataset(file));
    }

    @PostMapping(value = "/import-mendeley-reference", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<MendeleyReferenceImportResponse> importMendeleyReference(
            @RequestParam("file") MultipartFile file) {
        return ResponseEntity.ok(referenceImportService.importReferenceDataset(file));
    }

    @PostMapping("/import")
    public ResponseEntity<ProductImportBatchResponse> importBatch(
            @Valid @RequestBody ProductImportBatchRequest request) {
        return ResponseEntity.ok(importService.importBatch(request));
    }
}
