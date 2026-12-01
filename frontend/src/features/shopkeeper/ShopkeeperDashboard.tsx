import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/AuthProvider'
import { Button } from '../../components/Button'
import { ApiError, apiRequest } from '../../lib/api'
import {
  canAcceptShopkeeperOrderWithSavedFulfilment,
  canCancelShopkeeperOrder,
  canRejectShopkeeperOrder,
  canSaveShopkeeperOrderFulfilment,
  analyticsBarPercent,
  buildShopkeeperAnalyticsDateRange,
  formatInventoryMovement,
  formatShopkeeperRupees,
  formatShopkeeperStatus,
  nextShopkeeperOrderStatus,
} from './shopkeeper'
import type {
  InventoryMovement,
  ShopkeeperInventoryItem,
  ShopkeeperOrder,
  ShopkeeperOrderHistory,
  ShopkeeperProduct,
  ShopkeeperShop,
  ShopkeeperAnalyticsOverview,
  ShopkeeperDailyAnalytics,
  ShopkeeperTopProductAnalytics,
  ShopkeeperReplenishmentRecommendation,
  ShopkeeperAnalyticsPeriod,
  ShopDeliveryMode,
} from './shopkeeper'
import './shopkeeper-dashboard.css'
import { NotificationCenter } from '../shared/NotificationCenter'
import { ShopkeeperKhathaWorkspace } from './ShopkeeperKhathaWorkspace'
import { ShopkeeperMasterProductLibrary } from './ShopkeeperMasterProductLibrary'

type DashboardTab = 'overview' | 'orders' | 'inventory' | 'library' | 'analytics' | 'khatha'
interface CatalogueProductPage {
  content: ShopkeeperProduct[]
  number: number
  last: boolean
  totalElements: number
  totalPages: number
}

interface ShopkeeperCatalogueCategory {
  id: number
  name: string
  subcategories: Array<{ id: number; name: string; slug: string }>
}
type OrderFilter = 'ALL' | 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'READY' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED'

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Your session has expired. Sign in again to continue.'
    if (error.status === 403) return 'This account cannot access this shop or its records.'
    return error.message
  }
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

