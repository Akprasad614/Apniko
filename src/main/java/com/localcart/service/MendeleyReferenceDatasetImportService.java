package com.localcart.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.localcart.dto.MendeleyReferenceImportResponse;
import com.localcart.dto.MendeleyReferenceImportPreviewResponse;
import com.localcart.dto.ProductImportBatchRequest;
import com.localcart.dto.ProductImportBatchPreviewResponse;
import com.localcart.dto.ProductImportBatchResponse;
import com.localcart.dto.ProductImportItem;
import com.localcart.exception.BadRequestException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.util.*;
import java.util.regex.Pattern;

@Service
@Transactional
public class MendeleyReferenceDatasetImportService {

    private static final String SOURCE_NAME = "Mendeley Indian Packaged Foods Dataset (2026)";
    private static final String SOURCE_URL = "https://data.mendeley.com/datasets/rhswn9z9xr/1";
    private static final String SOURCE_LICENSE = "CC-BY-4.0";
    private static final String DOI = "10.17632/rhswn9z9xr.1";
    private static final String EXPECTED_SHA256 =
            "f64832743d4918c428aab31fb8a3681cd2dee89f3c5f305185ec0edfabe8f303";
    private static final String ATTRIBUTION =
            "Duddela Sai Prashanth, Ananya Devadiga, Saathwik Saathwik, Priya R Kamath "
            + "and Rakshith Bhandary (2026), Indian Packaged Foods Nutritional Composition "
            + "Dataset (2026), Version 1, Mendeley Data, DOI: 10.17632/rhswn9z9xr.1, "
            + "CC BY 4.0. Apniko modifications: field validation, source-row preservation, "
            + "duplicate review flags and product identity normalization.";
    private static final int EXPECTED_ROWS = 852;
    private static final int BATCH_SIZE = 250;
    private static final int MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
    private static final List<String> HEADERS = List.of(
            "S.No", "Item name", "Brand_Name", "Category", "Sub_Category",
            "Ingredients", "Serving_Size_g", "Calories_kcal", "Carbohydrates_g",
            "Proteins_g", "Total_Fat_g", "Saturated_Fat_g", "Trans_Fat_g",
            "Sugar_g", "Sodium_mg", "Dietary_Fiber_g", "Cholesterol_mg",
            "Calcium_mg", "Vitamin", "Iron_mg", "Price_INR", "Source_of_Data",
            "Collection_Date", "Collected_By", "Remarks"
    );
    private static final List<String> NUMERIC_FIELDS = List.of(
            "Serving_Size_g", "Calories_kcal", "Carbohydrates_g", "Proteins_g",
            "Total_Fat_g", "Saturated_Fat_g", "Trans_Fat_g", "Sugar_g",
            "Sodium_mg", "Dietary_Fiber_g", "Cholesterol_mg", "Calcium_mg",
            "Iron_mg", "Price_INR"
    );
    private static final List<String> NUTRIENT_FIELDS = List.of(
            "Calories_kcal", "Carbohydrates_g", "Proteins_g", "Total_Fat_g",
            "Saturated_Fat_g", "Trans_Fat_g", "Sugar_g", "Sodium_mg",
            "Dietary_Fiber_g", "Cholesterol_mg", "Calcium_mg", "Vitamin", "Iron_mg"
    );
    private static final Pattern NUMERIC_TOKEN = Pattern.compile("^(?:<\\s*)?\\d+(?:\\.\\d+)?$");

    private final ProductCatalogImportService catalogImportService;
    private final ObjectMapper objectMapper;

    public MendeleyReferenceDatasetImportService(
            ProductCatalogImportService catalogImportService,
            ObjectMapper objectMapper) {
        this.catalogImportService = catalogImportService;
        this.objectMapper = objectMapper;
    }


    public MendeleyReferenceImportPreviewResponse previewReferenceDataset(MultipartFile file) {
        PreparedDataset dataset = prepareReferenceDataset(file);
        int validRows = 0;
        int rejectedRows = 0;
        List<String> errors = new ArrayList<>();

        for (int start = 0; start < dataset.products().size(); start += BATCH_SIZE) {
            List<ProductImportItem> batch = dataset.products().subList(
                    start, Math.min(start + BATCH_SIZE, dataset.products().size()));
            ProductImportBatchPreviewResponse result = catalogImportService.previewBatch(
                    batchRequest(batch));
            validRows += result.validRows();
            rejectedRows += result.rejectedRows();
            for (String error : result.errors()) {
                if (errors.size() < 100) {
                    errors.add(offsetRowNumber(error, start));
                }
            }
        }

        return new MendeleyReferenceImportPreviewResponse(
                SOURCE_NAME,
                dataset.sha256(),
                dataset.products().size(),
                dataset.categories(),
                dataset.subcategories(),
                dataset.brands(),
                validRows,
                rejectedRows,
                dataset.rowsWithQualityWarnings(),
                dataset.warnings(),
                List.copyOf(errors));
    }

