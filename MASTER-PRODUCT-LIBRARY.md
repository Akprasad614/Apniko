# Apniko Master Product Library

## Purpose

Apniko keeps a shared master product identity separate from each shop's sellable inventory listing. Admins maintain the reference catalogue and approve retail identities. Shopkeepers browse the same master catalogue and decide which records their own shop stocks.

## Reference dataset

The initial reference file is the supplied **Indian Packaged Foods Nutritional Composition Dataset (2026), Version 1** CSV.

Validation of the provided file:
- 852 data rows
- 25 original columns
- 13 distinct values in `Category`
- 198 distinct values in `Sub_Category`
- 264 distinct values in `Brand_Name`
- SHA-256: `f64832743d4918c428aab31fb8a3681cd2dee89f3c5f305185ec0edfabe8f303`

The source columns are retained without silently correcting spelling or filling missing values. The original row values are stored in `product_catalogue_source_records.source_metadata_json` under `sourceValues`, together with source identity, dataset version, DOI, checksum and handling notes. Dataset serving size and `Price_INR` are reference observations; they are not retail pack size, current MRP or a shop's selling price.

Source attribution and licence recorded by the import service:
- Dataset: Indian Packaged Foods Nutritional Composition Dataset (2026), Version 1
- DOI: 10.17632/rhswn9z9xr.1
- Licence: CC BY 4.0
- Source URL: https://data.mendeley.com/datasets/rhswn9z9xr/1

The licence and attribution metadata do not grant rights to product packaging photographs, logos or other third-party brand assets.

## Admin workflow

1. Open Admin → Catalogue → Master product library.
2. Upload the original `packaged_foods_india.csv` file and run the read-only preflight preview.
3. The preflight validates the exact file checksum, header order, row count, source-row identity, metadata and all row-level importer rules. It reports category/subcategory/brand counts and source-quality warnings without writing to the database.
4. Import is enabled only when all 852 rows pass preflight. The import then writes idempotent batches and retains original source values and attribution.
5. All imported records start in `NEEDS_REVIEW`. Import does not publish or activate products.
6. Browse by category and subcategory, search names and brands, inspect raw source data, and review status.
7. Record an independently verified retail GTIN/barcode and actual retail pack size. The barcode must pass GTIN check-digit validation and cannot already belong to another product.
8. Approve only after the retail identity has been checked. Hidden records remain blocked.

## Shopkeeper workflow

1. Open the chosen shop's Inventory section and choose Add a product, or open Master library directly.
2. Browse the same master catalogue, with category/subcategory navigation, product/brand search and brand filtering.
3. Existing inventory products are excluded from the addable results for that shop; a product already stocked in one shop remains available to other shops.
4. Select a master product and set that shop's selling price and opening stock.
5. Inventory price, quantity, availability and movement history remain attached to the selected shop, not to the master product.
6. A `NEEDS_REVIEW` reference can be staged in shop inventory but stays out of customer discovery until Admin approves it. `HIDDEN` products cannot be added.

## Customer visibility and data separation

- Master product identity and original source metadata are shared.
- Shop-specific selling price, stock quantity, availability and inventory movements remain shop-specific.
- A reference row does not become a customer listing just because a shopkeeper stages it.
- For Mendeley reference rows, Admin approval is rejected until a verified GTIN and actual retail pack size have been recorded.
- Only customer-visible product states are exposed by customer catalogue queries; pending and hidden reference records are not published.

## API contracts used by the workspace

- Admin review queue: `GET /api/admin/catalogue/review-queue` with `q`, `category`, `subcategory`, `brand`, `status`, `page` and `size`.
- Admin reference preflight (read-only): `POST /api/admin/catalogue/preview-mendeley-reference` (multipart file field: `file`).
- Admin reference import: `POST /api/admin/catalogue/import-mendeley-reference` (multipart file field: `file`).
- Admin retail identity verification: `PATCH /api/admin/catalogue/products/{id}/retail-identity`.
- Admin approval/hide/requeue: `PATCH /api/admin/catalogue/products/{id}/review`.
- Shopkeeper browse: `GET /api/shopkeeper/shops/{shopId}/catalogue` with `q`, `category`, `subcategory`, `brand`, `page` and `size`.
- Shopkeeper add to inventory: `POST /api/shopkeeper/shops/{shopId}/inventory` with `productId`, `price` and `stockQuantity`.

## Operational note

The import is deliberately an explicit Admin action after deployment; it is not a database startup seed and does not reset or delete existing inventory, products, users or orders. For a staging or production rollout, take a backup first, deploy the reviewed application version, upload the exact original CSV through Admin and verify that 852 rows were accepted before beginning retail identity review.
