import { useCallback, useEffect, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { ApiError, apiRequest } from '../../lib/api'
import './master-product-library.css'
import '../shopkeeper/shopkeeper-master-product-library.css'

type ReviewStatus = 'NEEDS_REVIEW' | 'ACTIVE' | 'HIDDEN' | null

interface MasterProduct {
  id: number
  name: string
  brand?: string | null
  barcode?: string | null
  packSize?: string | null
  category?: string | null
  subcategory?: string | null
  catalogueSource?: string | null
  status: ReviewStatus
  reviewReason?: string | null
  importedAt?: string | null
  reviewedAt?: string | null
  reviewedBy?: string | null
  sourceRecordId?: string | null
  sourceUrl?: string | null
  sourceLicense?: string | null
  attribution?: string | null
  sourceMetadataJson?: string | null
}

interface ProductPage {
  content: MasterProduct[]
  number: number
  size: number
  totalElements: number
  totalPages: number
  last: boolean
}

interface ImportResult {
  sourceName: string
  sourceSha256: string
  sourceRows: number
  inserted: number
  updated: number
  unchanged: number
  rejected: number
  referenceOnly: boolean
  errors: string[]
}

interface ImportPreviewResult {
  sourceName: string
  sourceSha256: string
  sourceRows: number
  categories: number
  subcategories: number
  distinctBrands: number
  validRows: number
  rejectedRows: number
  rowsWithQualityWarnings: number
  warnings: string[]
  errors: string[]
}

interface CategoryOption {
  id: number
  name: string
  subcategories?: Array<{ id: number; name: string; slug: string }>
}

interface MasterProductLibraryProps {
  token: string
  categories: CategoryOption[]
  onDataChanged?: () => void
}

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session has expired. Sign in again.'
    if (error.status === 403) return 'Only an administrator can manage the master catalogue.'
    return error.message
  }
  return error instanceof Error ? error.message : 'Could not load the master product library.'
}

function statusLabel(status: ReviewStatus): string {
  if (status === 'ACTIVE') return 'Approved'
  if (status === 'HIDDEN') return 'Hidden'
  return 'Needs review'
}

function sourceValues(product: MasterProduct): Record<string, string> {
  if (!product.sourceMetadataJson) return {}
  try {
    const metadata = JSON.parse(product.sourceMetadataJson) as {
      sourceValues?: Record<string, string>
    }
    return metadata.sourceValues ?? {}
  } catch {
    return {}
  }
}

function formatDate(value?: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium' }).format(date)
}

function exportProducts(products: MasterProduct[]) {
  const columns: Array<[string, (product: MasterProduct) => string]> = [
    ['Product', (product) => product.name],
    ['Brand', (product) => product.brand ?? ''],
    ['Category', (product) => product.category ?? ''],
    ['Subcategory', (product) => product.subcategory ?? ''],
    ['Retail pack size', (product) => product.packSize ?? ''],
    ['GTIN', (product) => product.barcode ?? ''],
    ['Review status', (product) => statusLabel(product.status)],
    ['Source', (product) => product.catalogueSource ?? ''],
    ['Source record ID', (product) => product.sourceRecordId ?? ''],
  ]
  const escapeCell = (value: string) => '"' + value.replaceAll('"', '""') + '"'
  const csv = [
    columns.map(([label]) => escapeCell(label)).join(','),
    ...products.map((product) => columns.map(([, value]) => escapeCell(value(product))).join(',')),
  ].join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'apniko-master-product-library.csv'
  anchor.click()
  URL.revokeObjectURL(url)
}