    public MendeleyReferenceImportResponse importReferenceDataset(MultipartFile file) {
        PreparedDataset dataset = prepareReferenceDataset(file);
        int inserted = 0;
        int updated = 0;
        int unchanged = 0;
        int rejected = 0;
        List<String> errors = new ArrayList<>();

        for (int start = 0; start < dataset.products().size(); start += BATCH_SIZE) {
            List<ProductImportItem> batch = dataset.products().subList(
                    start, Math.min(start + BATCH_SIZE, dataset.products().size()));
            ProductImportBatchResponse result = catalogImportService.importBatch(batchRequest(batch));
            inserted += result.inserted();
            updated += result.updated();
            unchanged += result.unchanged();
            rejected += result.rejected();
            for (String error : result.errors()) {
                if (errors.size() < 100) {
                    errors.add(error);
                }
            }
        }

        return new MendeleyReferenceImportResponse(
                SOURCE_NAME, dataset.sha256(), EXPECTED_ROWS, inserted, updated, unchanged,
                rejected, true, List.copyOf(errors));
    }

    private String offsetRowNumber(String error, int offset) {
        java.util.regex.Matcher matcher = java.util.regex.Pattern
                .compile("^Row ([0-9]+):(.*)$")
                .matcher(error);
        if (!matcher.matches()) {
            return error;
        }
        return "Row " + (offset + Integer.parseInt(matcher.group(1))) + ":" + matcher.group(2);
    }

    private ProductImportBatchRequest batchRequest(List<ProductImportItem> batch) {
        return new ProductImportBatchRequest(
                SOURCE_NAME, SOURCE_URL, SOURCE_LICENSE, ATTRIBUTION,
                true, true, DOI, List.copyOf(batch));
    }

    private PreparedDataset prepareReferenceDataset(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BadRequestException("Choose the original Mendeley CSV file first.");
        }
        if (file.getSize() > MAX_UPLOAD_BYTES) {
            throw new BadRequestException("The reference CSV must be 2 MB or smaller.");
        }