function formatDateTime(value?: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

export function ShopkeeperDashboard() {
  const { session, signOut } = useAuth()
  const token = session?.token ?? ''
  const [shops, setShops] = useState<ShopkeeperShop[]>([])
  const [selectedShopId, setSelectedShopId] = useState<number | null>(null)
  const [orders, setOrders] = useState<ShopkeeperOrder[]>([])
  const [inventory, setInventory] = useState<ShopkeeperInventoryItem[]>([])
  const [catalogue, setCatalogue] = useState<ShopkeeperProduct[]>([])
  const [tab, setTab] = useState<DashboardTab>('overview')
  const [orderFilter, setOrderFilter] = useState<OrderFilter>('ALL')
  const [search, setSearch] = useState('')
  const [loadingShops, setLoadingShops] = useState(true)
  const [loadingOrders, setLoadingOrders] = useState(false)
  const [loadingInventory, setLoadingInventory] = useState(false)
  const [catalogueLoading, setCatalogueLoading] = useState(false)
  const [cataloguePage, setCataloguePage] = useState(0)
  const [catalogueHasMore, setCatalogueHasMore] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busyKey, setBusyKey] = useState('')
  const [fulfilmentDrafts, setFulfilmentDrafts] = useState<Record<number, ShopDeliveryMode | ''>>({})
  const [expandedOrderId, setExpandedOrderId] = useState<number | null>(null)
  const [historyByOrder, setHistoryByOrder] = useState<Record<number, ShopkeeperOrderHistory[]>>({})
  const [historyLoadingId, setHistoryLoadingId] = useState<number | null>(null)
  const [historyError, setHistoryError] = useState('')
  const [confirmAction, setConfirmAction] = useState<{ orderId: number; action: 'reject' | 'cancel' } | null>(null)
  const [actionReason, setActionReason] = useState('')
  const [showAddInventory, setShowAddInventory] = useState(false)
  const [newProductId, setNewProductId] = useState('')
  const [catalogueSearch, setCatalogueSearch] = useState('')
  const [catalogueCategory, setCatalogueCategory] = useState('')
  const [catalogueCategories, setCatalogueCategories] = useState<ShopkeeperCatalogueCategory[]>([])
  const [newPrice, setNewPrice] = useState('')
  const [newStock, setNewStock] = useState('')
  const [editingItem, setEditingItem] = useState<ShopkeeperInventoryItem | null>(null)
  const [editPrice, setEditPrice] = useState('')
  const [editStock, setEditStock] = useState('')
  const [editAvailable, setEditAvailable] = useState(true)
  const [restockItem, setRestockItem] = useState<ShopkeeperInventoryItem | null>(null)
  const [restockQuantity, setRestockQuantity] = useState('')
  const [restockNote, setRestockNote] = useState('')
  const [movementItem, setMovementItem] = useState<ShopkeeperInventoryItem | null>(null)
  const [movements, setMovements] = useState<InventoryMovement[]>([])
  const [movementLoading, setMovementLoading] = useState(false)
  const [lowStockOnly, setLowStockOnly] = useState(false)
  const [analyticsPeriod, setAnalyticsPeriod] = useState<ShopkeeperAnalyticsPeriod>(7)
  const [analyticsOverview, setAnalyticsOverview] = useState<ShopkeeperAnalyticsOverview | null>(null)
  const [analyticsDaily, setAnalyticsDaily] = useState<ShopkeeperDailyAnalytics[]>([])
  const [analyticsTopProducts, setAnalyticsTopProducts] = useState<ShopkeeperTopProductAnalytics[]>([])
  const [replenishmentRecommendations, setReplenishmentRecommendations] = useState<ShopkeeperReplenishmentRecommendation[]>([])
  const [replenishmentError, setReplenishmentError] = useState('')
  const [analyticsLoading, setAnalyticsLoading] = useState(false)
  const [analyticsError, setAnalyticsError] = useState('')
  const [newShopName, setNewShopName] = useState('')
  const [newShopPhone, setNewShopPhone] = useState('')
  const [newShopAddress, setNewShopAddress] = useState('')
  const [newShopLatitude, setNewShopLatitude] = useState('')
  const [newShopLongitude, setNewShopLongitude] = useState('')

  const selectedShop = useMemo(
    () => shops.find((shop) => shop.id === selectedShopId) ?? null,
    [shops, selectedShopId],
  )

  const selectedShopOrders = useMemo(
    () => orders.filter((order) => order.shop?.id === selectedShopId),
    [orders, selectedShopId],
  )

  const visibleOrders = useMemo(() => {
    const filtered = orderFilter === 'ALL'
      ? selectedShopOrders
      : selectedShopOrders.filter((order) => order.status === orderFilter)
    return [...filtered].sort((left, right) => right.id - left.id)
  }, [selectedShopOrders, orderFilter])

  const visibleInventory = useMemo(() => {
    const term = search.trim().toLowerCase()
    return inventory.filter((item) => {
      const matchesSearch = !term
        || item.productName.toLowerCase().includes(term)
        || (item.category ?? '').toLowerCase().includes(term)
      const matchesStock = !lowStockOnly || item.lowStock || item.stockQuantity <= item.lowStockThreshold
      return matchesSearch && matchesStock
    }).sort((left, right) => left.productName.localeCompare(right.productName))
  }, [inventory, lowStockOnly, search])

  const pendingOrders = selectedShopOrders.filter((order) => order.status === 'PLACED').length
  const activeOrders = selectedShopOrders.filter((order) => ['ACCEPTED', 'PREPARING'].includes(order.status)).length
  const readyOrders = selectedShopOrders.filter((order) => order.status === 'READY').length
  const deliveredSales = selectedShopOrders
    .filter((order) => order.status === 'DELIVERED')
    .reduce((total, order) => total + order.totalAmount, 0)
  const lowStockCount = inventory.filter((item) => item.lowStock || item.stockQuantity <= item.lowStockThreshold).length

  const loadShops = useCallback(async () => {
    setLoadingShops(true)
    setError('')
    try {
      const result = await apiRequest<ShopkeeperShop[]>('/api/shopkeeper/shops', {}, token)
      setShops(result)
      setSelectedShopId((current) => {
        if (current !== null && result.some((shop) => shop.id === current)) return current
        return result.find((shop) => shop.active)?.id ?? result[0]?.id ?? null
      })
    } catch (loadError) {
      setError(messageFor(loadError))
    } finally {
      setLoadingShops(false)
    }
  }, [token])

  function captureShopLocation() {
    if (!navigator.geolocation) {
      setError('This browser does not support location access. You can enter the shop coordinates manually.')
      return
    }

    setBusyKey('shop-location-capture')
    setError('')
    setNotice('')
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setNewShopLatitude(position.coords.latitude.toFixed(6))
        setNewShopLongitude(position.coords.longitude.toFixed(6))
        setNotice('Current device location captured. Confirm the pin is at your shop before registering.')
        setBusyKey('')
      },
      (locationError) => {
        setError(locationError.code === locationError.PERMISSION_DENIED
          ? 'Location permission was denied. Enter the shop coordinates manually if you want to add a map pin.'
          : 'Could not read this device location. Try again or enter the coordinates manually.')
        setBusyKey('')
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  }

  async function registerShop(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = newShopName.trim()
    const phone = newShopPhone.trim()
    const address = newShopAddress.trim()
    const hasLatitude = newShopLatitude.trim().length > 0
    const hasLongitude = newShopLongitude.trim().length > 0

    if (hasLatitude !== hasLongitude) {
      setError('Enter both latitude and longitude, or leave both empty.')
      return
    }

    const latitude = Number(newShopLatitude)
    const longitude = Number(newShopLongitude)
    if (hasLatitude && (
      !Number.isFinite(latitude) || latitude < -90 || latitude > 90
      || !Number.isFinite(longitude) || longitude < -180 || longitude > 180
    )) {
      setError('Enter valid coordinates: latitude -90 to 90 and longitude -180 to 180.')
      return
    }

    setBusyKey('shop-create')
    setError('')
    setNotice('')
    try {
      const created = await apiRequest<ShopkeeperShop>(
        '/api/shopkeeper/shops',
        {
          method: 'POST',
          body: JSON.stringify({
            name,
            phone,
            address,
            ...(hasLatitude ? { latitude, longitude } : {}),
          }),
        },
        token,
      )
      setNewShopName('')
      setNewShopPhone('')
      setNewShopAddress('')
      setNewShopLatitude('')
      setNewShopLongitude('')
      setNotice(created.name + ' has been registered and linked to your shopkeeper account.')
      await loadShops()
    } catch (createError) {
      setError(messageFor(createError))
    } finally {
      setBusyKey('')
    }
  }

  const loadOrders = useCallback(async (quiet = false) => {
    if (!quiet) setLoadingOrders(true)
    try {
      const result = await apiRequest<ShopkeeperOrder[]>('/api/shopkeeper/orders', {}, token)
      setOrders([...result].sort((left, right) => right.id - left.id))
    } catch (loadError) {
      setError(messageFor(loadError))
    } finally {
      if (!quiet) setLoadingOrders(false)
    }
  }, [token])

  const loadInventory = useCallback(async (shopId: number, quiet = false) => {
    if (!quiet) setLoadingInventory(true)
    try {
      const result = await apiRequest<ShopkeeperInventoryItem[]>(
        `/api/shopkeeper/shops/${shopId}/inventory`,
        {},
        token,
      )
      setInventory(result)
    } catch (loadError) {
      setError(messageFor(loadError))
    } finally {
      if (!quiet) setLoadingInventory(false)
    }
  }, [token])

  const loadAnalytics = useCallback(async () => {
    if (selectedShopId === null) return

    setAnalyticsLoading(true)
    setAnalyticsError('')
    const range = buildShopkeeperAnalyticsDateRange(analyticsPeriod)
    const rangeParams = new URLSearchParams(range)
    const productParams = new URLSearchParams({ ...range, shopId: String(selectedShopId), limit: '8' })

    try {
      const results = await Promise.allSettled([
        apiRequest<ShopkeeperAnalyticsOverview>(
          '/api/shopkeeper/analytics/overview?' + rangeParams.toString(), {}, token,
        ),
        apiRequest<ShopkeeperDailyAnalytics[]>(
          '/api/shopkeeper/analytics/daily?' + rangeParams.toString(), {}, token,
        ),
        apiRequest<ShopkeeperTopProductAnalytics[]>(
          '/api/shopkeeper/analytics/top-products?' + productParams.toString(), {}, token,
        ),
        apiRequest<ShopkeeperReplenishmentRecommendation[]>(
          '/api/shopkeeper/insights/replenishment?shopId=' + selectedShopId + '&historyDays=28&leadTimeDays=3',
          {},
          token,
        ),
      ] as const)

      const failures: string[] = []
      if (results[0].status === 'fulfilled') setAnalyticsOverview(results[0].value)
      else failures.push(messageFor(results[0].reason))
      if (results[1].status === 'fulfilled') setAnalyticsDaily(results[1].value)
      else failures.push(messageFor(results[1].reason))
      if (results[2].status === 'fulfilled') setAnalyticsTopProducts(results[2].value)
      else failures.push(messageFor(results[2].reason))
      if (results[3].status === 'fulfilled') {
        setReplenishmentRecommendations(results[3].value)
        setReplenishmentError('')
      } else {
        setReplenishmentError(messageFor(results[3].reason))
      }
      setAnalyticsError(failures.join(' '))
    } catch (loadError) {
      setAnalyticsError(messageFor(loadError))
    } finally {
      setAnalyticsLoading(false)
    }
  }, [analyticsPeriod, selectedShopId, token])

  useEffect(() => {
    void loadShops()
  }, [loadShops])

  useEffect(() => {
    void loadOrders()
    const intervalId = window.setInterval(() => void loadOrders(true), 20000)
    return () => window.clearInterval(intervalId)
  }, [loadOrders])

  useEffect(() => {
    if (selectedShopId === null) {
      setInventory([])
      return
    }
    void loadInventory(selectedShopId)
  }, [loadInventory, selectedShopId])

  useEffect(() => {
    if (tab === 'analytics' && selectedShopId !== null) void loadAnalytics()
  }, [loadAnalytics, selectedShopId, tab])

  async function loadCataloguePage(
    page: number,
    append: boolean,
    query: string,
    category = catalogueCategory,
  ) {
    if (selectedShopId === null) return
    setCatalogueLoading(true)
    setError('')
    if (!append) setNewProductId('')
    try {
      const params = new URLSearchParams({
        page: String(page),
        size: '24',
      })
      if (query.trim()) params.set('q', query.trim())
      if (category.trim()) params.set('category', category.trim())
      const result = await apiRequest<CatalogueProductPage>(
        `/api/shopkeeper/shops/${selectedShopId}/catalogue?${params.toString()}`,
        {},
        token,
      )
      setCatalogue((current) => {
        if (!append) return result.content
        const byId = new Map(current.map((product) => [product.id, product]))
        result.content.forEach((product) => byId.set(product.id, product))
        return [...byId.values()]
      })
      setCataloguePage(result.number)
      setCatalogueHasMore(!result.last)
      if (!append && result.content.length) {
        setNewProductId(String(result.content[0]?.id))
      }
    } catch (loadError) {
      setError(messageFor(loadError))
      if (!append) setCatalogue([])
    } finally {
      setCatalogueLoading(false)
    }
  }

  async function openAddInventory() {
    setShowAddInventory(false)
    setTab('library')
    setError('')
    setNotice('')
  }

  async function saveOrderFulfilment(
    order: ShopkeeperOrder,
    selectedDeliveryMode: ShopDeliveryMode,
  ) {
    const hasAddress = Boolean(order.deliveryAddress?.addressLine1?.trim())
    if (order.status !== 'PLACED') {
      setError('Fulfilment can only be saved while this order is awaiting acceptance.')
      return
    }
    if (selectedDeliveryMode !== 'CUSTOMER_PICKUP' && !hasAddress) {
      setError('This order has no saved delivery address. Choose Customer Pickup or ask the customer to add an address.')
      return
    }

    setBusyKey(`order-${order.id}`)
    setError('')
    setNotice('')
    try {
      const params = new URLSearchParams({ deliveryMode: selectedDeliveryMode })
      const savedOrder = await apiRequest<ShopkeeperOrder>(
        `/api/shopkeeper/orders/${order.id}/fulfilment?${params.toString()}`,
        { method: 'PUT' },
        token,
      )
      setOrders((current) => current.map((existing) => existing.id === order.id
        ? { ...existing, deliveryMode: savedOrder.deliveryMode ?? selectedDeliveryMode }
        : existing))
      setFulfilmentDrafts((current) => {
        const next = { ...current }
        delete next[order.id]
        return next
      })
      setNotice(`Fulfilment saved for order #${order.id}: ${formatShopkeeperStatus(selectedDeliveryMode)}.`)
    } catch (actionError) {
      setError(messageFor(actionError))
    } finally {
      setBusyKey('')
    }
  }

  async function updateOrderStatus(
    order: ShopkeeperOrder,
    status: string,
  ) {
    if (status === 'ACCEPTED') {
      if (!order.deliveryMode) {
        setError('Save a fulfilment method for this order before accepting it.')
        return
      }
      const hasAddress = Boolean(order.deliveryAddress?.addressLine1?.trim())
      if (order.deliveryMode !== 'CUSTOMER_PICKUP' && !hasAddress) {
        setError('This order has no saved delivery address. Choose Customer Pickup or ask the customer to add an address.')
        return
      }
    }

    setBusyKey(`order-${order.id}`)
    setError('')
    setNotice('')
    try {
      const params = new URLSearchParams({ status })
      await apiRequest<ShopkeeperOrder>(
        `/api/shopkeeper/orders/${order.id}/status?${params.toString()}`,
        { method: 'PUT' },
        token,
      )
      setFulfilmentDrafts((current) => {
        const next = { ...current }
        delete next[order.id]
        return next
      })
      setNotice(status === 'ACCEPTED' && order.deliveryMode
        ? `Order #${order.id} accepted for ${formatShopkeeperStatus(order.deliveryMode)}.`
        : `Order #${order.id} moved to ${formatShopkeeperStatus(status)}.`)
      await loadOrders(true)
    } catch (actionError) {
      setError(messageFor(actionError))
      await loadOrders(true)
    } finally {
      setBusyKey('')
    }
  }

  async function confirmOrderAction() {
    if (!confirmAction) return
    const { orderId, action } = confirmAction
    setBusyKey(`order-${orderId}`)
    setError('')
    setNotice('')
    try {
      await apiRequest<ShopkeeperOrder>(
        `/api/shopkeeper/orders/${orderId}/${action === 'reject' ? 'reject' : 'cancel'}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            reason: actionReason.trim() || (action === 'reject' ? 'Rejected by shopkeeper' : 'Cancelled by shopkeeper'),
          }),
        },
        token,
      )
      setNotice(action === 'reject'
        ? `Order #${orderId} was rejected and its stock was returned.`
        : `Order #${orderId} was cancelled and its stock was returned.`)
      setConfirmAction(null)
      setActionReason('')
      await loadOrders(true)
      if (selectedShopId !== null) await loadInventory(selectedShopId, true)
    } catch (actionError) {
      setError(messageFor(actionError))
      await loadOrders(true)
    } finally {
      setBusyKey('')
    }
  }

  async function toggleOrderHistory(orderId: number) {
    if (expandedOrderId === orderId) {
      setExpandedOrderId(null)
      return
    }
    setExpandedOrderId(orderId)
    setHistoryError('')
    if (Object.prototype.hasOwnProperty.call(historyByOrder, orderId)) return
    setHistoryLoadingId(orderId)
    try {
      const result = await apiRequest<ShopkeeperOrderHistory[]>(
        `/api/orders/${orderId}/history`,
        {},
        token,
      )
      setHistoryByOrder((current) => ({ ...current, [orderId]: result }))
    } catch (loadError) {
      setHistoryError(messageFor(loadError))
    } finally {
      setHistoryLoadingId(null)
    }
  }

  async function addInventory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (selectedShopId === null) return
    const price = Number(newPrice)
    const stockQuantity = Number(newStock)
    if (!newProductId || !Number.isFinite(price) || price < 0 || !Number.isInteger(stockQuantity) || stockQuantity < 0) {
      setError('Choose a product and enter a valid price and whole-number stock quantity.')
      return
    }
    setBusyKey('inventory-add')
    setError('')
    setNotice('')
    try {
      await apiRequest<ShopkeeperInventoryItem>(
        `/api/shopkeeper/shops/${selectedShopId}/inventory`,
        {
          method: 'POST',
          body: JSON.stringify({ productId: Number(newProductId), price, stockQuantity }),
        },
        token,
      )
      setShowAddInventory(false)
      setNewPrice('')
      setNewStock('')
      setNotice('Product added to this shop’s inventory.')
      await loadInventory(selectedShopId, true)
    } catch (actionError) {
      setError(messageFor(actionError))
    } finally {
      setBusyKey('')
    }
  }

  function startEditing(item: ShopkeeperInventoryItem) {
    setEditingItem(item)
    setEditPrice(String(item.price))
    setEditStock(String(item.stockQuantity))
    setEditAvailable(item.available)
    setError('')
  }

  async function saveInventory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingItem) return
    const price = Number(editPrice)
    const stockQuantity = Number(editStock)
    if (!Number.isFinite(price) || price < 0 || !Number.isInteger(stockQuantity) || stockQuantity < 0) {
      setError('Enter a valid non-negative price and whole-number stock quantity.')
      return
    }
    setBusyKey(`inventory-${editingItem.id}`)
    setError('')
    try {
      await apiRequest<ShopkeeperInventoryItem>(
        `/api/shopkeeper/shops/inventory/${editingItem.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({ price, stockQuantity, available: editAvailable }),
        },
        token,
      )
      setNotice(`${editingItem.productName} was updated.`)
      setEditingItem(null)
      if (selectedShopId !== null) await loadInventory(selectedShopId, true)
    } catch (actionError) {
      setError(messageFor(actionError))
    } finally {
      setBusyKey('')
    }
  }

  async function restockInventory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!restockItem || selectedShopId === null) return
    const quantity = Number(restockQuantity)
    if (!Number.isInteger(quantity) || quantity < 1) {
      setError('Restock quantity must be a whole number greater than zero.')
      return
    }
    setBusyKey(`restock-${restockItem.id}`)
    setError('')
    try {
      await apiRequest<ShopkeeperInventoryItem>(
        `/api/shopkeeper/shops/${selectedShopId}/inventory/${restockItem.id}/restock`,
        {
          method: 'POST',
          body: JSON.stringify({ quantity, note: restockNote.trim() }),
        },
        token,
      )
      setNotice(`${restockItem.productName} restocked by ${quantity}.`)
      setRestockItem(null)
      setRestockQuantity('')
      setRestockNote('')
      await loadInventory(selectedShopId, true)
    } catch (actionError) {
      setError(messageFor(actionError))
    } finally {
      setBusyKey('')
    }
  }

  async function updateThreshold(item: ShopkeeperInventoryItem, value: string) {
    const lowStockThreshold = Number(value)
    if (!Number.isInteger(lowStockThreshold) || lowStockThreshold < 0) return
    try {
      await apiRequest<ShopkeeperInventoryItem>(
        `/api/shopkeeper/shops/${item.shopId}/inventory/${item.id}/low-stock-threshold`,
        {
          method: 'PUT',
          body: JSON.stringify({ lowStockThreshold }),
        },
        token,
      )
      await loadInventory(item.shopId, true)
    } catch (actionError) {
      setError(messageFor(actionError))
    }
  }

  async function openMovements(item: ShopkeeperInventoryItem) {
    setMovementItem(item)
    setMovementLoading(true)
    setMovements([])
    try {
      const result = await apiRequest<InventoryMovement[]>(
        `/api/shopkeeper/shops/${item.shopId}/inventory/${item.id}/movements`,
        {},
        token,
      )
      setMovements(result)
    } catch (loadError) {
      setError(messageFor(loadError))
    } finally {
      setMovementLoading(false)
    }
  }

  const existingProductIds = new Set(inventory.map((item) => item.productId))
  const addableProducts = catalogue.filter((product) => !existingProductIds.has(product.id))
  const greeting = session?.name.trim().split(/\s+/)[0] || 'there'
  const analyticsMaximum = Math.max(0, ...analyticsDaily.map((day) => day.nonCancelledOrderValue))

  return (
    <div className="shopkeeper-app">
      <a className="skip-link" href="#shopkeeper-main">Skip to shopkeeper content</a>
      <header className="shopkeeper-header">
        <div className="shopkeeper-shell shopkeeper-header__inner">
          <Link to="/shopkeeper" className="shopkeeper-wordmark">apniko<span>.</span></Link>
          <div className="shopkeeper-header__right">
            <span className="shopkeeper-header__welcome">Shopkeeper desk · {greeting}</span>
            <NotificationCenter />
            <span className="shopkeeper-role">SHOPKEEPER</span>
            <Button tone="quiet" onClick={signOut}>Sign out</Button>
          </div>
        </div>
      </header>

      <main id="shopkeeper-main" className="shopkeeper-main">
        <section className="shopkeeper-shell shopkeeper-intro">
          <div>
            <p className="shopkeeper-eyebrow">YOUR DAILY COUNTER</p>
            <h1>Good to see you,<br /><em>{greeting}.</em></h1>
            <p>Orders, stock and the small jobs that keep your shop moving.</p>
          </div>
          <div className="shopkeeper-shop-picker">
            <label htmlFor="shopkeeper-shop">Working shop</label>
            {loadingShops ? (
              <span role="status">Loading your shops…</span>
            ) : shops.length ? (
              <select
                id="shopkeeper-shop"
                value={selectedShopId ?? ''}
                onChange={(event) => setSelectedShopId(Number(event.target.value))}
              >
                {shops.map((shop) => (
                  <option value={shop.id} key={shop.id}>{shop.name}{shop.active ? '' : ' (inactive)'}</option>
                ))}
              </select>
            ) : (
              <span>No shop is linked to this account yet.</span>
            )}
            {selectedShop && <small>{selectedShop.address || 'Address not listed'}</small>}
          </div>
        </section>

        <nav className="shopkeeper-tabs" aria-label="Shopkeeper sections">
          {([
            ['overview', 'Overview', '⌂'],
            ['orders', 'Orders', '▤'],
            ['inventory', 'Inventory', '▦'],
            ['library', 'Master library', '▤'],
            ['analytics', 'Performance', '↗'],
            ['khatha', 'Khatha', '₹'],
          ] as const).map(([key, label, symbol]) => (
            <button
              type="button"
              key={key}
              className={tab === key ? 'is-active' : ''}
              aria-current={tab === key ? 'page' : undefined}
              onClick={() => {
                setTab(key)
                setError('')
                setNotice('')
              }}
            >
              <span className="shopkeeper-tabs__symbol" aria-hidden="true">{symbol}</span>
              <span>{label}</span>
            </button>
          ))}
          <span className="shopkeeper-tabs__shop">{selectedShop?.name ?? 'No shop selected'}</span>
        </nav>

        <div className="shopkeeper-shell shopkeeper-content">
        {error && <div className="shopkeeper-alert shopkeeper-alert--error" role="alert">{error}</div>}
        {notice && <div className="shopkeeper-alert shopkeeper-alert--success" role="status">{notice}</div>}

        {loadingShops ? (
          <div className="shopkeeper-empty" role="status">Getting your shop ready…</div>
        ) : shops.length === 0 ? (
          <section className="shopkeeper-empty shopkeeper-register-shop">
            <p className="shopkeeper-eyebrow">GET YOUR STORE ONLINE</p>
            <h2>Register your shop</h2>
            <p>Your shop will be linked to this active shopkeeper account automatically. Use the real store name, public contact number and full address customers should see.</p>
            <form className="shopkeeper-shop-registration" onSubmit={(event) => void registerShop(event)}>
              <label>
                Shop name
                <input
                  value={newShopName}
                  onChange={(event) => setNewShopName(event.target.value)}
                  maxLength={120}
                  autoComplete="organization"
                  required
                  placeholder="e.g. Sharma Grocery Store"
                />
              </label>
              <label>
                Shop contact number
                <input
                  type="tel"
                  value={newShopPhone}
                  onChange={(event) => setNewShopPhone(event.target.value)}
                  maxLength={30}
                  autoComplete="tel"
                  required
                  placeholder="Public store phone number"
                />
              </label>
              <label className="shopkeeper-shop-registration__address">
                Full shop address
                <textarea
                  value={newShopAddress}
                  onChange={(event) => setNewShopAddress(event.target.value)}
                  maxLength={500}
                  autoComplete="street-address"
                  required
                  rows={3}
                  placeholder="Shop number, street/locality, city, state and PIN code"
                />
              </label>
              <div className="shopkeeper-shop-registration__location">
                <div>
                  <strong>Shop map pin <span>Optional, recommended</span></strong>
                  <p>Capture the location while standing at the shop, or enter coordinates manually. Check the pin before saving.</p>
                </div>
                <button
                  type="button"
                  className="shopkeeper-action-button"
                  onClick={captureShopLocation}
                  disabled={busyKey === 'shop-location-capture' || busyKey === 'shop-create'}
                >
                  {busyKey === 'shop-location-capture' ? 'Getting location…' : 'Use this device’s location'}
                </button>
              </div>
              <div className="shopkeeper-shop-registration__coordinates">
                <label>
                  Latitude
                  <input
                    type="number"
                    min="-90"
                    max="90"
                    step="any"
                    value={newShopLatitude}
                    onChange={(event) => setNewShopLatitude(event.target.value)}
                    placeholder="e.g. 12.971600"
                  />
                </label>
                <label>
                  Longitude
                  <input
                    type="number"
                    min="-180"
                    max="180"
                    step="any"
                    value={newShopLongitude}
                    onChange={(event) => setNewShopLongitude(event.target.value)}
                    placeholder="e.g. 77.594600"
                  />
                </label>
              </div>
              <button
                className="shopkeeper-primary-button"
                type="submit"
                disabled={busyKey === 'shop-create' || busyKey === 'shop-location-capture' || !newShopName.trim() || !newShopPhone.trim() || !newShopAddress.trim()}
              >
                {busyKey === 'shop-create' ? 'Registering shop…' : 'Register my shop'}
              </button>
            </form>
          </section>
        ) : !selectedShop ? (
          <div className="shopkeeper-empty">Choose a shop to continue.</div>
        ) : (
          <>
            {tab === 'overview' && (
              <section className="shopkeeper-overview">
                <div className="shopkeeper-section-title">
                  <div>
                    <p className="shopkeeper-eyebrow">TODAY AT A GLANCE</p>
                    <h2>{selectedShop.name}</h2>
                  </div>
                  <button type="button" className="shopkeeper-text-button" onClick={() => { void loadOrders(); void loadInventory(selectedShop.id) }}>Refresh desk ↻</button>
                </div>
                <div className="shopkeeper-stats">
                  <article><span>Needs attention</span><strong>{pendingOrders}</strong><small>New orders to review</small></article>
                  <article><span>In progress</span><strong>{activeOrders}</strong><small>Accepted or being prepared</small></article>
                  <article><span>Ready to hand off</span><strong>{readyOrders}</strong><small>Waiting for collection or delivery</small></article>
                  <article><span>Delivered sales</span><strong>{formatShopkeeperRupees(deliveredSales)}</strong><small>Completed orders only</small></article>
                </div>
                <div className="shopkeeper-overview__columns">
                  <section className="shopkeeper-overview__panel">
                    <div className="shopkeeper-panel-heading">
                      <div><p className="shopkeeper-eyebrow">ORDER QUEUE</p><h3>Needs a look</h3></div>
                      <button type="button" onClick={() => setTab('orders')}>All orders ↗</button>
                    </div>
                    {loadingOrders ? <p className="shopkeeper-muted">Loading orders…</p> : selectedShopOrders.filter((order) => order.status === 'PLACED').length ? (
                      selectedShopOrders.filter((order) => order.status === 'PLACED').slice(0, 4).map((order) => (
                        <div className="shopkeeper-queue-row" key={order.id}>
                          <span>#{order.id}</span>
                          <div><strong>{order.items?.length ?? 0} line items</strong></div>
                          <strong>{formatShopkeeperRupees(order.totalAmount)}</strong>
                        </div>
                      ))
                    ) : <p className="shopkeeper-muted">No new orders waiting right now.</p>}
                  </section>
                  <section className="shopkeeper-overview__panel">
                    <div className="shopkeeper-panel-heading">
                      <div><p className="shopkeeper-eyebrow">STOCK CHECK</p><h3>Running low</h3></div>
                      <button type="button" onClick={() => setTab('inventory')}>Inventory ↗</button>
                    </div>
                    {loadingInventory ? <p className="shopkeeper-muted">Checking stock…</p> : inventory.filter((item) => item.lowStock || item.stockQuantity <= item.lowStockThreshold).length ? (
                      inventory.filter((item) => item.lowStock || item.stockQuantity <= item.lowStockThreshold).slice(0, 5).map((item) => (
                        <div className="shopkeeper-stock-row" key={item.id}>
                          <div><strong>{item.productName}</strong><small>{[item.brand, item.packSize, item.category, item.subcategory].filter(Boolean).join(' · ') || 'Everyday essentials'}</small></div>
                          <span>{item.stockQuantity} left</span>
                        </div>
                      ))
                    ) : <p className="shopkeeper-muted">Your current stock levels look healthy.</p>}
                  </section>
                
                </div>
              </section>
            )}

            {tab === 'orders' && (
              <section className="shopkeeper-orders">
                <div className="shopkeeper-section-title">
                  <div><p className="shopkeeper-eyebrow">FROM YOUR CUSTOMERS</p><h2>Orders</h2><p>New orders appear here automatically while this page is open.</p></div>
                  <button type="button" className="shopkeeper-text-button" onClick={() => void loadOrders()} disabled={loadingOrders}>Refresh orders ↻</button>
                </div>
                <div className="shopkeeper-filter-row">
                  <label htmlFor="order-filter">Show</label>
                  <select id="order-filter" value={orderFilter} onChange={(event) => setOrderFilter(event.target.value as OrderFilter)}>
                    <option value="ALL">All orders</option>
                    <option value="PLACED">New</option>
                    <option value="ACCEPTED">Accepted</option>
                    <option value="PREPARING">Preparing</option>
                    <option value="READY">Ready</option>
                    <option value="OUT_FOR_DELIVERY">Out for delivery</option>
                    <option value="DELIVERED">Delivered</option>
                    <option value="CANCELLED">Cancelled</option>
                  </select>
                  <span>{visibleOrders.length} {visibleOrders.length === 1 ? 'order' : 'orders'}</span>
                </div>
                {loadingOrders ? <div className="shopkeeper-empty" role="status">Loading your orders…</div> : visibleOrders.length === 0 ? (
                  <div className="shopkeeper-empty"><h3>No orders in this view</h3><p>When customers order from your shop, the details will show here.</p></div>
                ) : (
                  <div className="shopkeeper-order-list">
                    {visibleOrders.map((order) => {
                      const nextStatus = nextShopkeeperOrderStatus(order.status, order.deliveryMode)
                      const savedDeliveryMode = order.deliveryMode ?? null
                      const selectedDeliveryMode = fulfilmentDrafts[order.id] ?? savedDeliveryMode ?? ''
                      const hasDeliveryAddress = Boolean(order.deliveryAddress?.addressLine1?.trim())
                      const canSaveFulfilment = canSaveShopkeeperOrderFulfilment(
                        order.status, selectedDeliveryMode, savedDeliveryMode, hasDeliveryAddress,
                      )
                      const canAcceptOrder = canAcceptShopkeeperOrderWithSavedFulfilment(
                        order.status, selectedDeliveryMode, savedDeliveryMode, hasDeliveryAddress,
                      )
                      const nextActionLabel = nextStatus === 'OUT_FOR_DELIVERY'
                        ? 'Mark out for delivery'
                        : nextStatus === 'DELIVERED' && order.status === 'READY'
                          ? 'Delivered'
                          : nextStatus === 'DELIVERED'
                            ? 'Mark delivered'
                            : nextStatus === 'ACCEPTED'
                              ? 'Accept order'
                              : nextStatus === 'PREPARING'
                                ? 'Start preparing'
                                : 'Mark ready'
                      const expanded = expandedOrderId === order.id
                      return (
                        <article className="shopkeeper-order" key={order.id}>
                          <div className="shopkeeper-order__top">
                            <div><span className="shopkeeper-order__number">ORDER #{order.id}</span><h3>{order.items?.length ?? 0} items from {order.shop?.name || selectedShop.name}</h3><small>{order.deliveryMode
                              ? formatShopkeeperStatus(order.deliveryMode)
                              : order.status === 'PLACED'
                                ? 'Fulfilment selected when accepting'
                                : 'Fulfilment not recorded'}</small></div>
                            <div className="shopkeeper-order__summary"><strong>{formatShopkeeperRupees(order.totalAmount)}</strong><span className={`shopkeeper-order__status shopkeeper-order__status--${order.status.toLowerCase()}`}>{formatShopkeeperStatus(order.status)}</span></div>
                          </div>
                          <div className="shopkeeper-order__items">
                            {(order.items ?? []).map((item) => (
                              <div className="shopkeeper-order__item" key={item.id}>
                                <span>{item.product?.name || 'Product'} <small>× {item.quantity}</small></span>
                                <strong>{formatShopkeeperRupees(item.price * item.quantity)}</strong>
                              </div>
                            ))}
                          </div>
                          {hasDeliveryAddress && order.deliveryAddress && selectedDeliveryMode !== 'CUSTOMER_PICKUP' && (
                            <div className="shopkeeper-order__delivery-address">
                              <strong>Customer delivery address</strong>
                              <p>{[order.deliveryAddress.recipientName, order.deliveryAddress.phone].filter(Boolean).join(' · ')}</p>
                              <p>{[
                                order.deliveryAddress.addressLine1,
                                order.deliveryAddress.addressLine2,
                                order.deliveryAddress.landmark,
                                order.deliveryAddress.city,
                                order.deliveryAddress.state,
                                order.deliveryAddress.postalCode,
                              ].filter(Boolean).join(', ')}</p>
                            </div>
                          )}
                          {!hasDeliveryAddress && order.status === 'PLACED' && (
                            <p className="shopkeeper-order__address-note">
                              No delivery address was saved. Customer Pickup is the only fulfilment option available for this order.
                            </p>
                          )}
                          <div className="shopkeeper-order__actions">
                            <button type="button" className="shopkeeper-text-button" aria-expanded={expanded} onClick={() => void toggleOrderHistory(order.id)}>{expanded ? 'Hide timeline' : 'Status timeline'}</button>
                            <div>
                              {order.status === 'PLACED' ? (
                                <div className="shopkeeper-order__accept-controls">
                                  <label className="shopkeeper-order__fulfilment-select">
                                    <span>Fulfilment for this order</span>
                                    <select
                                      aria-label={`Fulfilment method for order #${order.id}`}
                                      value={selectedDeliveryMode}
                                      onChange={(event) => setFulfilmentDrafts((current) => ({
                                        ...current,
                                        [order.id]: event.target.value as ShopDeliveryMode | '',
                                      }))}
                                    >
                                      <option value="">Choose delivery option</option>
                                      <option value="SHOP_DELIVERY" disabled={!hasDeliveryAddress}>Delivery by this shop</option>
                                      <option value="PLATFORM_DELIVERY" disabled={!hasDeliveryAddress}>Apniko delivery partner</option>
                                      <option value="CUSTOMER_PICKUP">Customer pickup</option>
                                    </select>
                                  </label>
                                  {canSaveFulfilment ? (
                                    <button
                                      type="button"
                                      className="shopkeeper-order__save-fulfilment"
                                      disabled={busyKey === `order-${order.id}`}
                                      onClick={() => void saveOrderFulfilment(order, selectedDeliveryMode as ShopDeliveryMode)}
                                    >
                                      {busyKey === `order-${order.id}` ? 'Saving…' : 'Save fulfilment'}
                                    </button>
                                  ) : (
                                    <span className="shopkeeper-order__fulfilment-state" role="status">
                                      {savedDeliveryMode && selectedDeliveryMode === savedDeliveryMode
                                        ? `Saved: ${formatShopkeeperStatus(savedDeliveryMode)}`
                                        : selectedDeliveryMode ? 'Save your choice to continue' : 'Choose a method first'}
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    className="shopkeeper-action-button"
                                    disabled={busyKey === `order-${order.id}` || !canAcceptOrder}
                                    onClick={() => void updateOrderStatus(order, 'ACCEPTED')}
                                  >
                                    {busyKey === `order-${order.id}` ? 'Saving…' : 'Accept order'} <span>→</span>
                                  </button>
                                </div>
                              ) : nextStatus && (
                                <button type="button" className="shopkeeper-action-button" disabled={busyKey === `order-${order.id}`} onClick={() => void updateOrderStatus(order, nextStatus)}>{busyKey === `order-${order.id}` ? 'Saving…' : nextActionLabel} <span>→</span></button>
                              )}
                              {canRejectShopkeeperOrder(order.status) && <button type="button" className="shopkeeper-danger-button" disabled={busyKey === `order-${order.id}`} onClick={() => { setConfirmAction({ orderId: order.id, action: 'reject' }); setActionReason('') }}>Reject</button>}
                              {!canRejectShopkeeperOrder(order.status) && canCancelShopkeeperOrder(order.status) && <button type="button" className="shopkeeper-danger-button" disabled={busyKey === `order-${order.id}`} onClick={() => { setConfirmAction({ orderId: order.id, action: 'cancel' }); setActionReason('') }}>Cancel order</button>}
                            </div>
                          </div>
                          {confirmAction?.orderId === order.id && (
                            <div className="shopkeeper-order__confirm">
                              <p>{confirmAction.action === 'reject' ? 'Reject this new order? Its reserved stock will be returned to inventory.' : 'Cancel this order? Its reserved stock will be returned to inventory.'}</p>
                              <input aria-label="Reason" value={actionReason} maxLength={500} onChange={(event) => setActionReason(event.target.value)} placeholder="Reason (optional)" />
                              <button type="button" className="shopkeeper-danger-button shopkeeper-danger-button--solid" disabled={busyKey === `order-${order.id}`} onClick={() => void confirmOrderAction()}>{busyKey === `order-${order.id}` ? 'Working…' : confirmAction.action === 'reject' ? 'Confirm rejection' : 'Confirm cancellation'}</button>
                              <button type="button" className="shopkeeper-text-button" onClick={() => setConfirmAction(null)} disabled={busyKey === `order-${order.id}`}>Keep order</button>
                            </div>
                          )}
                          {expanded && (
                            <div className="shopkeeper-order__history">
                              <h4>Status history</h4>
                              {historyLoadingId === order.id ? <p>Loading timeline…</p> : historyError ? <p className="shopkeeper-error-copy">{historyError}</p> : (historyByOrder[order.id] ?? []).length ? (
                                <ol>{(historyByOrder[order.id] ?? []).map((entry) => <li key={entry.id}><strong>{formatShopkeeperStatus(entry.newStatus)}</strong><span>{entry.note || entry.changedByName || 'Order updated'}</span><time>{formatDateTime(entry.changedAt)}</time></li>)}</ol>
                              ) : <p>No timeline entries were returned.</p>}
                            </div>
                          )}
                        </article>
                      )
                    })}
                  </div>
                )}
              </section>
            )}

            {tab === 'analytics' && (
              <section className="shopkeeper-analytics" aria-labelledby="shopkeeper-analytics-title">
                <div className="shopkeeper-section-title shopkeeper-analytics__heading">
                  <div>
                    <p className="shopkeeper-eyebrow">MEASURE WHAT MOVES</p>
                    <h2 id="shopkeeper-analytics-title">Shop performance</h2>
                    <p>Sales and order activity from your real Apniko orders. Summary figures cover all shops linked to your account; product rankings are for {selectedShop.name}.</p>
                  </div>
                  <div className="shopkeeper-analytics__period" role="group" aria-label="Analytics period">
                    {([7, 30, 90] as const).map((days) => (
                      <button
                        key={days}
                        type="button"
                        className={analyticsPeriod === days ? 'is-active' : ''}
                        aria-pressed={analyticsPeriod === days}
                        onClick={() => setAnalyticsPeriod(days)}
                      >{days} days</button>
                    ))}
                  </div>
                </div>

                {analyticsError && <div className="shopkeeper-alert shopkeeper-alert--error" role="alert">{analyticsError}</div>}
                {analyticsLoading ? (
                  <div className="shopkeeper-empty" role="status">Gathering your shop performance…</div>
                ) : analyticsOverview ? (
                  <>
                    <div className="shopkeeper-stats shopkeeper-analytics__stats">
                      <article>
                        <span>Orders placed</span>
                        <strong>{analyticsOverview.totalOrders}</strong>
                        <small>{analyticsOverview.openOrders} still open in this period</small>
                      </article>
                      <article>
                        <span>Delivered orders</span>
                        <strong>{analyticsOverview.deliveredOrders}</strong>
                        <small>{analyticsOverview.cancelledOrders} cancelled orders</small>
                      </article>
                      <article>
                        <span>Delivered sales</span>
                        <strong>{formatShopkeeperRupees(analyticsOverview.deliveredOrderValue)}</strong>
                        <small>Completed orders only</small>
                      </article>
                      <article>
                        <span>Average order value</span>
                        <strong>{formatShopkeeperRupees(analyticsOverview.averageNonCancelledOrderValue)}</strong>
                        <small>Non-cancelled orders</small>
                      </article>
                    </div>

                    <div className="shopkeeper-analytics__grid">
                      <section className="shopkeeper-analytics__panel" aria-labelledby="shopkeeper-daily-title">
                        <div className="shopkeeper-panel-heading">
                          <div>
                            <p className="shopkeeper-eyebrow">DAILY ACTIVITY</p>
                            <h3 id="shopkeeper-daily-title">Order value by day</h3>
                          </div>
                          <span>{analyticsOverview.from} — {analyticsOverview.to}</span>
                        </div>
                        {analyticsDaily.some((day) => day.totalOrders > 0 || day.nonCancelledOrderValue > 0) ? (
                          <div className={analyticsPeriod > 7
                            ? 'shopkeeper-analytics__bars shopkeeper-analytics__bars--wide'
                            : 'shopkeeper-analytics__bars'}>
                            {analyticsDaily.map((day) => {
                              const width = analyticsBarPercent(day.nonCancelledOrderValue, analyticsMaximum)
                              const dateLabel = new Intl.DateTimeFormat('en-IN', {
                                day: 'numeric',
                                month: 'short',
                              }).format(new Date(day.date + 'T00:00:00'))
                              return (
                                <div className="shopkeeper-analytics__day" key={day.date}>
                                  <div className="shopkeeper-analytics__bar-track" role="img"
                                    aria-label={dateLabel + ': ' + formatShopkeeperRupees(day.nonCancelledOrderValue) + ' in non-cancelled orders'}>
                                    <span className="shopkeeper-analytics__bar-fill" style={{ height: width + '%' }} />
                                  </div>
                                  <strong>{formatShopkeeperRupees(day.nonCancelledOrderValue)}</strong>
                                  <small>{dateLabel}</small>
                                </div>
                              )
                            })}
                          </div>
                        ) : (
                          <div className="shopkeeper-analytics__empty">
                            <strong>No orders recorded in this period.</strong>
                            <p>Daily activity will appear here after customers place orders.</p>
                          </div>
                        )}
                      </section>

                      <section className="shopkeeper-analytics__panel shopkeeper-analytics__top-products" aria-labelledby="shopkeeper-top-products-title">
                        <div className="shopkeeper-panel-heading">
                          <div>
                            <p className="shopkeeper-eyebrow">YOUR SELECTED SHOP</p>
                            <h3 id="shopkeeper-top-products-title">Top products</h3>
                          </div>
                        </div>
                        {analyticsTopProducts.length ? (
                          <ol>
                            {analyticsTopProducts.map((product, index) => (
                              <li key={product.productId}>
                                <span className="shopkeeper-analytics__rank">{String(index + 1).padStart(2, '0')}</span>
                                <div>
                                  <strong>{product.productName}</strong>
                                  <small>{product.unitsSold} units sold</small>
                                </div>
                                <b>{formatShopkeeperRupees(product.orderValue)}</b>
                              </li>
                            ))}
                          </ol>
                        ) : (
                          <div className="shopkeeper-analytics__empty">
                            <strong>No product sales recorded yet.</strong>
                            <p>Products will appear here when this shop has completed orders in the selected period.</p>
                          </div>
                        )}
                      </section>
                    </div>

                    <section className="shopkeeper-analytics__panel shopkeeper-analytics__replenishment" aria-labelledby="shopkeeper-replenishment-title">
                      <div className="shopkeeper-panel-heading">
                        <div>
                          <p className="shopkeeper-eyebrow">INVENTORY PLANNING</p>
                          <h3 id="shopkeeper-replenishment-title">Stock guidance</h3>
                          <p>Weighted moving-average baseline from recorded orders, using a 28-day history and 3-day lead-time assumption. Review before ordering.</p>
                        </div>
                      </div>
                      {replenishmentError && <p className="shopkeeper-analytics__insight-error" role="alert">{replenishmentError}</p>}
                      {replenishmentRecommendations.length ? (
                        <div className="shopkeeper-analytics__recommendations">
                          {replenishmentRecommendations.map((recommendation) => (
                            <article key={recommendation.inventoryId} className="shopkeeper-recommendation">
                              <div className="shopkeeper-recommendation__top">
                                <div>
                                  <strong>{recommendation.productName}</strong>
                                  <small>{recommendation.currentStock} in stock · threshold {recommendation.lowStockThreshold}</small>
                                </div>
                                <span className={'shopkeeper-recommendation__status shopkeeper-recommendation__status--' + recommendation.status.toLowerCase()}>
                                  {formatShopkeeperStatus(recommendation.status)}
                                </span>
                              </div>
                              <div className="shopkeeper-recommendation__metrics">
                                <span><small>Expected lead demand</small><strong>{recommendation.expectedDemandDuringLeadTime} units</strong></span>
                                <span><small>Suggested top-up</small><strong>{recommendation.suggestedReorderQuantity} units</strong></span>
                                <span><small>Estimated cover</small><strong>{recommendation.estimatedDaysOfCover === null ? '—' : recommendation.estimatedDaysOfCover.toFixed(1) + ' days'}</strong></span>
                              </div>
                              <p>{recommendation.explanation}</p>
                            </article>
                          ))}
                        </div>
                      ) : (
                        <div className="shopkeeper-analytics__empty">
                          <strong>{replenishmentError ? 'Stock guidance is unavailable.' : 'No inventory to review yet.'}</strong>
                          <p>{replenishmentError ? 'The restock service could not return recommendations.' : 'Add verified catalogue items to this shop to see demand-based stock guidance.'}</p>
                        </div>
                      )}
                    </section>
                  </>
                ) : (
                  <div className="shopkeeper-empty">
                    <h3>Performance data is unavailable.</h3>
                    <p>Refresh the page to retry the analytics service.</p>
                    <button type="button" className="shopkeeper-primary-button" onClick={() => void loadAnalytics()}>Try again</button>
                  </div>
                )}
              </section>
            )}

            {tab === 'inventory' && (
              <section className="shopkeeper-inventory">
                <div className="shopkeeper-section-title">
                  <div><p className="shopkeeper-eyebrow">WHAT'S ON YOUR SHELF</p><h2>Inventory</h2><p>Keep prices and available quantities up to date for customers.</p></div>
                  <button type="button" className="shopkeeper-primary-button" onClick={() => void openAddInventory()}>Add a product <span>+</span></button>
                </div>
                <div className="shopkeeper-inventory-tools">
                  <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a product or category…" aria-label="Search inventory" />
                  <label><input type="checkbox" checked={lowStockOnly} onChange={(event) => setLowStockOnly(event.target.checked)} /> Low stock only ({lowStockCount})</label>
                  <button type="button" className="shopkeeper-text-button" disabled={loadingInventory} onClick={() => void loadInventory(selectedShop.id)}>Refresh stock ↻</button>
                </div>

                {showAddInventory && (
                  <form className="shopkeeper-form-panel shopkeeper-master-picker" onSubmit={(event) => void addInventory(event)}>
                    <div className="shopkeeper-form-panel__heading">
                      <div>
                        <p className="shopkeeper-eyebrow">SHARED MASTER CATALOGUE</p>
                        <h3>Choose a product for this shop</h3>
                        <p>Browse the common product library. You decide what this shop stocks, its selling price and opening quantity.</p>
                      </div>
                      <button type="button" onClick={() => setShowAddInventory(false)} aria-label="Close add product form">×</button>
                    </div>
                    <div className="shopkeeper-master-picker__layout">
                      <aside className="shopkeeper-master-filters" aria-label="Master catalogue filters">
                        <h4>Filters</h4>
                        <label>
                          Product or brand
                          <input
                            id="shopkeeper-catalogue-search-input"
                            type="search"
                            value={catalogueSearch}
                            onChange={(event) => setCatalogueSearch(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') {
                                event.preventDefault()
                                void loadCataloguePage(0, false, catalogueSearch)
                              }
                            }}
                            placeholder="Search products…"
                          />
                        </label>
                        <label>
                          Category
                          <select
                            value={catalogueCategory}
                            onChange={(event) => {
                              const value = event.target.value
                              setCatalogueCategory(value)
                              void loadCataloguePage(0, false, catalogueSearch, value)
                            }}
                          >
                            <option value="">All categories</option>
                            {catalogueCategories.map((item) => (
                              <option key={item.id} value={item.name}>{item.name}</option>
                            ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          className="shopkeeper-action-button"
                          disabled={catalogueLoading}
                          onClick={() => void loadCataloguePage(0, false, catalogueSearch)}
                        >
                          {catalogueLoading ? 'Searching…' : 'Apply filters'}
                        </button>
                        <button
                          type="button"
                          className="shopkeeper-text-button"
                          onClick={() => {
                            setCatalogueSearch('')
                            setCatalogueCategory('')
                            setNewProductId('')
                            void loadCataloguePage(0, false, '', '')
                          }}
                        >
                          Clear filters
                        </button>
                      </aside>

                      <div className="shopkeeper-master-table-panel">
                        <div className="shopkeeper-master-table-toolbar">
                          <strong>Products ({catalogue.length ? catalogue.length.toLocaleString('en-IN') : '0'} loaded)</strong>
                          <button
                            type="button"
                            className="shopkeeper-text-button"
                            disabled={catalogueLoading}
                            onClick={() => void loadCataloguePage(0, false, catalogueSearch)}
                          >
                            Refresh ↻
                          </button>
                        </div>
                        {catalogue.length ? (
                          <div className="shopkeeper-master-table-wrap">
                            <table className="shopkeeper-master-table">
                              <thead>
                                <tr><th>Product</th><th>Category</th><th>Reference status</th><th>Action</th></tr>
                              </thead>
                              <tbody>
                                {addableProducts.map((product) => {
                                  const selected = newProductId === String(product.id)
                                  const pendingReview = product.catalogueReviewStatus === 'NEEDS_REVIEW'
                                  return (
                                    <tr key={product.id} className={selected ? 'is-selected' : ''}>
                                      <td>
                                        <div className="shopkeeper-master-product">
                                          <strong>{product.name}</strong>
                                          <span>{product.brand || 'Brand not recorded'}</span>
                                          <small>{product.packSize || 'Retail pack size not verified'}{product.barcode ? ' · GTIN ' + product.barcode : ''}</small>
                                        </div>
                                      </td>
                                      <td>
                                        <div className="shopkeeper-master-category">
                                          <strong>{product.category || 'Unclassified'}</strong>
                                          <span>{product.subcategory || 'No subcategory'}</span>
                                        </div>
                                      </td>
                                      <td>
                                        <span className={'shopkeeper-master-status' + (pendingReview ? ' is-pending' : '')}>
                                          {pendingReview ? 'Reference · review required' : 'Verified catalogue'}
                                        </span>
                                      </td>
                                      <td>
                                        <button
                                          type="button"
                                          className={selected ? 'shopkeeper-master-select is-selected' : 'shopkeeper-master-select'}
                                          aria-pressed={selected}
                                          onClick={() => setNewProductId(String(product.id))}
                                        >
                                          {selected ? 'Selected' : 'Select'}
                                        </button>
                                      </td>
                                    </tr>
                                  )
                                })}
                              </tbody>
                            </table>
                          </div>
                        ) : catalogueLoading ? (
                          <div className="shopkeeper-empty" role="status">Loading shared products…</div>
                        ) : (
                          <div className="shopkeeper-empty">
                            <h3>{catalogueSearch || catalogueCategory ? 'No matching products' : 'The shared catalogue is empty'}</h3>
                            <p>{catalogueSearch || catalogueCategory
                              ? 'Try another name, brand or category.'
                              : 'Ask the Apniko administrator to load the master product dataset.'}</p>
                          </div>
                        )}
                        {catalogueHasMore && (
                          <div className="shopkeeper-master-table-pagination">
                            <span>Showing {catalogue.length} loaded products</span>
                            <button
                              type="button"
                              className="shopkeeper-action-button"
                              disabled={catalogueLoading}
                              onClick={() => void loadCataloguePage(cataloguePage + 1, true, catalogueSearch)}
                            >
                              {catalogueLoading ? 'Loading…' : 'Load more products'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {(() => {
                      const selectedProduct = catalogue.find((product) => String(product.id) === newProductId)
                      return selectedProduct?.catalogueReviewStatus === 'NEEDS_REVIEW' ? (
                        <div className="shopkeeper-reference-notice" role="note">
                          <strong>Reference product — not yet customer-visible</strong>
                          <p>You can record your shop's own price and stock now. This item stays out of customer search until an administrator verifies the retail barcode and actual pack size and approves it.</p>
                        </div>
                      ) : null
                    })()}

                    <div className="shopkeeper-form-grid shopkeeper-form-grid--listing">
                      <label>Price for this shop (₹)<input type="number" min="0" step="0.01" required value={newPrice} onChange={(event) => setNewPrice(event.target.value)} placeholder="e.g. 48" /></label>
                      <label>Opening stock<input type="number" min="0" step="1" required value={newStock} onChange={(event) => setNewStock(event.target.value)} placeholder="e.g. 20" /></label>
                    </div>
                    <div className="shopkeeper-form-actions">
                      <button className="shopkeeper-primary-button" type="submit" disabled={busyKey === 'inventory-add' || catalogueLoading || !newProductId}>
                        {busyKey === 'inventory-add' ? 'Adding…' : 'Add to inventory'}
                      </button>
                      <button type="button" className="shopkeeper-text-button" onClick={() => setShowAddInventory(false)}>Close</button>
                    </div>
                  </form>
                )}

                {editingItem && (
                  <form className="shopkeeper-form-panel" onSubmit={(event) => void saveInventory(event)}>
                    <div className="shopkeeper-form-panel__heading"><div><p className="shopkeeper-eyebrow">EDIT LISTING</p><h3>{editingItem.productName}</h3></div><button type="button" onClick={() => setEditingItem(null)} aria-label="Close edit inventory form">×</button></div>
                    <div className="shopkeeper-form-grid">
                      <label>Price (₹)<input type="number" min="0" step="0.01" value={editPrice} onChange={(event) => setEditPrice(event.target.value)} required /></label>
                      <label>Available quantity<input type="number" min="0" step="1" value={editStock} onChange={(event) => setEditStock(event.target.value)} required /></label>
                      <label className="shopkeeper-checkbox-field"><input type="checkbox" checked={editAvailable} disabled={editingItem.catalogueReviewStatus === 'NEEDS_REVIEW'} onChange={(event) => setEditAvailable(event.target.checked)} /> Listed for customers</label>
                    </div>
                    <p className="shopkeeper-form-help">{editingItem.catalogueReviewStatus === 'NEEDS_REVIEW' ? 'This reference product remains hidden from customer discovery until an administrator verifies its retail identity and approves it.' : 'Hiding a listing keeps its stock record and movement history. A listing cannot be shown when its quantity is zero.'}</p>
                    <div className="shopkeeper-form-actions"><button className="shopkeeper-primary-button" type="submit" disabled={busyKey === `inventory-${editingItem.id}`}>{busyKey === `inventory-${editingItem.id}` ? 'Saving…' : 'Save changes'}</button><button type="button" className="shopkeeper-text-button" onClick={() => setEditingItem(null)}>Discard</button></div>
                  </form>
                )}

                {restockItem && (
                  <form className="shopkeeper-form-panel" onSubmit={(event) => void restockInventory(event)}>
                    <div className="shopkeeper-form-panel__heading"><div><p className="shopkeeper-eyebrow">STOCK IN</p><h3>Restock {restockItem.productName}</h3></div><button type="button" onClick={() => setRestockItem(null)} aria-label="Close restock form">×</button></div>
                    <div className="shopkeeper-form-grid">
                      <label>Units received<input type="number" min="1" step="1" required value={restockQuantity} onChange={(event) => setRestockQuantity(event.target.value)} placeholder="How many arrived?" /></label>
                      <label>Note (optional)<input maxLength={500} value={restockNote} onChange={(event) => setRestockNote(event.target.value)} placeholder="Supplier delivery, purchase, etc." /></label>
                    </div>
                    <div className="shopkeeper-form-actions"><button className="shopkeeper-primary-button" type="submit" disabled={busyKey === `restock-${restockItem.id}`}>{busyKey === `restock-${restockItem.id}` ? 'Saving…' : 'Record restock'}</button><button type="button" className="shopkeeper-text-button" onClick={() => setRestockItem(null)}>Cancel</button></div>
                  </form>
                )}

                {loadingInventory ? <div className="shopkeeper-empty" role="status">Loading stock records…</div> : visibleInventory.length ? (
                  <div className="shopkeeper-inventory-grid">
                    {visibleInventory.map((item) => {
                      const isPendingReview = item.catalogueReviewStatus === 'NEEDS_REVIEW'
                      const isVisible = !isPendingReview && item.available && item.stockQuantity > 0
                      const isLow = item.lowStock || item.stockQuantity <= item.lowStockThreshold
                      return (
                        <article className="shopkeeper-inventory-card" key={item.id}>
                          <div className="shopkeeper-inventory-card__body">
                            <span className={'shopkeeper-inventory-card__listing' + (isVisible ? ' is-visible' : '')}>
                              {isPendingReview ? 'Awaiting admin verification' : isVisible ? 'Listed for customers' : 'Not listed'}
                            </span>
                            <p className="shopkeeper-inventory-card__brand">{item.brand || 'Brand not listed'}</p>
                            <h3>{item.productName}</h3>
                            {isPendingReview && <p className="shopkeeper-inventory-card__review-note">Reference entry · hidden from customer discovery until verified</p>}
                            <p className="shopkeeper-inventory-card__pack">
                              {[item.packSize, item.category].filter(Boolean).join(' · ') || 'Pack details not listed'}
                            </p>
                            <div className="shopkeeper-inventory-card__metrics">
                              <div>
                                <small>Shop price</small>
                                <strong>{formatShopkeeperRupees(item.price)}</strong>
                              </div>
                              <div>
                                <small>On hand</small>
                                <strong>{item.stockQuantity}<small> units</small></strong>
                                {isLow && <span className="shopkeeper-low-stock">Low stock</span>}
                              </div>
                            </div>
                            <label className="shopkeeper-inventory-card__threshold">
                              Low-stock alert at
                              <input
                                type="number"
                                min="0"
                                step="1"
                                aria-label={'Low stock threshold for ' + item.productName}
                                value={item.lowStockThreshold}
                                onChange={(event) => {
                                  const value = event.target.value
                                  setInventory((current) => current.map((entry) => entry.id === item.id
                                    ? { ...entry, lowStockThreshold: Number(value) }
                                    : entry))
                                }}
                                onBlur={(event) => void updateThreshold(item, event.target.value)}
                              />
                              <span>units</span>
                            </label>
                            <div className="shopkeeper-inventory-card__actions">
                              <button type="button" onClick={() => startEditing(item)}>Edit listing</button>
                              <button type="button" onClick={() => {
                                setRestockItem(item)
                                setRestockQuantity('')
                                setRestockNote('')
                              }}>Restock</button>
                              <button type="button" onClick={() => void openMovements(item)}>History</button>
                            </div>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                ) : (
                  <div className="shopkeeper-empty"><h3>{inventory.length ? 'No matching products' : 'Your shelf is empty'}</h3><p>{inventory.length ? 'Try a different search or switch off the low-stock filter.' : 'Add products from the shared catalogue to start managing your shelf.'}</p></div>
                )}

                {movementItem && (
                  <div className="shopkeeper-movements">
                    <div className="shopkeeper-panel-heading"><div><p className="shopkeeper-eyebrow">AUDIT TRAIL</p><h3>{movementItem.productName}</h3></div><button type="button" onClick={() => setMovementItem(null)}>Close ×</button></div>
                    {movementLoading ? <p>Loading stock movements…</p> : movements.length ? (
                      <div className="shopkeeper-movement-list">{movements.map((movement) => <article key={movement.id}><div><strong>{formatInventoryMovement(movement.movementType)}</strong><small>{movement.note || movement.performedByName || 'Stock updated'}</small><time>{formatDateTime(movement.createdAt)}</time></div><span className={movement.quantityChange >= 0 ? 'is-increase' : 'is-decrease'}>{movement.quantityChange > 0 ? '+' : ''}{movement.quantityChange}</span><small>{movement.previousQuantity} → {movement.newQuantity}</small></article>)}</div>
                    ) : <p className="shopkeeper-muted">No stock movements have been recorded for this item.</p>}
                  </div>
                )}
              </section>
            )}
            {tab === 'library' && (
              <ShopkeeperMasterProductLibrary
                token={token}
                shopId={selectedShop.id}
                onBack={() => setTab('inventory')}
                onAdded={() => {
                  void loadInventory(selectedShop.id, true)
                  setTab('inventory')
                  setNotice('Product added to this shop’s inventory. Set or adjust its price and stock from Inventory.')
                }}
              />
            )}
            {tab === 'khatha' && <ShopkeeperKhathaWorkspace token={token} shopId={selectedShop.id} />}
          </>
        )}
        </div>
      </main>
      <nav className="shopkeeper-bottom-nav" aria-label="Shopkeeper navigation">
        {([
          ['overview', 'Overview', '⌂'],
          ['orders', 'Orders', '▤'],
          ['inventory', 'Inventory', '▦'],
          ['analytics', 'Performance', '↗'],
          ['khatha', 'Khatha', '₹'],
        ] as const).map(([key, label, symbol]) => (
          <button
            key={key}
            type="button"
            className={tab === key ? 'is-active' : ''}
            aria-current={tab === key ? 'page' : undefined}
            onClick={() => {
              setTab(key)
              setError('')
              setNotice('')
            }}
          >
            <span className="shopkeeper-bottom-nav__symbol" aria-hidden="true">{symbol}</span>
            <span>{label}</span>
          </button>
        ))}
      </nav>
      <footer className="shopkeeper-footer"><div className="shopkeeper-shell"><Link to="/shopkeeper" className="shopkeeper-wordmark">apniko<span>.</span></Link><span>Good groceries. Closer to home.</span><span>SHOPKEEPER / APNIKO</span></div></footer>
    </div>
  )
}