export function MasterProductLibrary({
  token,
  categories,
  onDataChanged,
}: MasterProductLibraryProps) {
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(20)
  const [status, setStatus] = useState('ALL')
  const [category, setCategory] = useState('')
  const [subcategory, setSubcategory] = useState('')
  const [brand, setBrand] = useState('')
  const [searchDraft, setSearchDraft] = useState('')
  const [search, setSearch] = useState('')
  const [result, setResult] = useState<ProductPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)
  const [hideReasons, setHideReasons] = useState<Record<number, string>>({})
  const [file, setFile] = useState<File | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [previewResult, setPreviewResult] = useState<ImportPreviewResult | null>(null)
  const [previewedFile, setPreviewedFile] = useState<File | null>(null)
  const [importing, setImporting] = useState(false)
  const [importSummary, setImportSummary] = useState<ImportResult | null>(null)
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list')

  const loadProducts = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({
        status,
        page: String(page),
        size: String(pageSize),
      })
      if (search) params.set('q', search)
      if (category) params.set('category', category)
      if (subcategory) params.set('subcategory', subcategory)
      if (brand.trim()) params.set('brand', brand.trim())
      const next = await apiRequest<ProductPage>(
        '/api/admin/catalogue/review-queue?' + params.toString(),
        {},
        token,
      )
      if (page > 0 && next.content.length === 0 && page >= next.totalPages) {
        setPage(Math.max(0, next.totalPages - 1))
        return
      }
      setResult(next)
    } catch (loadError) {
      setError(messageFor(loadError))
    } finally {
      if (!quiet) setLoading(false)
    }
  }, [brand, category, subcategory, page, pageSize, search, status, token])

  useEffect(() => {
    void loadProducts()
  }, [loadProducts])

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSelectedIds([])
    setPage(0)
    setSearch(searchDraft.trim())
  }

  function clearFilters() {
    setSelectedIds([])
    setStatus('ALL')
    setCategory('')
    setSubcategory('')
    setBrand('')
    setSearch('')
    setSearchDraft('')
    setPage(0)
  }

  function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0] ?? null
    setFile(selected)
    setPreviewResult(null)
    setPreviewedFile(null)
    setImportSummary(null)
    setError('')
    setNotice('')
  }

  async function previewReferenceDataset() {
    if (!file) {
      setError('Choose the original packaged_foods_india.csv file first.')
      return
    }
    const body = new FormData()
    body.append('file', file)
    setPreviewing(true)
    setError('')
    setNotice('')
    setPreviewResult(null)
    setPreviewedFile(null)
    try {
      const preview = await apiRequest<ImportPreviewResult>(
        '/api/admin/catalogue/preview-mendeley-reference',
        { method: 'POST', body },
        token,
      )
      setPreviewResult(preview)
      setPreviewedFile(file)
      if (preview.rejectedRows === 0 && preview.validRows === preview.sourceRows) {
        setNotice('Preflight passed: all ' + preview.validRows + ' source rows passed validation. No catalogue records were changed.')
      } else {
        setNotice('Preflight found ' + preview.rejectedRows + ' rejected row(s). Resolve these before importing. No catalogue records were changed.')
      }
    } catch (previewError) {
      setError(messageFor(previewError))
    } finally {
      setPreviewing(false)
    }
  }

  async function importReferenceDataset() {
    if (!file) {
      setError('Choose the original packaged_foods_india.csv file first.')
      return
    }
    if (previewedFile !== file || !previewResult
      || previewResult.rejectedRows !== 0
      || previewResult.validRows !== previewResult.sourceRows) {
      setError('Run a successful preflight on this exact file before importing it.')
      return
    }
    const body = new FormData()
    body.append('file', file)
    setImporting(true)
    setError('')
    setNotice('')
    setImportSummary(null)
    try {
      const imported = await apiRequest<ImportResult>(
        '/api/admin/catalogue/import-mendeley-reference',
        { method: 'POST', body },
        token,
      )
      setImportSummary(imported)
      setNotice(
        'Reference import finished: ' + imported.inserted + ' new, '
        + imported.updated + ' updated, ' + imported.unchanged + ' unchanged, '
        + imported.rejected + ' rejected.',
      )
      setFile(null)
      setPreviewResult(null)
      setPreviewedFile(null)
      setStatus('ALL')
      setCategory('')
      setBrand('')
      setSearch('')
      setSearchDraft('')
      setPage(0)
      onDataChanged?.()
      await loadProducts(true)
    } catch (importError) {
      setError(messageFor(importError))
    } finally {
      setImporting(false)
    }
  }

  async function verifyRetailIdentity(event: FormEvent<HTMLFormElement>, product: MasterProduct) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const barcode = String(form.get('barcode') ?? '').trim()
    const packSize = String(form.get('packSize') ?? '').trim()
    const mrpText = String(form.get('mrp') ?? '').trim()
    const mrpSource = String(form.get('mrpSource') ?? '').trim()
    if (!barcode || !packSize) {
      setError('A verified barcode and retail pack size are required.')
      return
    }

    setBusyId(product.id)
    setError('')
    setNotice('')
    try {
      await apiRequest<MasterProduct>(
        '/api/admin/catalogue/products/' + product.id + '/retail-identity',
        {
          method: 'PATCH',
          body: JSON.stringify({
            barcode,
            packSize,
            mrp: mrpText ? Number(mrpText) : null,
            mrpSource: mrpText ? mrpSource : null,
          }),
        },
        token,
      )
      setNotice('Retail identity saved for ' + product.name + '. Review it and approve when the physical package has been checked.')
      await loadProducts(true)
    } catch (saveError) {
      setError(messageFor(saveError))
    } finally {
      setBusyId(null)
    }
  }

  async function hideProduct(event: FormEvent<HTMLFormElement>, product: MasterProduct) {
    event.preventDefault()
    const reason = hideReasons[product.id]?.trim() ?? ''
    if (!reason) {
      setError('Add a reason before hiding this product.')
      return
    }
    setBusyId(product.id)
    setError('')
    setNotice('')
    try {
      await apiRequest<MasterProduct>(
        '/api/admin/catalogue/products/' + product.id + '/review',
        { method: 'PATCH', body: JSON.stringify({ status: 'HIDDEN', reason }) },
        token,
      )
      setNotice(product.name + ' has been hidden from customer discovery.')
      setHideReasons((current) => {
        const next = { ...current }
        delete next[product.id]
        return next
      })
      await loadProducts(true)
    } catch (hideError) {
      setError(messageFor(hideError))
    } finally {
      setBusyId(null)
    }
  }

  async function approveProduct(product: MasterProduct) {
    if (!product.barcode?.trim() || !product.packSize?.trim()) {
      setError('Verify the physical retail barcode and pack size before publishing this product.')
      return
    }
    setBusyId(product.id)
    setError('')
    setNotice('')
    try {
      await apiRequest<MasterProduct>(
        '/api/admin/catalogue/products/' + product.id + '/review',
        { method: 'PATCH', body: JSON.stringify({ status: 'ACTIVE', reason: null }) },
        token,
      )
      setNotice(product.name + ' is approved. Existing shop listings with stock can now appear to customers.')
      await loadProducts(true)
    } catch (approveError) {
      setError(messageFor(approveError))
    } finally {
      setBusyId(null)
    }
  }

  const selectedCategory = categories.find((item) => item.name === category)

  return (
    <section className="master-library" aria-labelledby="master-library-heading">
      <div className="master-library__intro">
        <div>
          <p className="operations-eyebrow">SHARED PRODUCT DIRECTORY</p>
          <h2 id="master-library-heading">Product Catalog Admin</h2>
          <p>Manage shared product identity, source evidence and retail verification. Shop-specific prices and stock stay in each shop’s inventory.</p>
        </div>
        <div className="master-library__header-actions">
          <span className="master-library__total"><strong>{(result?.totalElements ?? 0).toLocaleString('en-IN')}</strong><span>products</span></span>
          <button type="button" className="master-library-primary-action" onClick={() => document.getElementById('admin-create-product-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>＋ Add Product</button>
          <details className="master-library-more-menu"><summary aria-label="More catalogue actions">⋮</summary><div><button type="button" onClick={() => void loadProducts()}>Refresh catalogue</button><button type="button" onClick={() => exportProducts(result?.content ?? [])} disabled={!result?.content.length}>Export current page</button></div></details>
        </div>
      </div>

      <details className="master-library-import">
        <summary><span>REFERENCE DATASET · VERSION 1</span><strong>Import the 852-row packaged-food reference catalogue</strong><small>Run a read-only preflight, inspect quality warnings and import reference-only records.</small></summary>
        <div className="master-library-import__content"><article>
        <div className="master-library-import__copy">
          <p className="operations-eyebrow">REFERENCE DATASET · VERSION 1</p>
          <h3>Load the 852-row Indian packaged-food reference catalogue</h3>
          <p>Upload the original CSV. First run a read-only preflight that checks its SHA-256 checksum, all 25 source columns, row identity and row-level import validation. The preflight writes nothing to the catalogue.</p>
          <p>This exact file contains 13 product categories, 198 subcategories and 264 distinct brand values. Original values and attribution are retained. Quality warnings remain visible for administrator review.</p>
          <p className="master-library-import__license">Source: Mendeley Data · CC BY 4.0 · DOI 10.17632/rhswn9z9xr.1</p>
        </div>
        <div className="master-library-import__actions">
          <label className="master-library-file">
            <span>Choose packaged_foods_india.csv</span>
            <input type="file" accept=".csv,text/csv" onChange={selectFile} disabled={importing || previewing} />
          </label>
          <button type="button" className="operations-button operations-button--secondary" onClick={() => void previewReferenceDataset()} disabled={!file || importing || previewing}>
            {previewing ? 'Checking source file…' : 'Preview import (no writes)'}
          </button>
          <button type="button" className="operations-button" onClick={() => void importReferenceDataset()} disabled={!file || importing || previewing || previewedFile !== file || !previewResult || previewResult.rejectedRows !== 0 || previewResult.validRows !== previewResult.sourceRows}>
            {importing ? 'Importing reference rows…' : 'Import 852 reference products'}
          </button>
          {file && <small>{file.name} · {(file.size / 1024).toFixed(0)} KB</small>}
          {previewedFile === file && previewResult && previewResult.rejectedRows === 0 && previewResult.validRows === previewResult.sourceRows
            ? <small>Preflight passed for this exact selected file. The import action is now enabled.</small>
            : <small>Import is locked until this selected file passes preflight with zero rejected rows.</small>}
        </div>
</article></div>
      </details>

      {previewResult && previewedFile === file && (
        <div className="master-library-import-preview" role="status">
          <strong>Read-only preflight: {previewResult.validRows} / {previewResult.sourceRows} rows valid</strong>
          <span>{previewResult.categories} categories · {previewResult.subcategories} subcategories · {previewResult.distinctBrands} distinct brands</span>
          <span>SHA-256: <code>{previewResult.sourceSha256}</code></span>
          <span>{previewResult.rowsWithQualityWarnings} row(s) have source-quality warnings. They remain in Needs review after import.</span>
          {previewResult.warnings.length > 0 && (
            <details>
              <summary>Review source-quality warnings ({previewResult.rowsWithQualityWarnings} rows)</summary>
              <ul>{previewResult.warnings.map((item, index) => <li key={index}>{item}</li>)}</ul>
            </details>
          )}
          {previewResult.rejectedRows > 0 && (
            <details open>
              <summary>Preflight rejected rows ({previewResult.rejectedRows}) — import is blocked</summary>
              <ul>{previewResult.errors.map((item, index) => <li key={index}>{item}</li>)}</ul>
            </details>
          )}
          {previewResult.rejectedRows === 0 && previewResult.validRows === previewResult.sourceRows
            && <small>No database writes occurred during this preview. Confirm source rights and the warnings above before importing.</small>}
        </div>
      )}

      {importSummary && (
        <div className="master-library-import-result" role="status">
          <strong>Import result: {importSummary.sourceRows} source rows checked</strong>
          <span>{importSummary.inserted} inserted · {importSummary.updated} updated · {importSummary.unchanged} unchanged · {importSummary.rejected} rejected</span>
          <small>Imported entries are reference-only and are not automatically published to customers.</small>
          {importSummary.rejected > 0 && (
            <details>
              <summary>View rejected row details ({importSummary.rejected})</summary>
              <ul>{importSummary.errors.map((item, index) => <li key={index}>{item}</li>)}</ul>
            </details>
          )}
        </div>
      )}

      {error && <div className="operations-alert operations-alert--error" role="alert">{error}</div>}
      {notice && <div className="operations-alert operations-alert--success" role="status">{notice}</div>}

      <div className="master-library-layout">
        <aside className="master-library-filters" aria-label="Catalogue filters">
          <div className="master-library-filters__heading"><h3>Filters</h3><span>☷</span></div>
          <div className="master-library-category-browser">
            <button type="button" className={!category ? 'is-active' : ''} onClick={() => { setCategory(''); setSubcategory(''); setPage(0) }}>All categories</button>
            {categories.map((item) => (
              <div className="master-library-category-browser__group" key={item.id}>
                <button type="button" className={category === item.name && !subcategory ? 'is-active' : ''} onClick={() => { setCategory(item.name); setSubcategory(''); setPage(0) }}>
                  <span>{item.name}</span><small>{item.subcategories?.length ?? 0}</small>
                </button>
                {category === item.name && item.subcategories?.length ? (
                  <div className="master-library-category-browser__children">
                    {item.subcategories.map((child) => (
                      <button type="button" key={child.id} className={subcategory === child.name ? 'is-active' : ''} onClick={() => { setSubcategory(child.name); setPage(0) }}>
                        {child.name}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
          <form onSubmit={submitSearch}>
            <label>
              Product name or brand
              <input value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} maxLength={100} placeholder="Search products…" />
            </label>
            <label>
              Category
              <select value={category} onChange={(event) => { setCategory(event.target.value); setSubcategory(''); setPage(0) }}>
                <option value="">All categories</option>
                {categories.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
              </select>
            </label>
            <label>
              Subcategory
              <select value={subcategory} onChange={(event) => { setSubcategory(event.target.value); setPage(0) }} disabled={!selectedCategory}>
                <option value="">All subcategories</option>
                {(selectedCategory?.subcategories ?? []).map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
              </select>
            </label>
            <label>
              Brand
              <input value={brand} onChange={(event) => { setBrand(event.target.value); setPage(0) }} maxLength={100} placeholder="Filter by brand" />
            </label>
            <label>
              Verification status
              <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(0); setSelectedIds([]) }}>
                <option value="ALL">All products</option>
                <option value="NEEDS_REVIEW">Needs review</option>
                <option value="ACTIVE">Approved</option>
                <option value="HIDDEN">Hidden</option>
              </select>
            </label>
            <button type="submit" className="operations-button">Apply filters</button>
            <button type="button" className="operations-button operations-button--secondary" onClick={clearFilters}>Clear filters</button>
          </form>
        </aside>

        <div className="master-library-table-panel">
          <div className="master-library-toolbar">
            <div className="master-library-toolbar__title"><strong>▦ &nbsp;Products ({(result?.totalElements ?? 0).toLocaleString('en-IN')})</strong><small>{selectedIds.length ? selectedIds.length + ' selected' : 'Master catalogue records'}</small></div>
            <div className="master-library-toolbar__controls">
              <label className="master-library-bulk-label">Bulk actions
                <select defaultValue="" onChange={(event) => { if (event.target.value === 'export' && result) exportProducts(result.content.filter((product) => selectedIds.includes(product.id))); event.target.value = '' }} disabled={selectedIds.length === 0}>
                  <option value="">Choose action</option><option value="export">Export selected ({selectedIds.length})</option>
                </select>
              </label>
              <button type="button" className="master-library-utility-button" onClick={() => exportProducts(result?.content ?? [])} disabled={!result?.content.length}>⇧ &nbsp;Export</button>
              <div className="master-library-view-toggle" role="group" aria-label="Product layout">
                <button type="button" aria-label="List view" aria-pressed={viewMode === 'list'} className={viewMode === 'list' ? 'is-active' : ''} onClick={() => setViewMode('list')}>☰</button>
                <button type="button" aria-label="Grid view" aria-pressed={viewMode === 'grid'} className={viewMode === 'grid' ? 'is-active' : ''} onClick={() => setViewMode('grid')}>▦</button>
              </div>
              <label>Rows
                <select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(0); setSelectedIds([]) }}>
                  <option value={10}>10</option><option value={20}>20</option><option value={50}>50</option><option value={100}>100</option>
                </select>
              </label>
            </div>
          </div>

          {loading ? (
            <div className="operations-state" role="status">Loading master catalogue…</div>
          ) : result?.content.length ? (
            <>
              <div className="master-library-table-wrap" data-view={viewMode}>
                <table className="master-library-table">
                  <thead>
                    <tr>
                      <th className="master-library-select-cell"><input type="checkbox" aria-label="Select all products on this page" checked={Boolean(result.content.length) && result.content.every((product) => selectedIds.includes(product.id))} onChange={(event) => setSelectedIds(event.target.checked ? result.content.map((product) => product.id) : [])} /></th>
                      <th>Product</th>
                      <th>Category</th>
                      <th>Source</th>
                      <th>Verification</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.content.map((product) => {
                      const values = sourceValues(product)
                      const sourceEntries = Object.entries(values)
                      return (
                        <tr key={product.id} className={selectedIds.includes(product.id) ? 'is-selected' : ''}>
                          <td className="master-library-select-cell"><input type="checkbox" aria-label={'Select ' + product.name} checked={selectedIds.includes(product.id)} onChange={(event) => setSelectedIds((current) => event.target.checked ? [...current, product.id] : current.filter((id) => id !== product.id))} /></td>
                          <td>
                            <div className="master-library-product"><span className="master-library-product__mark" aria-hidden="true">▧</span><div>
                              <strong>{product.name}</strong>
                              <span>{product.brand || 'Brand not recorded'}</span>
                              <small>{product.packSize || 'Retail pack size not verified'}{product.barcode ? ' · GTIN ' + product.barcode : ''}</small>
                            </div></div>
                          </td>
                          <td>
                            <div className="master-library-category">
                              <span className="master-library-category__pill">{product.category || 'Unclassified'}</span>
                              <small>{product.subcategory || 'No subcategory'}</small>
                            </div>
                          </td>
                          <td>
                            <div className="master-library-source">
                              <strong>{product.catalogueSource || 'Manual entry'}</strong>
                              <span>{product.sourceRecordId || '—'}</span>
                            </div>
                          </td>
                          <td>
                            <span className={'master-library-status master-library-status--' + (product.status ?? 'legacy').toLowerCase()}>
                              {statusLabel(product.status)}
                            </span>
                            <small className="master-library-status-note">
                              {product.barcode && product.packSize ? 'Retail identity recorded' : 'Barcode / pack size missing'}
                            </small>
                          </td>
                          <td>
                            <div className="master-library-actions">
                              <details className="master-library-row-menu">
                                <summary aria-label={'Actions for ' + product.name}>⋮</summary>
                                <div className="master-library-row-menu__content">
                              <details>
                                <summary>Source data</summary>
                                <div className="master-library-source-detail">
                                  <p><strong>Licence:</strong> {product.sourceLicense || 'Not recorded'}</p>
                                  <p><strong>Attribution:</strong> {product.attribution || 'Not recorded'}</p>
                                  <p><strong>Imported:</strong> {formatDate(product.importedAt)}</p>
                                  {product.sourceUrl && <p><a href={product.sourceUrl} target="_blank" rel="noreferrer">Open original source ↗</a></p>}
                                  <dl>
                                    {sourceEntries.map(([key, value]) => (
                                      <div key={key}><dt>{key.replaceAll('_', ' ')}</dt><dd>{value || '—'}</dd></div>
                                    ))}
                                  </dl>
                                </div>
                              </details>
                              {product.status !== 'ACTIVE' && (
                                <details>
                                  <summary>Verify SKU</summary>
                                  <form onSubmit={(event) => void verifyRetailIdentity(event, product)}>
                                    <label>Retail barcode / GTIN<input name="barcode" inputMode="numeric" pattern="([0-9]{8}|[0-9]{12}|[0-9]{13}|[0-9]{14})" maxLength={14} defaultValue={product.barcode ?? ''} required /></label>
                                    <label>Actual pack size<input name="packSize" maxLength={80} defaultValue={product.packSize ?? ''} placeholder="e.g. 100 g, 500 ml" required /></label>
                                    <label>Printed MRP (optional)<input name="mrp" type="number" min="0.01" step="0.01" defaultValue="" /></label>
                                    <label>MRP source<select name="mrpSource" defaultValue=""><option value="">Not recorded</option><option value="pack">Physical pack</option><option value="brand">Brand supplied</option><option value="gov">Government source</option></select></label>
                                    <button type="submit" className="operations-button operations-button--secondary" disabled={busyId === product.id}>
                                      {busyId === product.id ? 'Saving…' : 'Save verified details'}
                                    </button>
                                  </form>
                                </details>
                              )}
                              {product.status !== 'ACTIVE' && product.barcode && product.packSize && (
                                <button type="button" className="operations-button" disabled={busyId === product.id} onClick={() => void approveProduct(product)}>
                                  {busyId === product.id ? 'Saving…' : 'Approve & publish'}
                                </button>
                              )}
                              {product.status !== 'HIDDEN' && (
                                <details className="master-library-hide">
                                  <summary>Hide product</summary>
                                  <form onSubmit={(event) => void hideProduct(event, product)}>
                                    <label>Reason for hiding
                                      <textarea
                                        value={hideReasons[product.id] ?? ''}
                                        onChange={(event) => setHideReasons((current) => ({
                                          ...current,
                                          [product.id]: event.target.value,
                                        }))}
                                        maxLength={500}
                                        rows={2}
                                        required
                                        placeholder="Why should this item stay out of the shared catalogue?"
                                      />
                                    </label>
                                    <button type="submit" className="operations-button operations-button--secondary" disabled={busyId === product.id || !(hideReasons[product.id] ?? '').trim()}>
                                      {busyId === product.id ? 'Saving…' : 'Confirm hide'}
                                    </button>
                                  </form>
                                </details>
                              )}
                                </div>
                              </details>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <div className="master-library-pagination">
                <span>Showing {result.number * result.size + 1}–{Math.min(result.number * result.size + result.content.length, result.totalElements)} of {result.totalElements} products</span>
                <div>
                  <button type="button" className="operations-button operations-button--secondary" disabled={result.number <= 0 || loading} onClick={() => { setSelectedIds([]); setPage((value) => Math.max(0, value - 1)) }}>Previous</button>
                  <strong>{result.number + 1} / {Math.max(result.totalPages, 1)}</strong>
                  <button type="button" className="operations-button operations-button--secondary" disabled={result.last || loading} onClick={() => { setSelectedIds([]); setPage((value) => value + 1) }}>Next</button>
                </div>
              </div>
            </>
          ) : (
            <div className="master-library-empty">
              <h3>No products match these filters</h3>
              <p>Import the 852-row reference CSV above or clear the filters to see the master product library.</p>
            </div>
          )}
        </div>
      </div>
      <p className="master-library-footnote">Mendeley serving size and source price are retained as reference data only. They are not retail pack size, printed MRP or a shop's selling price. Only an administrator-approved retail variant can appear to customers.</p>
    </section>
  )
}
