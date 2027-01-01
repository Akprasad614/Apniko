import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, apiRequest } from '../../lib/api'
import '../admin/master-product-library.css'
import './shopkeeper-master-product-library.css'

interface CategoryOption {
  id: number
  name: string
  subcategories?: Array<{ id: number; name: string; slug?: string }>
}

interface MasterProduct {
  id: number
  name: string
  brand?: string | null
  barcode?: string | null
  packSize?: string | null
  category?: string | null
  subcategory?: string | null
  mrp?: number | null
  catalogueReviewStatus?: 'NEEDS_REVIEW' | 'ACTIVE' | 'HIDDEN' | null
  catalogueSource?: string | null
}

interface ProductPage {
  content: MasterProduct[]
  number: number
  size: number
  totalElements: number
  totalPages: number
  last: boolean
}

interface ShopkeeperMasterProductLibraryProps {
  token: string
  shopId: number
  onBack: () => void
  onAdded: () => void
}

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session has expired. Sign in again.'
    if (error.status === 403) return 'This account cannot access the selected shop.'
    return error.message
  }
  return error instanceof Error ? error.message : 'Could not load the master product library.'
}

function reviewLabel(status?: MasterProduct['catalogueReviewStatus']): string {
  if (status === 'HIDDEN') return 'Hidden by administrator'
  return status === 'NEEDS_REVIEW' ? 'Reference · review required' : 'Approved retail product'
}