        final byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException exception) {
            throw new BadRequestException("Could not read the uploaded catalogue file.");
        }

        String sha256 = sha256(bytes);
        if (!EXPECTED_SHA256.equals(sha256)) {
            throw new BadRequestException(
                    "This is not the inspected Mendeley version 1 CSV. "
                    + "The uploaded file checksum does not match the reviewed source.");
        }

        String csv = new String(bytes, StandardCharsets.UTF_8);
        if (!csv.isEmpty() && csv.charAt(0) == '\uFEFF') {
            csv = csv.substring(1);
        }
        List<List<String>> records = parseCsv(csv);
        if (records.size() != EXPECTED_ROWS + 1) {
            throw new BadRequestException(
                    "Expected one header and exactly " + EXPECTED_ROWS
                    + " data rows; found " + Math.max(0, records.size() - 1) + ".");
        }
        if (!HEADERS.equals(records.get(0))) {
            throw new BadRequestException(
                    "The CSV columns do not match the reviewed Mendeley version 1 schema.");
        }

        List<Map<String, String>> rows = new ArrayList<>(EXPECTED_ROWS);
        Set<Integer> sourceIds = new HashSet<>();
        Map<String, Integer> identityCounts = new HashMap<>();
        for (int i = 1; i < records.size(); i++) {
            List<String> fields = records.get(i);
            if (fields.size() != HEADERS.size()) {
                throw new BadRequestException("CSV row " + (i + 1)
                        + " has " + fields.size() + " columns; expected " + HEADERS.size() + ".");
            }
            Map<String, String> row = new LinkedHashMap<>();
            for (int column = 0; column < HEADERS.size(); column++) {
                row.put(HEADERS.get(column), fields.get(column));
            }
            String sourceIdText = clean(row.get("S.No"));
            if (!sourceIdText.matches("[0-9]+") || Integer.parseInt(sourceIdText) < 1
                    || !sourceIds.add(Integer.parseInt(sourceIdText))) {
                throw new BadRequestException("CSV contains an invalid or duplicate source row ID at row " + (i + 1) + ".");
            }
            if (clean(row.get("Item name")).isEmpty()
                    || clean(row.get("Category")).isEmpty()
                    || clean(row.get("Sub_Category")).isEmpty()) {
                throw new BadRequestException("CSV row " + (i + 1)
                        + " is missing its product name, category or subcategory.");
            }
            String key = clean(row.get("Item name")).toLowerCase(Locale.ROOT)
                    + "|" + clean(row.get("Brand_Name")).toLowerCase(Locale.ROOT);
            identityCounts.merge(key, 1, Integer::sum);
            rows.add(row);
        }

        List<ProductImportItem> products = new ArrayList<>(EXPECTED_ROWS);
        for (Map<String, String> row : rows) {
            int rowId = Integer.parseInt(clean(row.get("S.No")));
            String sourceRecordId = "mendeley-ipf-2026-v1:" + String.format(Locale.ROOT, "%04d", rowId);
            List<String> warnings = qualityWarnings(row, identityCounts.getOrDefault(
                    clean(row.get("Item name")).toLowerCase(Locale.ROOT) + "|"
                            + clean(row.get("Brand_Name")).toLowerCase(Locale.ROOT), 0) > 1);
            String reviewReason = "Reference dataset row only: verified retail GTIN/barcode and retail pack size "
                    + "are not supplied; do not publish as a sellable variant until independently verified.";
            if (!warnings.isEmpty()) {
                reviewReason += " " + String.join("; ", warnings);
            }
            products.add(new ProductImportItem(
                    truncate(clean(row.get("Item name")), 120),
                    optional(truncate(clean(row.get("Brand_Name")), 100)),
                    null, null, null, null, null, null,
                    truncate(clean(row.get("Category")), 80),
                    truncate(clean(row.get("Sub_Category")), 100),
                    null, null, sourceRecordId, null,
                    sourceMetadata(row, rowId, sha256, warnings),
                    sourceRecordId, truncate(reviewReason, 500)
            ));
        }

        Set<String> categories = new HashSet<>();
        Set<String> subcategories = new HashSet<>();
        Set<String> brands = new HashSet<>();
        for (Map<String, String> row : rows) {
            categories.add(row.get("Category"));
            subcategories.add(row.get("Sub_Category"));
            brands.add(row.get("Brand_Name"));
        }

        List<String> warningDetails = new ArrayList<>();
        int rowsWithQualityWarnings = 0;
        for (ProductImportItem product : products) {
            try {
                JsonNode metadata = objectMapper.readTree(product.sourceMetadataJson());
                JsonNode qualityWarnings = metadata.path("qualityWarnings");
                List<String> rowWarnings = new ArrayList<>();
                if (qualityWarnings.isArray()) {
                    qualityWarnings.forEach(value -> rowWarnings.add(value.asText()));
                }
                if (!rowWarnings.isEmpty()) {
                    rowsWithQualityWarnings++;
                    if (warningDetails.size() < 100) {
                        warningDetails.add(product.sourceRecordId() + ": " + String.join("; ", rowWarnings));
                    }
                }
            } catch (JsonProcessingException exception) {
                throw new IllegalStateException("Could not inspect prepared source warnings.", exception);
            }
        }

        return new PreparedDataset(
                sha256, List.copyOf(products), categories.size(), subcategories.size(), brands.size(),
                rowsWithQualityWarnings, List.copyOf(warningDetails));
    }

    private record PreparedDataset(
            String sha256,
            List<ProductImportItem> products,
            int categories,
            int subcategories,
            int brands,
            int rowsWithQualityWarnings,
            List<String> warnings) {
    }

    private String sourceMetadata(
            Map<String, String> row, int rowId, String fileSha256, List<String> warnings) {
        Map<String, Object> dataset = new LinkedHashMap<>();
        dataset.put("title", "Indian Packaged Foods Nutritional Composition Dataset (2026)");
        dataset.put("doi", DOI);
        dataset.put("version", "1");
        dataset.put("license", "CC BY 4.0");
        dataset.put("fileSha256", fileSha256);
        dataset.put("sourceRowId", rowId);

        Map<String, Object> handling = new LinkedHashMap<>();
        handling.put("Serving_Size_g", "Source serving-size field only; not retail pack size or net quantity");
        handling.put("nutrition", "Raw source values retained; README does not specify per-serving or per-100-g basis");
        handling.put("Price_INR", "Dataset observation only; not current shop price or verified MRP");
        handling.put("Ingredients", "Retained as source text; backend has no separately verified ingredient display field");

        Map<String, Object> metadata = new LinkedHashMap<>();
        metadata.put("dataset", dataset);
        metadata.put("sourceValues", row);
        metadata.put("fieldHandling", handling);
        metadata.put("qualityWarnings", warnings);
        try {
            return objectMapper.writeValueAsString(metadata);
        } catch (JsonProcessingException exception) {
            throw new IllegalStateException("Could not preserve source row provenance.", exception);
        }
    }

    private List<String> qualityWarnings(Map<String, String> row, boolean repeatedIdentity) {
        List<String> warnings = new ArrayList<>();
        List<String> malformed = NUMERIC_FIELDS.stream()
                .filter(field -> numericKind(row.get(field)).equals("malformed"))
                .toList();
        if (!malformed.isEmpty()) {
            warnings.add("Malformed numeric source value(s): " + String.join(", ", malformed));
        }

        BigDecimal serving = decimalValue(row.get("Serving_Size_g"));
        BigDecimal calories = decimalValue(row.get("Calories_kcal"));
        BigDecimal totalFat = decimalValue(row.get("Total_Fat_g"));
        BigDecimal transFat = decimalValue(row.get("Trans_Fat_g"));
        BigDecimal carbohydrates = decimalValue(row.get("Carbohydrates_g"));
        BigDecimal fibre = decimalValue(row.get("Dietary_Fiber_g"));
        if (serving != null && serving.compareTo(new BigDecimal("500")) > 0) {
            warnings.add("Reported serving size exceeds 500 g; verify source label");
        }
        if (calories != null && calories.compareTo(new BigDecimal("1000")) > 0) {
            warnings.add("Reported calories exceed 1,000 kcal; verify source label");
        }
        if (totalFat != null && transFat != null && transFat.compareTo(totalFat) > 0) {
            warnings.add("Reported trans fat exceeds total fat; verify source label");
        }
        if (carbohydrates != null && fibre != null && fibre.compareTo(carbohydrates) > 0) {
            warnings.add("Reported dietary fibre exceeds carbohydrates; verify source label");
        }
        if ("icereames".equalsIgnoreCase(clean(row.get("Category")))) {
            warnings.add("Source category ICEREAMES appears misspelled; confirm taxonomy before activation");
        }

        List<String> nutrientValues = NUTRIENT_FIELDS.stream()
                .map(field -> clean(row.get(field)))
                .filter(value -> !value.isEmpty())
                .toList();
        if (nutrientValues.isEmpty()
                || nutrientValues.stream().allMatch(value -> Set.of("0", "0.0", "0.00").contains(value))) {
            warnings.add("Nutrition fields are empty or all reported numeric facts are zero");
        }
        if (repeatedIdentity) {
            warnings.add("Repeated item name and brand in source; retail pack/variant is not verified");
        }
        return warnings;
    }

    private String numericKind(String value) {
        String raw = clean(value);
        if (raw.isEmpty()) return "missing";
        if (NUMERIC_TOKEN.matcher(raw).matches()) {
            return raw.startsWith("<") ? "less_than" : "numeric";
        }
        return "malformed";
    }

    private BigDecimal decimalValue(String value) {
        String raw = clean(value);
        if (raw.isEmpty() || raw.startsWith("<")) return null;
        try {
            return new BigDecimal(raw);
        } catch (NumberFormatException exception) {
            return null;
        }
    }

    private String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (Exception exception) {
            throw new IllegalStateException("SHA-256 is unavailable.", exception);
        }
    }

    private String clean(String value) {
        if (value == null) return "";
        return Pattern.compile("\\s+").matcher(
                Normalizer.normalize(value, Normalizer.Form.NFKC)).replaceAll(" ").trim();
    }

    private String truncate(String value, int max) {
        return value.length() <= max ? value : value.substring(0, max);
    }

    private String optional(String value) {
        return value == null || value.isBlank() ? null : value;
    }

    static List<List<String>> parseCsv(String csv) {
        List<List<String>> records = new ArrayList<>();
        List<String> record = new ArrayList<>();
        StringBuilder field = new StringBuilder();
        boolean quoted = false;

        for (int i = 0; i < csv.length(); i++) {
            char current = csv.charAt(i);
            if (quoted) {
                if (current == '"') {
                    if (i + 1 < csv.length() && csv.charAt(i + 1) == '"') {
                        field.append('"');
                        i++;
                    } else {
                        quoted = false;
                    }
                } else {
                    field.append(current);
                }
            } else if (current == '"' && field.length() == 0) {
                quoted = true;
            } else if (current == ',') {
                record.add(field.toString());
                field.setLength(0);
            } else if (current == '\n' || current == '\r') {
                record.add(field.toString());
                field.setLength(0);
                records.add(List.copyOf(record));
                record.clear();
                if (current == '\r' && i + 1 < csv.length() && csv.charAt(i + 1) == '\n') {
                    i++;
                }
            } else {
                field.append(current);
            }
        }

        if (quoted) {
            throw new BadRequestException("The CSV contains an unterminated quoted field.");
        }
        if (field.length() > 0 || !record.isEmpty()) {
            record.add(field.toString());
            records.add(List.copyOf(record));
        }
        return records;
    }
}