export function ShopkeeperMasterProductLibrary({
  token,
  shopId,
  onBack,
  onAdded,
}: ShopkeeperMasterProductLibraryProps) {
  const [categories, setCategories] = useState<CategoryOption[]>([])
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(10)
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list')
  const [category, setCategory] = useState('')
  const [subcategory, setSubcategory] = useState('')
  const [brand, setBrand] = useState('')
  const [searchDraft, setSearchDraft] = useState('')
  const [search, setSearch] = useState('')
  const [result, setResult] = useState<ProductPage | null>(null)
  const [selectedProduct, setSelectedProduct] = useState<MasterProduct | null>(null)
  const [price, setPrice] = useState('')
  const [stock, setStock] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadProducts = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({
        page: String(page),
        size: String(pageSize),
      })
      if (search) params.set('q', search)
      if (category) params.set('category', category)
      if (subcategory) params.set('subcategory', subcategory)
      if (brand.trim()) params.set('brand', brand.trim())
      const next = await apiRequest<ProductPage>(
        '/api/shopkeeper/shops/' + shopId + '/catalogue?' + params.toString(),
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
  }, [brand, category, page, pageSize, search, shopId, subcategory, token])

  useEffect(() => {
    let active = true
    void apiRequest<CategoryOption[]>('/api/catalogue/categories', {}, token)
      .then((items) => { if (active) setCategories(items) })
      .catch((categoryError: unknown) => { if (active) setError(messageFor(categoryError)) })
    return () => { active = false }
  }, [token])

  useEffect(() => {
    void loadProducts()
  }, [loadProducts])

  const selectedCategory = categories.find((item) => item.name === category)
  const selectedSubcategories = selectedCategory?.subcategories ?? []

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPage(0)
    setSearch(searchDraft.trim())
  }

  function chooseCategory(value: string) {
    setCategory(value)
    setSubcategory('')
    setPage(0)
  }

  function clearFilters() {
    setCategory('')
    setSubcategory('')
    setBrand('')
    setSearch('')
    setSearchDraft('')
    setPage(0)
    setSelectedProduct(null)
  }

  async function addToInventory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedProduct) {
      setError('Select a product from the master library first.')
      return
    }
    const sellingPrice = Number(price)
    const openingStock = Number(stock)
    if (!price.trim() || !Number.isFinite(sellingPrice) || sellingPrice < 0
      || !stock.trim() || !Number.isInteger(openingStock) || openingStock < 0) {
      setError('Enter a non-negative shop selling price and a whole-number opening stock quantity.')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await apiRequest(
        '/api/shopkeeper/shops/' + shopId + '/inventory',
        {
          method: 'POST',
          body: JSON.stringify({
            productId: selectedProduct.id,
            price: sellingPrice,
            stockQuantity: openingStock,
          }),
        },
        token,
      )
      setNotice(selectedProduct.name + ' was added to this shop with your price and stock.')
      setSelectedProduct(null)
      setPrice('')
      setStock('')
      await loadProducts(true)
      onAdded()
    } catch (saveError) {
      setError(messageFor(saveError))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="master-library shopkeeper-master-library" aria-labelledby="shopkeeper-master-library-heading">
      <div className="master-library__intro">
        <div>
          <p className="operations-eyebrow">SHARED PRODUCT DIRECTORY</p>
          <h2 id="shopkeeper-master-library-heading">Product Catalog</h2>
          <p>Browse the same master catalogue used by Admin. Select what this shop stocks, then enter your own selling price and quantity.</p>
        </div>
        <div className="master-library__header-actions">
          <span className="master-library__total"><strong>{(result?.totalElements ?? 0).toLocaleString('en-IN')}</strong><span>products available</span></span>
          <button type="button" className="master-library-primary-action" disabled={!selectedProduct} onClick={() => document.getElementById('shopkeeper-master-selection')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>＋ Set price & stock</button>
          <button type="button" className="master-library-utility-button" onClick={onBack}>Back to inventory</button>
        </div>
      </div>

      {error && <div className="operations-alert operations-alert--error" role="alert">{error}</div>}
      {notice && <div className="operations-alert operations-alert--success" role="status">{notice}</div>}

      <div className="master-library-layout">
        <aside className="master-library-filters" aria-label="Master catalogue filters">
          <div className="master-library-filters__heading"><h3>Filters</h3><span>☷</span></div>
          <form onSubmit={applyFilters}>
            <label>
              Product name or brand
              <input type="search" value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} maxLength={100} placeholder="Search products…" />
            </label>
            <label>
              Category
              <select value={category} onChange={(event) => chooseCategory(event.target.value)}>
                <option value="">All categories</option>
                {categories.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
              </select>
            </label>
            <label>
              Subcategory
              <select value={subcategory} onChange={(event) => { setSubcategory(event.target.value); setPage(0) }} disabled={!selectedCategory}>
                <option value="">All subcategories</option>
                {selectedSubcategories.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}
              </select>
            </label>
            <label>
              Brand
              <input value={brand} onChange={(event) => { setBrand(event.target.value); setPage(0) }} maxLength={100} placeholder="Filter by brand" />
            </label>
            <button type="submit" className="operations-button">Apply filters</button>
            <button type="button" className="operations-button operations-button--secondary" onClick={clearFilters}>Clear filters</button>
          </form>
        </aside>

        <div className="master-library-table-panel">
          <div className="master-library-toolbar">
            <div className="master-library-toolbar__title"><strong>▦ &nbsp;Products ({(result?.totalElements ?? 0).toLocaleString('en-IN')})</strong><small>Available to add to {shopId ? 'this shop' : 'your shop'}</small></div>
            <div className="master-library-toolbar__controls">
              <div className="master-library-view-toggle" role="group" aria-label="Product layout">
                <button type="button" aria-label="List view" aria-pressed={viewMode === 'list'} className={viewMode === 'list' ? 'is-active' : ''} onClick={() => setViewMode('list')}>☰</button>
                <button type="button" aria-label="Grid view" aria-pressed={viewMode === 'grid'} className={viewMode === 'grid' ? 'is-active' : ''} onClick={() => setViewMode('grid')}>▦</button>
              </div>
              <label>Rows
                <select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(0) }}>
                  <option value={10}>10</option><option value={20}>20</option><option value={50}>50</option>
                </select>
              </label>
              <button type="button" className="master-library-utility-button" onClick={() => void loadProducts()} disabled={loading}>↻ Refresh</button>
            </div>
          </div>

          {loading ? (
            <div className="operations-state" role="status">Loading master product library…</div>
          ) : result?.content.length ? (
            <>
              <div className="master-library-table-wrap" data-view={viewMode}>
                <table className="master-library-table">
                  <thead>
                    <tr><th>Product</th><th>Category</th><th>Source</th><th>Verification</th><th>Action</th></tr>
                  </thead>
                  <tbody>
                    {result.content.map((product) => {
                      const selected = selectedProduct?.id === product.id
                      const referenceOnly = product.catalogueReviewStatus === 'NEEDS_REVIEW'
                      const verificationClass = product.catalogueReviewStatus === 'HIDDEN' ? 'hidden' : referenceOnly ? 'needs_review' : 'active'
                      return (
                        <tr key={product.id}>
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
                              <span>Master catalogue</span>
                            </div>
                          </td>
                          <td>
                            <span className={'master-library-status master-library-status--' + verificationClass}>
                              {reviewLabel(product.catalogueReviewStatus)}
                            </span>
                          </td>
                          <td>
                            <div className="master-library-actions">
                              <details className="master-library-row-menu">
                                <summary aria-label={'Actions for ' + product.name}>⋮</summary>
                                <div className="master-library-row-menu__content">
                                  <button type="button" className="master-library-row-action" aria-pressed={selected} onClick={() => { setSelectedProduct(product); setPrice(''); setStock(''); setError('') }}>
                                    {selected ? 'Selected' : 'Select product'}
                                  </button>
                                  <span className="master-library-row-menu__hint">Shop-specific price and stock are entered after selection.</span>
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
                  <button type="button" className="operations-button operations-button--secondary" disabled={result.number <= 0 || loading} onClick={() => setPage((value) => Math.max(0, value - 1))}>Previous</button>
                  <strong>{result.number + 1} / {Math.max(result.totalPages, 1)}</strong>
                  <button type="button" className="operations-button operations-button--secondary" disabled={result.last || loading} onClick={() => setPage((value) => value + 1)}>Next</button>
                </div>
              </div>
            </>
          ) : (
            <div className="master-library-empty">
              <h3>No products available to add</h3>
              <p>{search || category || subcategory || brand ? 'Try another name, brand or category.' : 'Ask an administrator to load the verified 852-row reference dataset.'}</p>
            </div>
          )}
        </div>
      </div>

      {selectedProduct && (
        <section id="shopkeeper-master-selection" className="shopkeeper-master-library__selection" aria-labelledby="shopkeeper-master-selection-heading">
          <div>
            <p className="operations-eyebrow">YOUR SHOP LISTING</p>
            <h3 id="shopkeeper-master-selection-heading">{selectedProduct.name}</h3>
            <p>{selectedProduct.brand || 'Brand not recorded'} · {selectedProduct.category || 'Unclassified'} / {selectedProduct.subcategory || 'No subcategory'}</p>
            {selectedProduct.catalogueReviewStatus === 'NEEDS_REVIEW' && (
              <div className="shopkeeper-reference-notice" role="note">
                <strong>Reference product — not yet customer-visible</strong>
                <p>You can record your shop’s own price and stock now. This item remains unavailable in customer search until an administrator verifies the actual retail barcode and pack size and approves it.</p>
              </div>
            )}
          </div>
          <form className="master-library-actions shopkeeper-master-library__listing-form" onSubmit={(event) => void addToInventory(event)}>
            <label>Shop selling price (₹)<input type="number" min="0" max="1000000" step="0.01" required value={price} onChange={(event) => setPrice(event.target.value)} placeholder="Enter this shop’s price" /></label>
            <label>Opening stock (units)<input type="number" min="0" max="1000000" step="1" required value={stock} onChange={(event) => setStock(event.target.value)} placeholder="Enter quantity" /></label>
            <button type="submit" className="operations-button" disabled={saving}>{saving ? 'Adding to inventory…' : 'Add to this shop’s inventory'}</button>
            <button type="button" className="operations-button operations-button--secondary" onClick={() => { setSelectedProduct(null); setPrice(''); setStock('') }}>Cancel selection</button>
          </form>
        </section>
      )}
      <p className="master-library-footnote">Master identity and source records are shared. Your selling price, opening stock and availability belong only to the selected shop. Reference-only products remain hidden from customers until administrator approval.</p>
    </section>
  )
}
