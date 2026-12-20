"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { Trash2, RefreshCw, CheckCircle2, Globe, Calculator, LogOut, MinusCircle, PlusCircle, RotateCcw, Pencil, X, TrendingUp, Save } from "lucide-react";
import { API_BASE, Product, SaleRecord, PurchaseRecord, WebsiteOrder, formatINR } from "@/lib/api";

interface HealthStatus {
  database?: string;
  image_storage?: string;
  supabase_configured?: boolean;
  supabase_tables_ready?: boolean;
  clerk_configured?: boolean;
}

export default function AdminApp() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [checkingSession, setCheckingSession] = useState(true);
  const [loginError, setLoginError] = useState("");
  const [authed, setAuthed] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [websiteOrders, setWebsiteOrders] = useState<WebsiteOrder[]>([]);
  const [analytics, setAnalytics] = useState<Record<string, number> | null>(null);
  const [sysHealth, setSysHealth] = useState<HealthStatus | null>(null);

  const [saleProd, setSaleProd] = useState("");
  const [saleSize, setSaleSize] = useState("");
  const [saleQty, setSaleQty] = useState("1");
  const [saleDiscount, setSaleDiscount] = useState("0");
  const [saleChannel, setSaleChannel] = useState("Website");
  const [saleCust, setSaleCust] = useState("");
  const [saleMsg, setSaleMsg] = useState("");
  const [saleErr, setSaleErr] = useState("");

  const [adjAmount, setAdjAmount] = useState("");
  const [adjReason, setAdjReason] = useState("");
  const [adjChannel, setAdjChannel] = useState("Website");
  const [adjMsg, setAdjMsg] = useState("");
  const [adjErr, setAdjErr] = useState("");

  const [purchProd, setPurchProd] = useState("");
  const [purchSize, setPurchSize] = useState("");
  const [purchQty, setPurchQty] = useState("5");
  const [purchCost, setPurchCost] = useState("700");
  const [purchSup, setPurchSup] = useState("");
  const [purchMsg, setPurchMsg] = useState("");

  const [orderMsg, setOrderMsg] = useState("");
  const [orderErr, setOrderErr] = useState("");

  const [settings, setSettings] = useState<Record<string, any> | null>(null);
  const [discMsg, setDiscMsg] = useState("");

  const [newTitle, setNewTitle] = useState("");
  const [newDept, setNewDept] = useState("Girls Wear");
  const [newSubcat, setNewSubcat] = useState("Sarees");
  const [newPrice, setNewPrice] = useState("");
  const [newMrp, setNewMrp] = useState("");
  const [newSizes, setNewSizes] = useState("S:5, M:6, L:4");
  const [newColors, setNewColors] = useState("Blush Pink, Ivory");
  const [newImageUrl, setNewImageUrl] = useState("");
  const [uploadingImg, setUploadingImg] = useState(false);
  const [uploadingRowId, setUploadingRowId] = useState<string | null>(null);
  const [uploadStorage, setUploadStorage] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [prodMsg, setProdMsg] = useState("");

  // Inline KPI & Earnings editor state
  const [editingKpi, setEditingKpi] = useState<"website" | "revenue" | "cost" | "earnings" | null>(null);
  const [kpiInputVal, setKpiInputVal] = useState("");
  const [kpiNote, setKpiNote] = useState("");
  const [kpiSaving, setKpiSaving] = useState(false);

  // Cost Maths toggle inside Calculator card
  const [mathsTab, setMathsTab] = useState<"revenue" | "cost">("revenue");
  const [costAdjAmt, setCostAdjAmt] = useState("");
  const [costAdjReason, setCostAdjReason] = useState("");
  const [costAdjMsg, setCostAdjMsg] = useState("");
  const [costAdjErr, setCostAdjErr] = useState("");

  // Catalog search & full Product Edit Modal
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogDeptFilter, setCatalogDeptFilter] = useState("All");
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editProdForm, setEditProdForm] = useState<{
    title: string;
    department: string;
    subcategory: string;
    price: string;
    mrp: string;
    description: string;
    colors: string;
    imageUrl: string;
    is_new: boolean;
    is_featured: boolean;
    size_stock: Record<string, number>;
  } | null>(null);
  const [newSizeKey, setNewSizeKey] = useState("");
  const [newSizeQty, setNewSizeQty] = useState("5");
  const [savingProduct, setSavingProduct] = useState(false);
  const [editProdErr, setEditProdErr] = useState("");
  const [uploadingModalImg, setUploadingModalImg] = useState(false);

  // Extended product fields for Add New Product + Storefront Content toggle
  const [newDesc, setNewDesc] = useState("");
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);

  // Inline Sale / Purchase row editing
  const [editingSaleId, setEditingSaleId] = useState<string | number | null>(null);
  const [editSaleForm, setEditSaleForm] = useState<{
    customer_name: string;
    channel: string;
    qty: string;
    unit_price: string;
    discount_percent: string;
    isAdjustment: boolean;
  } | null>(null);

  const [editingPurchaseId, setEditingPurchaseId] = useState<string | number | null>(null);
  const [editPurchaseForm, setEditPurchaseForm] = useState<{
    supplier_name: string;
    qty: string;
    unit_cost: string;
    isAdjustment: boolean;
  } | null>(null);

  const loadAll = useCallback(async () => {
    const [pRes, aRes, sRes, hRes, saRes, puRes, woRes] = await Promise.all([
      fetch(`${API_BASE}/api/products`, { cache: "no-store" }),
      fetch(`${API_BASE}/api/analytics`, { cache: "no-store" }),
      fetch(`${API_BASE}/api/settings`, { cache: "no-store" }),
      fetch(`${API_BASE}/api/health`, { cache: "no-store" }),
      fetch(`${API_BASE}/api/sales`, { cache: "no-store" }),
      fetch(`${API_BASE}/api/purchases`, { cache: "no-store" }),
      fetch(`${API_BASE}/api/website-orders`, { cache: "no-store" }),
    ]);
    if (hRes.ok) setSysHealth(await hRes.json());
    if (!aRes.ok) return false;

    const pData: Product[] = await pRes.json();
    setProducts(pData);
    setAnalytics(await aRes.json());
    if (saRes.ok) setSales(await saRes.json());
    if (puRes.ok) setPurchases(await puRes.json());
    if (woRes.ok) setWebsiteOrders(await woRes.json());
    if (sRes.ok) {
      const sData = await sRes.json();
      setSettings(sData);
      if (sData?.store_discount_active) setSaleDiscount(String(sData.store_discount_percent || 0));
    }
    if (pData[0]) {
      setSaleProd((prev) => prev || pData[0].id);
      setSaleSize((prev) => prev || Object.keys(pData[0].size_stock)[0] || "");
      setPurchProd((prev) => prev || pData[0].id);
      setPurchSize((prev) => prev || Object.keys(pData[0].size_stock)[0] || "");
    }
    return true;
  }, []);

  // Auto-restore saved 30-day admin session cookie on mount
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/admin/session`, { cache: "no-store" });
        const data = await res.json().catch(() => ({}));
        if (data?.authenticated) {
          if (data.email) setEmail(data.email);
          const ok = await loadAll();
          if (ok) setAuthed(true);
        } else {
          const hRes = await fetch(`${API_BASE}/api/health`, { cache: "no-store" });
          if (hRes.ok) setSysHealth(await hRes.json());
        }
      } catch {
        // ignore
      } finally {
        setCheckingSession(false);
      }
    })();
  }, [loadAll]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError("");
    const res = await fetch(`${API_BASE}/api/admin/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, remember: rememberMe }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setLoginError(err.detail || "Incorrect admin email or password.");
      return;
    }
    if (await loadAll()) {
      setPassword("");
      setAuthed(true);
    } else {
      setLoginError("Could not load admin dashboard.");
    }
  }

  async function handleLogout() {
    await fetch(`${API_BASE}/api/admin/session`, { method: "DELETE" });
    setAuthed(false);
    setPassword("");
  }

  const selectedSaleProduct = useMemo(
    () => products.find((p) => p.id === saleProd) || null,
    [products, saleProd]
  );

  const saleMath = useMemo(() => {
    const basePrice = Number(selectedSaleProduct?.price || 0);
    const discPct = Math.max(0, Math.min(80, Math.round(Number(saleDiscount) || 0)));
    const finalUnit = Math.round(basePrice * (1 - discPct / 100));
    const qtyNum = Math.max(1, Number(saleQty) || 1);
    const avail = Number(selectedSaleProduct?.size_stock?.[saleSize] || 0);
    const saleTotal = finalUnit * qtyNum;
    const currentRev = Number(analytics?.sales_revenue || 0);
    const currentCost = Number(analytics?.purchases_cost || 0);
    return {
      basePrice,
      discPct,
      finalUnit,
      qtyNum,
      avail,
      remaining: avail - qtyNum,
      saleTotal,
      projectedRev: currentRev + saleTotal,
      projectedCashflow: currentRev + saleTotal - currentCost,
    };
  }, [selectedSaleProduct, saleSize, saleQty, saleDiscount, analytics]);

  const selectedPurchProduct = useMemo(
    () => products.find((p) => p.id === purchProd) || null,
    [products, purchProd]
  );

  const purchMath = useMemo(() => {
    const qtyNum = Math.max(1, Number(purchQty) || 1);
    const unitCost = Math.max(0, Number(purchCost) || 0);
    const curStock = Number(selectedPurchProduct?.size_stock?.[purchSize] || 0);
    const totalCost = qtyNum * unitCost;
    const currentRev = Number(analytics?.sales_revenue || 0);
    const currentCost = Number(analytics?.purchases_cost || 0);
    return {
      qtyNum,
      unitCost,
      curStock,
      nextStock: curStock + qtyNum,
      totalCost,
      projectedCost: currentCost + totalCost,
      projectedCashflow: currentRev - (currentCost + totalCost),
    };
  }, [selectedPurchProduct, purchSize, purchQty, purchCost, analytics]);

  async function recordSale(e: React.FormEvent) {
    e.preventDefault();
    setSaleMsg("");
    setSaleErr("");
    const res = await fetch(`${API_BASE}/api/sales`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_id: saleProd,
        size: saleSize,
        qty: Number(saleQty),
        discount_percent: Number(saleDiscount) || 0,
        channel: saleChannel,
        customer_name: saleCust,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setSaleErr(data.detail || "Could not record sale.");
      return;
    }
    setSaleCust("");
    setSaleMsg(`Recorded ${saleChannel} sale: +${formatINR(data.total_amount)} (${data.remaining_size_stock} left in ${saleSize})`);
    await loadAll();
  }

  async function handleRevenueAdjust(mode: "subtract" | "add") {
    setAdjMsg("");
    setAdjErr("");
    const amt = Math.round(Number(adjAmount || 0));
    if (!Number.isFinite(amt) || amt <= 0) {
      setAdjErr("Enter an amount greater than ₹0.");
      return;
    }
    const res = await fetch(`${API_BASE}/api/sales/adjust`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: amt,
        mode,
        reason: adjReason.trim(),
        channel: adjChannel,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setAdjErr(data.detail || "Could not update revenue.");
      return;
    }
    setAdjAmount("");
    setAdjReason("");
    setAdjMsg(
      mode === "subtract"
        ? `Deleted ${formatINR(amt)} from ${adjChannel} revenue.`
        : `Added ${formatINR(amt)} to ${adjChannel} revenue.`
    );
    await loadAll();
  }

  async function handleSaveKpiEdit(card: "website" | "revenue" | "cost" | "earnings") {
    setAdjErr("");
    setAdjMsg("");
    setCostAdjErr("");
    setCostAdjMsg("");
    const targetVal = Math.round(Number(kpiInputVal));
    if (!Number.isFinite(targetVal)) {
      setAdjErr("Enter a valid number.");
      return;
    }

    setKpiSaving(true);
    try {
      if (card === "website" || card === "revenue") {
        if (targetVal < 0) {
          setAdjErr("Revenue cannot be negative.");
          return;
        }
        const channel = card === "website" ? "Website" : "All";
        const res = await fetch(`${API_BASE}/api/sales/adjust`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount: targetVal,
            mode: "set",
            channel,
            reason: kpiNote.trim() || `Updated ${card === "website" ? "Website Sales" : "Total Revenue"} to INR ${targetVal}`,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setAdjErr(data.detail || "Could not update revenue.");
          return;
        }
        setAdjMsg(`${card === "website" ? "Website Sales" : "Total Revenue"} set to ${formatINR(targetVal)}.`);
      } else if (card === "cost") {
        if (targetVal < 0) {
          setCostAdjErr("Purchases Cost cannot be negative.");
          return;
        }
        const res = await fetch(`${API_BASE}/api/purchases/adjust`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount: targetVal,
            mode: "set",
            reason: kpiNote.trim() || `Updated Purchases Cost to INR ${targetVal}`,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setCostAdjErr(data.detail || "Could not update cost.");
          return;
        }
        setCostAdjMsg(`Purchases Cost set to ${formatINR(targetVal)}.`);
      } else if (card === "earnings") {
        const currentCost = Number(analytics?.purchases_cost || 0);
        const targetRevenue = targetVal + currentCost;
        if (targetRevenue < 0) {
          setAdjErr(
            `Target Net Earnings (${formatINR(targetVal)}) would require negative total revenue because Purchases Cost is ${formatINR(currentCost)}. Lower Purchases Cost first.`
          );
          return;
        }
        const res = await fetch(`${API_BASE}/api/sales/adjust`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount: targetRevenue,
            mode: "set",
            channel: "All",
            reason: kpiNote.trim() || `Set Net Earnings to INR ${targetVal}`,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setAdjErr(data.detail || "Could not update net earnings.");
          return;
        }
        setAdjMsg(`Net Earnings set to ${formatINR(targetVal)} (Total Revenue adjusted to ${formatINR(targetRevenue)}).`);
      }

      setEditingKpi(null);
      setKpiInputVal("");
      setKpiNote("");
      await loadAll();
    } finally {
      setKpiSaving(false);
    }
  }

  async function handleCostAdjust(mode: "subtract" | "add") {
    setCostAdjMsg("");
    setCostAdjErr("");
    const amt = Math.round(Number(costAdjAmt || 0));
    if (!Number.isFinite(amt) || amt <= 0) {
      setCostAdjErr("Enter an amount greater than ₹0.");
      return;
    }
    const res = await fetch(`${API_BASE}/api/purchases/adjust`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: amt,
        mode,
        reason: costAdjReason.trim(),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setCostAdjErr(data.detail || "Could not update purchases cost.");
      return;
    }
    setCostAdjAmt("");
    setCostAdjReason("");
    setCostAdjMsg(mode === "subtract" ? `Subtracted ${formatINR(amt)} from Purchases Cost.` : `Added ${formatINR(amt)} to Purchases Cost.`);
    await loadAll();
  }

  async function handleResetPurchases(restoreStock: boolean) {
    const label = restoreStock
      ? "Clear ALL Purchases Cost back to ₹0 AND deduct restocked quantities from inventory?"
      : "Clear ALL Purchases Cost back to ₹0 (keep current inventory counts)?";
    if (!confirm(label)) return;
    setCostAdjMsg("");
    setCostAdjErr("");
    const res = await fetch(`${API_BASE}/api/purchases/reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restore_stock: restoreStock }),
    });
    if (res.ok) {
      setCostAdjMsg("All purchases cost reset to ₹0.");
      await loadAll();
    } else {
      setCostAdjErr("Could not reset purchases cost.");
    }
  }

  async function handleResetRevenue(restoreStock: boolean) {
    const label = restoreStock
      ? "Clear ALL sales revenue back to ₹0 AND restore sold sizes back to stock?"
      : "Clear ALL sales revenue back to ₹0 (keep current inventory counts)?";
    if (!confirm(label)) return;
    setAdjMsg("");
    setAdjErr("");
    const res = await fetch(`${API_BASE}/api/sales/reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restore_stock: restoreStock }),
    });
    if (res.ok) {
      setAdjMsg("All sales revenue reset to ₹0.");
      await loadAll();
    } else {
      setAdjErr("Could not reset revenue.");
    }
  }

  async function deleteSale(id: string | number) {
    if (!confirm("Delete this revenue/sale entry? Any sold units will be restored to stock and totals recalculated.")) return;
    const res = await fetch(`${API_BASE}/api/sales/${encodeURIComponent(String(id))}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await loadAll();
    }
  }

  function startEditSale(s: SaleRecord) {
    setEditingSaleId(s.id);
    setEditSaleForm({
      customer_name: s.customer_name || "",
      channel: s.channel || "Website",
      qty: String(s.qty ?? 0),
      unit_price: String(s.unit_price ?? 0),
      discount_percent: String(s.discount_percent ?? 0),
      isAdjustment: Number(s.qty || 0) === 0,
    });
  }

  async function saveEditSale(id: string | number) {
    if (!editSaleForm) return;
    setSaleErr("");
    const bodyPayload = editSaleForm.isAdjustment
      ? {
          customer_name: editSaleForm.customer_name,
          channel: editSaleForm.channel,
          unit_price: Math.round(Number(editSaleForm.unit_price || 0)),
        }
      : {
          customer_name: editSaleForm.customer_name,
          channel: editSaleForm.channel,
          qty: Math.round(Number(editSaleForm.qty || 1)),
          unit_price: Math.round(Number(editSaleForm.unit_price || 0)),
          discount_percent: Math.round(Number(editSaleForm.discount_percent || 0)),
        };

    const res = await fetch(`${API_BASE}/api/sales/${encodeURIComponent(String(id))}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bodyPayload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setSaleErr(data.detail || "Could not update sale.");
      return;
    }
    setEditingSaleId(null);
    setEditSaleForm(null);
    await loadAll();
  }

  async function confirmWebsiteOrder(orderId: string) {
    setOrderMsg("");
    setOrderErr("");
    const res = await fetch(`${API_BASE}/api/website-orders/${encodeURIComponent(orderId)}/confirm`, {
      method: "POST",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setOrderErr(data.detail || "Could not confirm website order.");
      return;
    }
    setOrderMsg(`Confirmed website order (+${formatINR(data.total_amount)}) & updated stock!`);
    await loadAll();
  }

  async function dismissWebsiteOrder(orderId: string) {
    const res = await fetch(`${API_BASE}/api/website-orders/${encodeURIComponent(orderId)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await loadAll();
    }
  }

  async function saveDiscountSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    const res = await fetch(`${API_BASE}/api/settings`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    if (res.ok) {
      setDiscMsg("Storewide discount & store info saved!");
      setTimeout(() => setDiscMsg(""), 3000);
    }
  }

  async function recordPurchase(e: React.FormEvent) {
    e.preventDefault();
    setPurchMsg("");
    const res = await fetch(`${API_BASE}/api/purchases`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_id: purchProd,
        size: purchSize,
        qty: Number(purchQty),
        unit_cost: Number(purchCost),
        supplier_name: purchSup,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setPurchMsg(data.detail || "Could not record purchase.");
      return;
    }
    setPurchSup("");
    setPurchMsg(`Restocked +${purchQty} pcs! Cost: ${formatINR(data.total_cost)} (${data.updated_size_stock} now in ${purchSize})`);
    await loadAll();
  }

  async function deletePurchase(id: string | number) {
    if (!confirm("Undo this supplier purchase? Stock and cost will be recalculated automatically.")) return;
    const res = await fetch(`${API_BASE}/api/purchases/${encodeURIComponent(String(id))}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await loadAll();
    }
  }

  function startEditPurchase(pu: PurchaseRecord) {
    setEditingPurchaseId(pu.id);
    setEditPurchaseForm({
      supplier_name: pu.supplier_name || "",
      qty: String(pu.qty ?? 0),
      unit_cost: String(pu.unit_cost ?? 0),
      isAdjustment: Number(pu.qty || 0) === 0,
    });
  }

  async function saveEditPurchase(id: string | number) {
    if (!editPurchaseForm) return;
    const bodyPayload = editPurchaseForm.isAdjustment
      ? {
          supplier_name: editPurchaseForm.supplier_name,
          unit_cost: Math.round(Number(editPurchaseForm.unit_cost || 0)),
        }
      : {
          supplier_name: editPurchaseForm.supplier_name,
          qty: Math.round(Number(editPurchaseForm.qty || 1)),
          unit_cost: Math.round(Number(editPurchaseForm.unit_cost || 0)),
        };

    const res = await fetch(`${API_BASE}/api/purchases/${encodeURIComponent(String(id))}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bodyPayload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setCostAdjErr(data.detail || "Could not update purchase.");
      return;
    }
    setEditingPurchaseId(null);
    setEditPurchaseForm(null);
    await loadAll();
  }

  async function uploadImageFile(file: File): Promise<{ url: string; storage?: string }> {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${API_BASE}/api/upload`, {
      method: "POST",
      body: fd,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) {
      throw new Error(data.detail || "Image upload failed");
    }
    return data;
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    setUploadError("");
    try {
      const data = await uploadImageFile(file);
      setNewImageUrl(data.url);
      setUploadStorage(data.storage || "cloudinary");
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Image upload failed");
    } finally {
      setUploadingImg(false);
    }
  }

  async function handleRowImageUpload(p: Product, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingRowId(p.id);
    setUploadError("");
    try {
      const data = await uploadImageFile(file);
      const res = await fetch(`${API_BASE}/api/products/${encodeURIComponent(p.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...p, images: [data.url, ...(p.images || []).slice(1)] }),
      });
      if (res.ok) {
        await loadAll();
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Photo update failed");
    } finally {
      setUploadingRowId(null);
    }
  }

  async function addNewProduct(e: React.FormEvent) {
    e.preventDefault();
    const size_stock: Record<string, number> = {};
    newSizes.split(",").forEach((pair) => {
      const [k, v] = pair.split(":").map((x) => x.trim());
      if (k) size_stock[k] = Math.max(0, Number(v) || 1);
    });
    const colors = newColors
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean);
    const res = await fetch(`${API_BASE}/api/products`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: newTitle,
        department: newDept,
        subcategory: newSubcat,
        price: Number(newPrice),
        mrp: Number(newMrp) || Number(newPrice),
        description: newDesc.trim() || `${newTitle} — ${newDept} (${newSubcat})`,
        size_stock: Object.keys(size_stock).length ? size_stock : { "Free Size": 5 },
        colors: colors.length ? colors : ["Standard"],
        images: [newImageUrl || "/images/girls-dress.jpg"],
        is_new: true,
        is_featured: false,
      }),
    });
    if (res.ok) {
      setNewTitle("");
      setNewPrice("");
      setNewMrp("");
      setNewDesc("");
      setNewImageUrl("");
      setUploadStorage("");
      setProdMsg("Product saved to database!");
      setTimeout(() => setProdMsg(""), 3000);
      await loadAll();
    } else {
      const err = await res.json().catch(() => ({}));
      setProdMsg(err.detail || "Could not save product.");
    }
  }

  async function deleteProduct(id: string, title: string) {
    if (!confirm(`Delete "${title}"?`)) return;
    const res = await fetch(`${API_BASE}/api/products/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await loadAll();
    }
  }

  function openEditProductModal(p: Product) {
    setEditProdErr("");
    setEditingProduct(p);
    setEditProdForm({
      title: p.title || "",
      department: p.department || "Girls Wear",
      subcategory: p.subcategory || "Sarees",
      price: String(p.price ?? 0),
      mrp: String(p.mrp ?? 0),
      description: p.description || "",
      colors: (p.colors || []).join(", "),
      imageUrl: p.images?.[0] || "/images/girls-dress.jpg",
      is_new: Boolean(p.is_new),
      is_featured: Boolean(p.is_featured),
      size_stock: { ...(p.size_stock || {}) },
    });
    setNewSizeKey("");
    setNewSizeQty("5");
  }

  async function handleModalImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !editProdForm) return;
    setUploadingModalImg(true);
    setEditProdErr("");
    try {
      const data = await uploadImageFile(file);
      setEditProdForm({ ...editProdForm, imageUrl: data.url });
    } catch (err) {
      setEditProdErr(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploadingModalImg(false);
    }
  }

  async function saveProductEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingProduct || !editProdForm) return;
    setEditProdErr("");
    const priceNum = Math.round(Number(editProdForm.price));
    const mrpNum = Math.round(Number(editProdForm.mrp || 0));
    if (!editProdForm.title.trim() || !Number.isFinite(priceNum) || priceNum <= 0) {
      setEditProdErr("Please enter a valid title and positive selling price.");
      return;
    }

    const cleanedSizes: Record<string, number> = {};
    for (const [k, v] of Object.entries(editProdForm.size_stock)) {
      if (k.trim()) cleanedSizes[k.trim()] = Math.max(0, Math.round(Number(v) || 0));
    }

    const colors = editProdForm.colors
      .split(",")
      .map((c) => c.trim())
      .filter(Boolean);

    const existingExtraImages = (editingProduct.images || []).slice(1);
    const nextImages = [
      editProdForm.imageUrl.trim() || "/images/girls-dress.jpg",
      ...existingExtraImages.filter((u) => u && u !== editProdForm.imageUrl.trim()),
    ];

    setSavingProduct(true);
    try {
      const res = await fetch(`${API_BASE}/api/products/${encodeURIComponent(editingProduct.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editProdForm.title.trim(),
          department: editProdForm.department,
          subcategory: editProdForm.subcategory,
          price: priceNum,
          mrp: mrpNum,
          description: editProdForm.description.trim(),
          size_stock: cleanedSizes,
          colors: colors.length ? colors : ["Standard"],
          images: nextImages,
          is_new: editProdForm.is_new,
          is_featured: editProdForm.is_featured,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditProdErr(data.detail || "Could not update product.");
        return;
      }
      setEditingProduct(null);
      setEditProdForm(null);
      setProdMsg(`Saved changes to "${editProdForm.title.trim()}"!`);
      await loadAll();
    } finally {
      setSavingProduct(false);
    }
  }

  useEffect(() => {
    const p = products.find((x) => x.id === saleProd);
    if (p) setSaleSize(Object.keys(p.size_stock)[0] || "");
  }, [saleProd, products]);

  useEffect(() => {
    const p = products.find((x) => x.id === purchProd);
    if (p) setPurchSize(Object.keys(p.size_stock)[0] || "");
  }, [purchProd, products]);

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-charcoal flex items-center justify-center p-4 text-white text-sm">
        Restoring Admin session...
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="min-h-screen bg-charcoal flex items-center justify-center p-4">
        <form onSubmit={handleLogin} className="bg-white rounded-2xl p-8 w-full max-w-md text-center space-y-4 shadow-2xl">
          <img src="/images/logo-hp-light.png" alt="H&P Logo" className="h-14 mx-auto object-contain" />
          <h1 className="font-serif text-2xl font-semibold">Prakash Admin</h1>
          <p className="text-xs text-charcoal/60">Protected Access • Only exact Admin Gmail + Password allowed</p>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter Admin Gmail (e.g. youradmin@gmail.com)" required className="w-full px-4 py-3 border rounded-xl text-sm" />
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter Admin Password" required className="w-full px-4 py-3 border rounded-xl text-sm" />
          <label className="flex items-center gap-2 text-xs text-charcoal/80 text-left cursor-pointer">
            <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} className="w-4 h-4 accent-charcoal" />
            <span>Stay logged in for 30 days (no need to sign in again)</span>
          </label>
          {loginError && <p className="text-xs text-red-600">{loginError}</p>}
          <button type="submit" className="w-full py-3 bg-charcoal text-white text-xs font-semibold uppercase tracking-widest rounded-xl">
            Sign In
          </button>
          <Link href="/" className="block text-xs text-charcoal/60 underline">
            Return to Storefront
          </Link>
        </form>
      </div>
    );
  }

  const parsedAdj = Math.max(0, Math.round(Number(adjAmount || 0)));
  const parsedCostAdj = Math.max(0, Math.round(Number(costAdjAmt || 0)));
  const currentRev = Number(analytics?.sales_revenue || 0);
  const currentCost = Number(analytics?.purchases_cost || 0);
  const profitMarginPct =
    analytics?.profit_margin_percent ??
    (currentRev > 0 ? Math.round(((currentRev - currentCost) / currentRev) * 100) : 0);

  const filteredCatalog = products.filter((p) => {
    const q = catalogSearch.trim().toLowerCase();
    const deptOk = catalogDeptFilter === "All" || p.department === catalogDeptFilter;
    const textOk =
      !q ||
      p.title.toLowerCase().includes(q) ||
      p.subcategory.toLowerCase().includes(q) ||
      p.department.toLowerCase().includes(q);
    return deptOk && textOk;
  });

  return (
    <div className="min-h-screen bg-[#F7F4F2] p-6 space-y-6">
      <div className="max-w-6xl mx-auto flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold">Prakash Cloth Store — Inventory, Sales &amp; Purchases</h1>
          {sysHealth && (
            <div className="flex flex-wrap gap-2 mt-1.5 text-[11px] font-semibold">
              <span className={`px-2.5 py-0.5 rounded-full ${sysHealth.supabase_tables_ready ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-800"}`}>
                DB: {sysHealth.supabase_tables_ready ? "Supabase Live" : "Local Store DB"}
              </span>
              <span className={`px-2.5 py-0.5 rounded-full ${sysHealth.clerk_configured ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-800"}`}>
                Auth: {sysHealth.clerk_configured ? "Clerk Connected" : "Clerk Missing"}
              </span>
              <span className={`px-2.5 py-0.5 rounded-full ${sysHealth.image_storage === "cloudinary" ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-800"}`}>
                Images: {sysHealth.image_storage === "cloudinary" ? "Cloudinary CDN" : "Local Uploads"}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                Session: Remembered (30 Days)
              </span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadAll()}
            className="px-3 py-2 bg-white border rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <Link href="/" className="px-4 py-2 bg-charcoal text-white text-xs rounded-lg uppercase">
            View Store
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="px-3 py-2 bg-white border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" /> Log Out
          </button>
        </div>
      </div>

      {analytics && (
        <div className="max-w-6xl mx-auto grid grid-cols-2 md:grid-cols-5 gap-4">
          {/* Card 1: Catalog Inventory */}
          <div className="bg-white p-4 rounded-xl flex flex-col justify-between border border-black/5">
            <div>
              <div className="flex items-center justify-between gap-1">
                <div className="text-xs text-charcoal/60">Catalog Inventory</div>
                <a
                  href="#live-catalog"
                  className="text-[11px] font-semibold text-charcoal/70 hover:text-charcoal inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-stone-100 hover:bg-stone-200"
                  title="Edit products, prices & sizes below"
                >
                  <Pencil className="w-2.5 h-2.5" /> Edit
                </a>
              </div>
              <div className="text-2xl font-bold mt-1">{analytics.total_units} pcs</div>
              <div className="text-[11px] text-charcoal/55 mt-0.5">
                {analytics.total_products} styles • {formatINR(analytics.inventory_value || 0)} value
              </div>
            </div>
          </div>

          {/* Card 2: Website Sales */}
          <div className="bg-white p-4 rounded-xl border-l-4 border-sky-500 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-1">
                <div className="text-xs text-charcoal/60">Website Sales</div>
                <button
                  type="button"
                  onClick={() => {
                    if (editingKpi === "website") {
                      setEditingKpi(null);
                    } else {
                      setEditingKpi("website");
                      setKpiInputVal(String(analytics.website_sales_revenue || 0));
                      setKpiNote("");
                    }
                  }}
                  className="text-[11px] font-semibold text-sky-700 hover:bg-sky-50 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-sky-200"
                >
                  <Pencil className="w-2.5 h-2.5" /> {editingKpi === "website" ? "Close" : "Edit"}
                </button>
              </div>
              <div className="text-2xl font-bold text-sky-700 mt-1">{formatINR(analytics.website_sales_revenue || 0)}</div>
              <div className="text-[11px] text-charcoal/55 mt-0.5">
                {analytics.website_sales_units || 0} pcs • {analytics.website_sales_count || 0} orders
              </div>
            </div>
            {editingKpi === "website" && (
              <div className="mt-2.5 pt-2 border-t space-y-1.5">
                <input
                  type="number"
                  min={0}
                  value={kpiInputVal}
                  onChange={(e) => setKpiInputVal(e.target.value)}
                  placeholder="Exact Website Sales (₹)"
                  className="w-full px-2 py-1 border rounded text-xs"
                />
                <input
                  value={kpiNote}
                  onChange={(e) => setKpiNote(e.target.value)}
                  placeholder="Reason (optional)"
                  className="w-full px-2 py-1 border rounded text-[11px]"
                />
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={kpiSaving}
                    onClick={() => handleSaveKpiEdit("website")}
                    className="flex-1 py-1 bg-sky-700 text-white rounded text-[11px] font-semibold"
                  >
                    {kpiSaving ? "Saving..." : "Save"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingKpi(null)}
                    className="px-2 py-1 border rounded text-[11px]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Card 3: Total Sales Revenue */}
          <div className="bg-white p-4 rounded-xl flex flex-col justify-between border border-black/5">
            <div>
              <div className="flex items-center justify-between gap-1">
                <div className="text-xs text-charcoal/60">Total Sales Revenue</div>
                <button
                  type="button"
                  onClick={() => {
                    if (editingKpi === "revenue") {
                      setEditingKpi(null);
                    } else {
                      setEditingKpi("revenue");
                      setKpiInputVal(String(analytics.sales_revenue || 0));
                      setKpiNote("");
                    }
                  }}
                  className="text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-emerald-200"
                >
                  <Pencil className="w-2.5 h-2.5" /> {editingKpi === "revenue" ? "Close" : "Edit"}
                </button>
              </div>
              <div className="text-2xl font-bold text-emerald-700 mt-1">{formatINR(analytics.sales_revenue)}</div>
              <div className="text-[11px] text-charcoal/55 mt-0.5">
                {analytics.sales_units || 0} pcs sold ({analytics.sales_count || 0} entries)
              </div>
            </div>
            {editingKpi === "revenue" && (
              <div className="mt-2.5 pt-2 border-t space-y-1.5">
                <input
                  type="number"
                  min={0}
                  value={kpiInputVal}
                  onChange={(e) => setKpiInputVal(e.target.value)}
                  placeholder="Exact Total Revenue (₹)"
                  className="w-full px-2 py-1 border rounded text-xs"
                />
                <input
                  value={kpiNote}
                  onChange={(e) => setKpiNote(e.target.value)}
                  placeholder="Reason (optional)"
                  className="w-full px-2 py-1 border rounded text-[11px]"
                />
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={kpiSaving}
                    onClick={() => handleSaveKpiEdit("revenue")}
                    className="flex-1 py-1 bg-emerald-700 text-white rounded text-[11px] font-semibold"
                  >
                    {kpiSaving ? "Saving..." : "Save"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingKpi(null)}
                    className="px-2 py-1 border rounded text-[11px]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Card 4: Purchases Cost */}
          <div className="bg-white p-4 rounded-xl flex flex-col justify-between border border-black/5">
            <div>
              <div className="flex items-center justify-between gap-1">
                <div className="text-xs text-charcoal/60">Purchases Cost</div>
                <button
                  type="button"
                  onClick={() => {
                    if (editingKpi === "cost") {
                      setEditingKpi(null);
                    } else {
                      setEditingKpi("cost");
                      setKpiInputVal(String(analytics.purchases_cost || 0));
                      setKpiNote("");
                    }
                  }}
                  className="text-[11px] font-semibold text-charcoal hover:bg-stone-100 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border"
                >
                  <Pencil className="w-2.5 h-2.5" /> {editingKpi === "cost" ? "Close" : "Edit"}
                </button>
              </div>
              <div className="text-2xl font-bold mt-1">{formatINR(analytics.purchases_cost)}</div>
              <div className="text-[11px] text-charcoal/55 mt-0.5">
                {analytics.purchases_units || 0} pcs restocked
              </div>
            </div>
            {editingKpi === "cost" && (
              <div className="mt-2.5 pt-2 border-t space-y-1.5">
                <input
                  type="number"
                  min={0}
                  value={kpiInputVal}
                  onChange={(e) => setKpiInputVal(e.target.value)}
                  placeholder="Exact Purchases Cost (₹)"
                  className="w-full px-2 py-1 border rounded text-xs"
                />
                <input
                  value={kpiNote}
                  onChange={(e) => setKpiNote(e.target.value)}
                  placeholder="Reason (optional)"
                  className="w-full px-2 py-1 border rounded text-[11px]"
                />
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={kpiSaving}
                    onClick={() => handleSaveKpiEdit("cost")}
                    className="flex-1 py-1 bg-charcoal text-white rounded text-[11px] font-semibold"
                  >
                    {kpiSaving ? "Saving..." : "Save"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingKpi(null)}
                    className="px-2 py-1 border rounded text-[11px]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Card 5: Net Cashflow & Earnings */}
          <div className="bg-white p-4 rounded-xl border-l-4 border-emerald-600 flex flex-col justify-between col-span-2 md:col-span-1">
            <div>
              <div className="flex items-center justify-between gap-1">
                <div className="text-xs text-charcoal/60">Net Earnings (Rev − Cost)</div>
                <button
                  type="button"
                  onClick={() => {
                    if (editingKpi === "earnings") {
                      setEditingKpi(null);
                    } else {
                      setEditingKpi("earnings");
                      setKpiInputVal(String(analytics.net_cashflow || 0));
                      setKpiNote("");
                    }
                  }}
                  className="text-[11px] font-semibold text-emerald-700 hover:bg-emerald-50 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-emerald-200"
                >
                  <Pencil className="w-2.5 h-2.5" /> {editingKpi === "earnings" ? "Close" : "Edit"}
                </button>
              </div>
              <div className={`text-2xl font-bold mt-1 ${analytics.net_cashflow >= 0 ? "text-emerald-700" : "text-red-700"}`}>
                {formatINR(analytics.net_cashflow)}
              </div>
              <div className="text-[11px] text-charcoal/55 mt-0.5">
                {profitMarginPct}% margin • In-store: {formatINR(analytics.instore_sales_revenue || 0)}
              </div>
            </div>
            {editingKpi === "earnings" && (
              <div className="mt-2.5 pt-2 border-t space-y-1.5">
                <input
                  type="number"
                  value={kpiInputVal}
                  onChange={(e) => setKpiInputVal(e.target.value)}
                  placeholder="Target Net Earnings (₹)"
                  className="w-full px-2 py-1 border rounded text-xs"
                />
                <input
                  value={kpiNote}
                  onChange={(e) => setKpiNote(e.target.value)}
                  placeholder="Reason (optional)"
                  className="w-full px-2 py-1 border rounded text-[11px]"
                />
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={kpiSaving}
                    onClick={() => handleSaveKpiEdit("earnings")}
                    className="flex-1 py-1 bg-emerald-700 text-white rounded text-[11px] font-semibold"
                  >
                    {kpiSaving ? "Saving..." : "Save"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingKpi(null)}
                    className="px-2 py-1 border rounded text-[11px]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Earnings Overview + Revenue & Purchases Cost Maths */}
      <div className="max-w-6xl mx-auto bg-white p-5 rounded-2xl space-y-3 border border-black/5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-lg font-semibold flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-700" /> Earnings Summary &amp; Financial Maths
            </h2>
            <p className="text-xs text-charcoal/60">
              See how much you earn overall and directly add, subtract, or reset Sales Revenue &amp; Purchases Cost.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border p-0.5 bg-stone-50 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setMathsTab("revenue")}
                className={`px-3 py-1 rounded-md ${mathsTab === "revenue" ? "bg-charcoal text-white" : "text-charcoal/70 hover:text-charcoal"}`}
              >
                Sales Revenue Math
              </button>
              <button
                type="button"
                onClick={() => setMathsTab("cost")}
                className={`px-3 py-1 rounded-md ${mathsTab === "cost" ? "bg-charcoal text-white" : "text-charcoal/70 hover:text-charcoal"}`}
              >
                Purchases Cost Math
              </button>
            </div>
            {mathsTab === "revenue" ? (
              <button
                type="button"
                onClick={() => handleResetRevenue(false)}
                className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset Revenue to ₹0
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleResetPurchases(false)}
                className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset Purchases Cost to ₹0
              </button>
            )}
          </div>
        </div>

        {analytics && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-xl bg-blushSoft/40 border border-champagne/30 text-xs">
            <div>
              <span className="text-charcoal/60 block">Total Revenue Earned</span>
              <strong className="text-emerald-700 text-sm">{formatINR(analytics.sales_revenue)}</strong>
            </div>
            <div>
              <span className="text-charcoal/60 block">Purchases Cost Spent</span>
              <strong className="text-charcoal text-sm">−{formatINR(analytics.purchases_cost)}</strong>
            </div>
            <div>
              <span className="text-charcoal/60 block">Net Profit / Earnings</span>
              <strong className={`text-sm ${analytics.net_cashflow >= 0 ? "text-emerald-700" : "text-red-700"}`}>
                {formatINR(analytics.net_cashflow)} ({profitMarginPct}%)
              </strong>
            </div>
            <div>
              <span className="text-charcoal/60 block">Channel Breakdown</span>
              <strong className="text-sky-700 text-sm">
                Web {formatINR(analytics.website_sales_revenue || 0)} • Shop {formatINR(analytics.instore_sales_revenue || 0)}
              </strong>
            </div>
          </div>
        )}

        {mathsTab === "revenue" ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-center">
              <input
                type="number"
                min={1}
                value={adjAmount}
                onChange={(e) => setAdjAmount(e.target.value)}
                placeholder="Amount (₹)"
                className="px-3 py-2 border rounded-xl text-sm"
              />
              <input
                value={adjReason}
                onChange={(e) => setAdjReason(e.target.value)}
                placeholder="Reason (e.g. Return / Correction)"
                className="px-3 py-2 border rounded-xl text-sm lg:col-span-2"
              />
              <select value={adjChannel} onChange={(e) => setAdjChannel(e.target.value)} className="px-3 py-2 border rounded-xl text-sm">
                <option value="Website">Website Revenue</option>
                <option value="In-Store">In-Store Revenue</option>
              </select>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleRevenueAdjust("subtract")}
                  className="flex-1 py-2 px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
                >
                  <MinusCircle className="w-3.5 h-3.5" /> Delete ₹
                </button>
                <button
                  type="button"
                  onClick={() => handleRevenueAdjust("add")}
                  className="flex-1 py-2 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
                >
                  <PlusCircle className="w-3.5 h-3.5" /> Add ₹
                </button>
              </div>
            </div>
            {parsedAdj > 0 && (
              <div className="text-[11px] text-charcoal/70 flex flex-wrap gap-4">
                <span>
                  If deleted: {formatINR(currentRev)} − {formatINR(parsedAdj)} ={" "}
                  <strong>{formatINR(currentRev - parsedAdj)}</strong>
                </span>
                <span>
                  If added: {formatINR(currentRev)} + {formatINR(parsedAdj)} ={" "}
                  <strong>{formatINR(currentRev + parsedAdj)}</strong>
                </span>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 items-center">
              <input
                type="number"
                min={1}
                value={costAdjAmt}
                onChange={(e) => setCostAdjAmt(e.target.value)}
                placeholder="Cost Amount (₹)"
                className="px-3 py-2 border rounded-xl text-sm"
              />
              <input
                value={costAdjReason}
                onChange={(e) => setCostAdjReason(e.target.value)}
                placeholder="Reason (e.g. Freight / Supplier Credit)"
                className="px-3 py-2 border rounded-xl text-sm lg:col-span-2"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleCostAdjust("subtract")}
                  className="flex-1 py-2 px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
                >
                  <MinusCircle className="w-3.5 h-3.5" /> Delete ₹
                </button>
                <button
                  type="button"
                  onClick={() => handleCostAdjust("add")}
                  className="flex-1 py-2 px-3 rounded-xl bg-charcoal hover:bg-black text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
                >
                  <PlusCircle className="w-3.5 h-3.5" /> Add ₹
                </button>
              </div>
            </div>
            {parsedCostAdj > 0 && (
              <div className="text-[11px] text-charcoal/70 flex flex-wrap gap-4">
                <span>
                  If deleted: {formatINR(currentCost)} − {formatINR(parsedCostAdj)} ={" "}
                  <strong>{formatINR(currentCost - parsedCostAdj)}</strong> (Earnings ↑ to {formatINR(currentRev - (currentCost - parsedCostAdj))})
                </span>
                <span>
                  If added: {formatINR(currentCost)} + {formatINR(parsedCostAdj)} ={" "}
                  <strong>{formatINR(currentCost + parsedCostAdj)}</strong> (Earnings ↓ to {formatINR(currentRev - (currentCost + parsedCostAdj))})
                </span>
              </div>
            )}
          </>
        )}

        {adjMsg && <p className="text-xs font-semibold text-emerald-700">{adjMsg}</p>}
        {adjErr && <p className="text-xs font-semibold text-red-600">{adjErr}</p>}
        {costAdjMsg && <p className="text-xs font-semibold text-emerald-700">{costAdjMsg}</p>}
        {costAdjErr && <p className="text-xs font-semibold text-red-600">{costAdjErr}</p>}
      </div>

      {/* Pending Website WhatsApp Orders Queue */}
      {(websiteOrders.length > 0 || orderMsg || orderErr) && (
        <div className="max-w-6xl mx-auto bg-white p-6 rounded-2xl space-y-3 border border-sky-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-lg font-semibold flex items-center gap-2">
                <Globe className="w-4 h-4 text-sky-700" /> Website Orders Pending Confirmation ({websiteOrders.length})
              </h2>
              <p className="text-xs text-charcoal/60">
                Orders submitted from the storefront WhatsApp checkout. Confirm to deduct size stock &amp; add to Website Sales math.
              </p>
            </div>
            {orderMsg && <span className="text-xs font-semibold text-emerald-700">{orderMsg}</span>}
            {orderErr && <span className="text-xs font-semibold text-red-600">{orderErr}</span>}
          </div>
          {websiteOrders.length > 0 && (
            <div className="space-y-2.5">
              {websiteOrders.map((ord) => (
                <div key={ord.id} className="p-3.5 rounded-xl bg-blushSoft/40 border border-blush/60 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 text-xs">
                    <div className="font-semibold">
                      {ord.customer_name} • <span className="text-emerald-800">{formatINR(ord.total_amount)}</span>
                    </div>
                    <div className="text-charcoal/75">
                      {ord.items.map((it, idx) => (
                        <span key={idx} className="mr-3">
                          {it.qty}× {it.title} ({it.size}, {it.color}) — {formatINR(it.unit_price)}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => confirmWebsiteOrder(ord.id)}
                      className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Confirm Sale &amp; Update Math
                    </button>
                    <button
                      type="button"
                      onClick={() => dismissWebsiteOrder(ord.id)}
                      className="px-3 py-2 rounded-lg border text-xs text-charcoal/70 hover:bg-white"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">
        <form onSubmit={recordSale} className="bg-white p-6 rounded-2xl space-y-3">
          <h2 className="font-serif text-lg font-semibold">Record Sale (Auto-Deducts Size Stock &amp; Updates Math)</h2>
          <select value={saleProd} onChange={(e) => setSaleProd(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm">
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} ({formatINR(p.price)})
              </option>
            ))}
          </select>
          <div className="grid grid-cols-3 gap-2">
            <select value={saleSize} onChange={(e) => setSaleSize(e.target.value)} className="px-3 py-2 border rounded-xl text-sm">
              {Object.entries(selectedSaleProduct?.size_stock || {}).map(([s, q]) => (
                <option key={s} value={s}>
                  {s} ({q} left)
                </option>
              ))}
            </select>
            <input type="number" min={1} value={saleQty} onChange={(e) => setSaleQty(e.target.value)} placeholder="Qty" className="px-3 py-2 border rounded-xl text-sm" />
            <select value={saleChannel} onChange={(e) => setSaleChannel(e.target.value)} className="px-3 py-2 border rounded-xl text-sm">
              <option value="Website">Website Order</option>
              <option value="WhatsApp">WhatsApp</option>
              <option value="In-Store">In-Store Walk-in</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input value={saleCust} onChange={(e) => setSaleCust(e.target.value)} placeholder="Customer Name" required className="px-3 py-2 border rounded-xl text-sm" />
            <input type="number" min={0} max={80} value={saleDiscount} onChange={(e) => setSaleDiscount(e.target.value)} placeholder="Discount %" className="px-3 py-2 border rounded-xl text-sm" />
          </div>

          {/* Live Sale Math Preview */}
          {selectedSaleProduct && (
            <div className="p-3 rounded-xl bg-blushSoft/60 border border-blush text-xs space-y-1">
              <div className="flex items-center justify-between font-semibold">
                <span className="inline-flex items-center gap-1 text-charcoal/80">
                  <Calculator className="w-3.5 h-3.5" /> Sale Math Preview
                </span>
                <span className="text-emerald-800 text-sm font-bold">Total: {formatINR(saleMath.saleTotal)}</span>
              </div>
              <div className="flex flex-wrap justify-between text-[11px] text-charcoal/75">
                <span>
                  {saleMath.qtyNum} × {formatINR(saleMath.finalUnit)}
                  {saleMath.discPct > 0 ? ` (${saleMath.discPct}% off ${formatINR(saleMath.basePrice)})` : ""}
                </span>
                <span className={saleMath.remaining < 0 ? "text-red-600 font-semibold" : ""}>
                  {saleSize} stock: {saleMath.avail} → {saleMath.remaining} left
                </span>
              </div>
              <div className="flex justify-between text-[11px] text-charcoal/70 pt-0.5 border-t border-blush/60">
                <span>New Revenue: {formatINR(saleMath.projectedRev)}</span>
                <span>New Cashflow: {formatINR(saleMath.projectedCashflow)}</span>
              </div>
            </div>
          )}

          {saleMsg && <p className="text-xs font-semibold text-emerald-700">{saleMsg}</p>}
          {saleErr && <p className="text-xs font-semibold text-red-600">{saleErr}</p>}
          <button type="submit" className="w-full py-2.5 bg-charcoal text-white text-xs font-semibold uppercase rounded-xl">
            Record {saleChannel} Sale ({formatINR(saleMath.saleTotal)})
          </button>
        </form>

        <form onSubmit={recordPurchase} className="bg-white p-6 rounded-2xl space-y-3">
          <h2 className="font-serif text-lg font-semibold">Record Supplier Purchase (Auto-Adds Size Stock)</h2>
          <select value={purchProd} onChange={(e) => setPurchProd(e.target.value)} className="w-full px-3 py-2 border rounded-xl text-sm">
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-3 gap-2">
            <select value={purchSize} onChange={(e) => setPurchSize(e.target.value)} className="px-3 py-2 border rounded-xl text-sm">
              {Object.entries(selectedPurchProduct?.size_stock || {}).map(([s, q]) => (
                <option key={s} value={s}>
                  {s} ({q})
                </option>
              ))}
            </select>
            <input type="number" min={1} value={purchQty} onChange={(e) => setPurchQty(e.target.value)} placeholder="Qty" className="px-3 py-2 border rounded-xl text-sm" />
            <input type="number" min={1} value={purchCost} onChange={(e) => setPurchCost(e.target.value)} placeholder="Unit ₹" className="px-3 py-2 border rounded-xl text-sm" />
          </div>
          <input value={purchSup} onChange={(e) => setPurchSup(e.target.value)} placeholder="Supplier Name" required className="w-full px-3 py-2 border rounded-xl text-sm" />

          {/* Live Purchase Math Preview */}
          {selectedPurchProduct && (
            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-1">
              <div className="flex items-center justify-between font-semibold">
                <span className="inline-flex items-center gap-1 text-charcoal/80">
                  <Calculator className="w-3.5 h-3.5" /> Purchase Math Preview
                </span>
                <span className="text-charcoal text-sm font-bold">Cost: {formatINR(purchMath.totalCost)}</span>
              </div>
              <div className="flex flex-wrap justify-between text-[11px] text-charcoal/75">
                <span>
                  {purchMath.qtyNum} × {formatINR(purchMath.unitCost)}
                </span>
                <span>
                  {purchSize} stock: {purchMath.curStock} → {purchMath.nextStock} pcs
                </span>
              </div>
              <div className="flex justify-between text-[11px] text-charcoal/70 pt-0.5 border-t border-stone-200">
                <span>New Purchases Cost: {formatINR(purchMath.projectedCost)}</span>
                <span>New Cashflow: {formatINR(purchMath.projectedCashflow)}</span>
              </div>
            </div>
          )}

          {purchMsg && <p className="text-xs font-semibold text-emerald-700">{purchMsg}</p>}
          <button type="submit" className="w-full py-2.5 bg-champagneDark text-white text-xs font-semibold uppercase rounded-xl">
            Record Purchase ({formatINR(purchMath.totalCost)})
          </button>
        </form>
      </div>

      <form onSubmit={addNewProduct} className="max-w-6xl mx-auto bg-white p-6 rounded-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-lg font-semibold">Add New Product</h2>
            <p className="text-xs text-charcoal/60">Uploads garment photo to Cloudinary CDN and saves product + size-wise stock.</p>
          </div>
          {uploadStorage && <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800">Uploaded via {uploadStorage}</span>}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Product Title (e.g. Banarasi Silk Saree)" required className="px-3 py-2 border rounded-xl text-sm" />
          <select value={newDept} onChange={(e) => setNewDept(e.target.value)} className="px-3 py-2 border rounded-xl text-sm">
            <option>Girls Wear</option>
            <option>Girls Kids Wear</option>
            <option>Men's Wear</option>
            <option>Kids Boys Wear</option>
          </select>
          <select value={newSubcat} onChange={(e) => setNewSubcat(e.target.value)} className="px-3 py-2 border rounded-xl text-sm">
            <option>Sarees</option>
            <option>Fancy Dresses</option>
            <option>Fancy Tops</option>
            <option>Jeans</option>
            <option>Shirts</option>
            <option>T-Shirts</option>
            <option>Lowers</option>
            <option>Undergarments</option>
          </select>
          <input type="number" min={1} value={newPrice} onChange={(e) => setNewPrice(e.target.value)} placeholder="Selling Price (₹)" required className="px-3 py-2 border rounded-xl text-sm" />
          <input type="number" min={0} value={newMrp} onChange={(e) => setNewMrp(e.target.value)} placeholder="MRP (₹, optional)" className="px-3 py-2 border rounded-xl text-sm" />
          <input value={newSizes} onChange={(e) => setNewSizes(e.target.value)} placeholder="Sizes (e.g. 0 Size:5, 1-2 Yrs:6)" className="px-3 py-2 border rounded-xl text-sm" />
          <input value={newColors} onChange={(e) => setNewColors(e.target.value)} placeholder="Colors (comma-separated)" className="px-3 py-2 border rounded-xl text-sm" />
          <input value={newDesc} onChange={(e) => setNewDesc(e.target.value)} placeholder="Short Description (optional)" className="px-3 py-2 border rounded-xl text-sm md:col-span-2" />
          <div className="md:col-span-3 flex flex-wrap items-center gap-3">
            <label className="px-4 py-2 rounded-xl border border-charcoal/20 text-xs font-semibold cursor-pointer hover:bg-blushSoft/40">
              {uploadingImg ? "Uploading..." : "Upload Photo"}
              <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
            </label>
            <input value={newImageUrl} onChange={(e) => setNewImageUrl(e.target.value)} placeholder="Or paste image URL" className="flex-1 min-w-[180px] px-3 py-2 border rounded-xl text-sm" />
            {newImageUrl && <img src={newImageUrl} alt="Preview" className="w-10 h-10 rounded-lg object-cover border" />}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button type="submit" disabled={uploadingImg} className="px-5 py-2.5 bg-charcoal text-white text-xs font-semibold uppercase rounded-xl">
            Add Product
          </button>
          {prodMsg && <span className="text-xs text-emerald-700 font-semibold">{prodMsg}</span>}
          {uploadError && <span className="text-xs text-red-600 font-semibold">{uploadError}</span>}
        </div>
      </form>

      {settings && (
        <form onSubmit={saveDiscountSettings} className="max-w-6xl mx-auto bg-white p-6 rounded-2xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-lg font-semibold">Storewide Sale Discount, Contact &amp; Storefront Content</h2>
              <p className="text-xs text-charcoal/60">Edit sale discounts, WhatsApp/call numbers, timings, announcements, hero banners, and AI FAQs.</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold">
                <input type="checkbox" checked={Boolean(settings.store_discount_active)} onChange={(e) => setSettings({ ...settings, store_discount_active: e.target.checked })} />
                Discount Active
              </label>
              <button
                type="button"
                onClick={() => setShowAdvancedSettings((v) => !v)}
                className="px-3 py-1.5 rounded-lg border text-xs font-semibold hover:bg-blushSoft/40"
              >
                {showAdvancedSettings ? "Hide Hero, Banners & FAQs" : "Edit Hero, Banners & FAQs"}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-charcoal/60 mb-1">Discount %</label>
              <input type="number" min={0} max={80} value={settings.store_discount_percent ?? 0} onChange={(e) => setSettings({ ...settings, store_discount_percent: Number(e.target.value) })} placeholder="Discount %" className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-charcoal/60 mb-1">Discount Department</label>
              <select value={settings.store_discount_dept || "All"} onChange={(e) => setSettings({ ...settings, store_discount_dept: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm">
                <option value="All">All Departments</option>
                <option value="Girls Wear">Girls Wear</option>
                <option value="Girls Kids Wear">Girls Kids Wear</option>
                <option value="Men's Wear">Men's Wear</option>
                <option value="Kids Boys Wear">Kids Boys Wear</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-charcoal/60 mb-1">Offer Badge Label</label>
              <input value={settings.store_discount_label || ""} onChange={(e) => setSettings({ ...settings, store_discount_label: e.target.value })} placeholder="Offer Label (e.g. Festive Sale)" className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-charcoal/60 mb-1">Store Address</label>
              <input value={settings.store_address || ""} onChange={(e) => setSettings({ ...settings, store_address: e.target.value })} placeholder="Store Address" className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-charcoal/60 mb-1">WhatsApp Order Number (with country code)</label>
              <input value={settings.whatsapp_number || ""} onChange={(e) => setSettings({ ...settings, whatsapp_number: e.target.value })} placeholder="e.g. 918319471190" className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-charcoal/60 mb-1">Display Phone Number</label>
              <input value={settings.display_phone || ""} onChange={(e) => setSettings({ ...settings, display_phone: e.target.value })} placeholder="e.g. +91 83194 71190" className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-charcoal/60 mb-1">Store Timings</label>
              <input value={settings.store_timings || ""} onChange={(e) => setSettings({ ...settings, store_timings: e.target.value })} placeholder="e.g. 10:30 AM – 9:30 PM Daily" className="w-full px-3 py-2 border rounded-xl text-sm" />
            </div>
          </div>

          {showAdvancedSettings && (
            <div className="pt-3 border-t space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-charcoal/60 mb-1">Top Announcement Left</label>
                  <input value={settings.announcement_left || ""} onChange={(e) => setSettings({ ...settings, announcement_left: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-charcoal/60 mb-1">Top Announcement Right</label>
                  <input value={settings.announcement_right || ""} onChange={(e) => setSettings({ ...settings, announcement_right: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-charcoal/60 mb-1">Hero Title</label>
                  <input value={settings.hero_title || ""} onChange={(e) => setSettings({ ...settings, hero_title: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-charcoal/60 mb-1">Hero Script Accent</label>
                  <input value={settings.hero_script || ""} onChange={(e) => setSettings({ ...settings, hero_script: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-charcoal/60 mb-1">Hero Subtitle</label>
                <textarea rows={2} value={settings.hero_subtitle || ""} onChange={(e) => setSettings({ ...settings, hero_subtitle: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-charcoal/60 mb-1">Promo Eyebrow</label>
                  <input value={settings.promo_eyebrow || ""} onChange={(e) => setSettings({ ...settings, promo_eyebrow: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-charcoal/60 mb-1">Promo Headline</label>
                  <input value={settings.promo_headline || ""} onChange={(e) => setSettings({ ...settings, promo_headline: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-charcoal/60 mb-1">Promo Subtext</label>
                  <input value={settings.promo_subtext || ""} onChange={(e) => setSettings({ ...settings, promo_subtext: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-charcoal/60 mb-1">AI Concierge FAQs &amp; Store Policies</label>
                <textarea rows={3} value={settings.ai_faqs || ""} onChange={(e) => setSettings({ ...settings, ai_faqs: e.target.value })} className="w-full px-3 py-2 border rounded-xl text-sm" />
              </div>
            </div>
          )}

          <div className="flex items-center gap-3">
            <button type="submit" className="px-5 py-2.5 bg-charcoal text-white text-xs font-semibold uppercase rounded-xl inline-flex items-center gap-1.5">
              <Save className="w-3.5 h-3.5" /> Save All Store Settings
            </button>
            {discMsg && <span className="text-xs text-emerald-700 font-semibold">{discMsg}</span>}
          </div>
        </form>
      )}

      {/* Catalog Management Table */}
      <div id="live-catalog" className="max-w-6xl mx-auto bg-white p-6 rounded-2xl space-y-3 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-serif text-lg font-semibold">Live Catalog ({filteredCatalog.length} of {products.length} styles)</h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="Search title, category..."
              className="px-3 py-1.5 border rounded-xl text-xs"
            />
            <select
              value={catalogDeptFilter}
              onChange={(e) => setCatalogDeptFilter(e.target.value)}
              className="px-3 py-1.5 border rounded-xl text-xs"
            >
              <option value="All">All Departments</option>
              <option value="Girls Wear">Girls Wear</option>
              <option value="Girls Kids Wear">Girls Kids Wear</option>
              <option value="Men's Wear">Men's Wear</option>
              <option value="Kids Boys Wear">Kids Boys Wear</option>
            </select>
          </div>
        </div>
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="border-b text-charcoal/60">
              <th className="py-2 pr-3">Product</th>
              <th className="py-2 pr-3">Department</th>
              <th className="py-2 pr-3">Price / MRP</th>
              <th className="py-2 pr-3">Size-Wise Stock</th>
              <th className="py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredCatalog.map((p) => (
              <tr key={p.id} className="border-b last:border-0">
                <td className="py-2.5 pr-3 font-medium">
                  <div className="flex items-center gap-2.5">
                    <img src={p.images?.[0] || "/images/girls-dress.jpg"} alt={p.title} className="w-9 h-11 rounded-md object-cover border shrink-0" />
                    <div>
                      <div>{p.title}</div>
                      <div className="text-[10px] text-charcoal/50 flex gap-1.5">
                        {p.is_new && <span className="text-emerald-700 font-semibold">NEW</span>}
                        {p.is_featured && <span className="text-sky-700 font-semibold">FEATURED</span>}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="py-2.5 pr-3 text-charcoal/70">
                  {p.department} • {p.subcategory}
                </td>
                <td className="py-2.5 pr-3 font-semibold">
                  {formatINR(p.price)}
                  {p.mrp > p.price && <span className="block text-[10px] text-charcoal/45 line-through">{formatINR(p.mrp)}</span>}
                </td>
                <td className="py-2.5 pr-3">
                  <div className="flex flex-wrap gap-1">
                    {Object.entries(p.size_stock).map(([sz, cnt]) => (
                      <span key={sz} className="px-1.5 py-0.5 rounded bg-blushSoft text-[10px]">
                        {sz}: {cnt}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="py-2.5 text-right whitespace-nowrap space-x-2">
                  <label className="px-2 py-1 rounded border text-[11px] hover:bg-blushSoft cursor-pointer inline-block">
                    {uploadingRowId === p.id ? "Uploading..." : "Photo"}
                    <input type="file" accept="image/*" onChange={(e) => handleRowImageUpload(p, e)} className="hidden" />
                  </label>
                  <button type="button" onClick={() => openEditProductModal(p)} className="px-2.5 py-1 rounded border border-charcoal/25 text-[11px] font-semibold hover:bg-blushSoft inline-flex items-center gap-1">
                    <Pencil className="w-3 h-3" /> Edit All
                  </button>
                  <button type="button" onClick={() => deleteProduct(p.id, p.title)} className="p-1 text-charcoal/50 hover:text-red-600 inline-flex align-middle" aria-label="Delete product">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Recent Sales & Purchases */}
      <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white p-6 rounded-2xl space-y-3">
          <h2 className="font-serif text-lg font-semibold">Recent Sales &amp; Revenue Entries ({sales.length})</h2>
          {sales.length === 0 ? (
            <p className="text-xs text-charcoal/50">No sales recorded yet — revenue starts at ₹0 until you confirm a website order or record a sale.</p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
              {sales.slice(0, 25).map((s) => (
                <div key={String(s.id)} className="border-b pb-2 space-y-2">
                  <div className="flex justify-between items-center gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{s.product_title}</div>
                      <div className="text-charcoal/60 flex flex-wrap items-center gap-1.5">
                        <span>
                          {s.customer_name}
                          {s.qty > 0 ? ` • ${s.size} × ${s.qty} @ ${formatINR(s.unit_price)}` : ""}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 text-[10px] font-semibold">
                          {s.channel || "Website"}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className={`font-bold ${s.total_amount >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                        {s.total_amount >= 0 ? `+${formatINR(s.total_amount)}` : `−${formatINR(Math.abs(s.total_amount))}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => (editingSaleId === s.id ? setEditingSaleId(null) : startEditSale(s))}
                        className="px-2 py-1 rounded border text-[11px] hover:bg-stone-50 inline-flex items-center gap-1"
                        title="Edit sale entry"
                      >
                        <Pencil className="w-3 h-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSale(s.id)}
                        className="px-2 py-1 rounded border border-red-200 text-[11px] text-red-700 hover:bg-red-50 inline-flex items-center gap-1"
                        title="Delete entry and recalculate math"
                      >
                        <Trash2 className="w-3 h-3" /> Delete
                      </button>
                    </div>
                  </div>
                  {editingSaleId === s.id && editSaleForm && (
                    <div className="p-2.5 rounded-xl bg-stone-50 border grid grid-cols-2 gap-2">
                      <input
                        value={editSaleForm.customer_name}
                        onChange={(e) => setEditSaleForm({ ...editSaleForm, customer_name: e.target.value })}
                        placeholder="Customer / Reason"
                        className="px-2 py-1 border rounded text-xs col-span-2"
                      />
                      <select
                        value={editSaleForm.channel}
                        onChange={(e) => setEditSaleForm({ ...editSaleForm, channel: e.target.value })}
                        className="px-2 py-1 border rounded text-xs"
                      >
                        <option value="Website">Website</option>
                        <option value="WhatsApp">WhatsApp</option>
                        <option value="In-Store">In-Store</option>
                      </select>
                      {!editSaleForm.isAdjustment && (
                        <input
                          type="number"
                          min={1}
                          value={editSaleForm.qty}
                          onChange={(e) => setEditSaleForm({ ...editSaleForm, qty: e.target.value })}
                          placeholder="Qty"
                          className="px-2 py-1 border rounded text-xs"
                        />
                      )}
                      <input
                        type="number"
                        value={editSaleForm.unit_price}
                        onChange={(e) => setEditSaleForm({ ...editSaleForm, unit_price: e.target.value })}
                        placeholder={editSaleForm.isAdjustment ? "Amount (₹)" : "Unit Price (₹)"}
                        className="px-2 py-1 border rounded text-xs"
                      />
                      <div className="flex gap-1.5 col-span-2">
                        <button type="button" onClick={() => saveEditSale(s.id)} className="px-3 py-1 bg-emerald-700 text-white rounded text-[11px] font-semibold">
                          Save Sale
                        </button>
                        <button type="button" onClick={() => { setEditingSaleId(null); setEditSaleForm(null); }} className="px-3 py-1 border rounded text-[11px]">
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white p-6 rounded-2xl space-y-3">
          <h2 className="font-serif text-lg font-semibold">Recent Purchases ({purchases.length})</h2>
          {purchases.length === 0 ? (
            <p className="text-xs text-charcoal/50">No supplier purchases recorded yet — purchases cost starts at ₹0.</p>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto text-xs">
              {purchases.slice(0, 25).map((pu) => (
                <div key={String(pu.id)} className="border-b pb-2 space-y-2">
                  <div className="flex justify-between items-center gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{pu.product_title}</div>
                      <div className="text-charcoal/60">
                        {pu.supplier_name}
                        {pu.qty > 0 ? ` • ${pu.size} × ${pu.qty} @ ${formatINR(pu.unit_cost)}` : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-bold">
                        {pu.total_cost >= 0 ? `−${formatINR(pu.total_cost)}` : `+${formatINR(Math.abs(pu.total_cost))}`}
                      </span>
                      <button
                        type="button"
                        onClick={() => (editingPurchaseId === pu.id ? setEditingPurchaseId(null) : startEditPurchase(pu))}
                        className="px-2 py-1 rounded border text-[11px] hover:bg-stone-50 inline-flex items-center gap-1"
                        title="Edit purchase entry"
                      >
                        <Pencil className="w-3 h-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deletePurchase(pu.id)}
                        className="px-2 py-1 rounded border border-red-200 text-[11px] text-red-700 hover:bg-red-50 inline-flex items-center gap-1"
                        title="Delete purchase and adjust stock"
                      >
                        <Trash2 className="w-3 h-3" /> Delete
                      </button>
                    </div>
                  </div>
                  {editingPurchaseId === pu.id && editPurchaseForm && (
                    <div className="p-2.5 rounded-xl bg-stone-50 border grid grid-cols-2 gap-2">
                      <input
                        value={editPurchaseForm.supplier_name}
                        onChange={(e) => setEditPurchaseForm({ ...editPurchaseForm, supplier_name: e.target.value })}
                        placeholder="Supplier / Reason"
                        className="px-2 py-1 border rounded text-xs col-span-2"
                      />
                      {!editPurchaseForm.isAdjustment && (
                        <input
                          type="number"
                          min={1}
                          value={editPurchaseForm.qty}
                          onChange={(e) => setEditPurchaseForm({ ...editPurchaseForm, qty: e.target.value })}
                          placeholder="Qty"
                          className="px-2 py-1 border rounded text-xs"
                        />
                      )}
                      <input
                        type="number"
                        value={editPurchaseForm.unit_cost}
                        onChange={(e) => setEditPurchaseForm({ ...editPurchaseForm, unit_cost: e.target.value })}
                        placeholder={editPurchaseForm.isAdjustment ? "Cost Amount (₹)" : "Unit Cost (₹)"}
                        className="px-2 py-1 border rounded text-xs"
                      />
                      <div className="flex gap-1.5 col-span-2">
                        <button type="button" onClick={() => saveEditPurchase(pu.id)} className="px-3 py-1 bg-charcoal text-white rounded text-[11px] font-semibold">
                          Save Purchase
                        </button>
                        <button type="button" onClick={() => { setEditingPurchaseId(null); setEditPurchaseForm(null); }} className="px-3 py-1 border rounded text-[11px]">
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Full Edit Product Modal */}
      {editingProduct && editProdForm && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={saveProductEdit} className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-2xl my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="font-serif text-lg font-semibold">Edit Product &amp; Size Stock</h3>
                <p className="text-xs text-charcoal/60">ID: {editingProduct.id}</p>
              </div>
              <button
                type="button"
                onClick={() => { setEditingProduct(null); setEditProdForm(null); }}
                className="p-1.5 rounded-lg hover:bg-stone-100"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-charcoal/70 mb-1">Product Title</label>
                <input
                  value={editProdForm.title}
                  onChange={(e) => setEditProdForm({ ...editProdForm, title: e.target.value })}
                  required
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-charcoal/70 mb-1">Department</label>
                <select
                  value={editProdForm.department}
                  onChange={(e) => setEditProdForm({ ...editProdForm, department: e.target.value })}
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                >
                  <option>Girls Wear</option>
                  <option>Girls Kids Wear</option>
                  <option>Men's Wear</option>
                  <option>Kids Boys Wear</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-charcoal/70 mb-1">Subcategory</label>
                <select
                  value={editProdForm.subcategory}
                  onChange={(e) => setEditProdForm({ ...editProdForm, subcategory: e.target.value })}
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                >
                  <option>Sarees</option>
                  <option>Fancy Dresses</option>
                  <option>Fancy Tops</option>
                  <option>Jeans</option>
                  <option>Shirts</option>
                  <option>T-Shirts</option>
                  <option>Lowers</option>
                  <option>Undergarments</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-charcoal/70 mb-1">Selling Price (₹)</label>
                <input
                  type="number"
                  min={1}
                  value={editProdForm.price}
                  onChange={(e) => setEditProdForm({ ...editProdForm, price: e.target.value })}
                  required
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                />
              </div>
              <div>
                <label className="block font-semibold text-charcoal/70 mb-1">MRP (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={editProdForm.mrp}
                  onChange={(e) => setEditProdForm({ ...editProdForm, mrp: e.target.value })}
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-charcoal/70 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editProdForm.description}
                  onChange={(e) => setEditProdForm({ ...editProdForm, description: e.target.value })}
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-charcoal/70 mb-1">Colors (comma-separated)</label>
                <input
                  value={editProdForm.colors}
                  onChange={(e) => setEditProdForm({ ...editProdForm, colors: e.target.value })}
                  className="w-full px-3 py-2 border rounded-xl text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
                <label className="px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer hover:bg-blushSoft/40">
                  {uploadingModalImg ? "Uploading..." : "Upload New Photo"}
                  <input type="file" accept="image/*" onChange={handleModalImageUpload} className="hidden" />
                </label>
                <input
                  value={editProdForm.imageUrl}
                  onChange={(e) => setEditProdForm({ ...editProdForm, imageUrl: e.target.value })}
                  placeholder="Primary Image URL"
                  className="flex-1 min-w-[200px] px-3 py-2 border rounded-xl text-sm"
                />
                {editProdForm.imageUrl && (
                  <img src={editProdForm.imageUrl} alt="Product preview" className="w-10 h-12 rounded object-cover border" />
                )}
              </div>
              <div className="sm:col-span-2 flex flex-wrap gap-5 pt-1">
                <label className="inline-flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={editProdForm.is_new}
                    onChange={(e) => setEditProdForm({ ...editProdForm, is_new: e.target.checked })}
                  />
                  Mark as New Arrival
                </label>
                <label className="inline-flex items-center gap-2 font-semibold">
                  <input
                    type="checkbox"
                    checked={editProdForm.is_featured}
                    onChange={(e) => setEditProdForm({ ...editProdForm, is_featured: e.target.checked })}
                  />
                  Mark as Featured
                </label>
              </div>
            </div>

            <div className="border-t pt-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Size-Wise Inventory Counts</span>
                <span className="text-[11px] text-charcoal/60">
                  Total: {Object.values(editProdForm.size_stock).reduce((a, b) => a + Number(b || 0), 0)} pcs
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {Object.entries(editProdForm.size_stock).map(([sz, qty]) => (
                  <div key={sz} className="flex items-center gap-1.5 p-2 rounded-xl bg-stone-50 border text-xs">
                    <span className="font-semibold flex-1 truncate">{sz}</span>
                    <input
                      type="number"
                      min={0}
                      value={qty}
                      onChange={(e) =>
                        setEditProdForm({
                          ...editProdForm,
                          size_stock: {
                            ...editProdForm.size_stock,
                            [sz]: Math.max(0, Math.round(Number(e.target.value) || 0)),
                          },
                        })
                      }
                      className="w-16 px-2 py-1 border rounded bg-white text-xs text-center"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const copy = { ...editProdForm.size_stock };
                        delete copy[sz];
                        setEditProdForm({ ...editProdForm, size_stock: copy });
                      }}
                      className="text-red-600 hover:bg-red-50 px-1.5 py-0.5 rounded font-bold"
                      title="Remove size"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 items-center pt-1">
                <input
                  value={newSizeKey}
                  onChange={(e) => setNewSizeKey(e.target.value)}
                  placeholder="Add size (e.g. XL or 3-4 Yrs)"
                  className="flex-1 min-w-[140px] px-3 py-1.5 border rounded-xl text-xs"
                />
                <input
                  type="number"
                  min={0}
                  value={newSizeQty}
                  onChange={(e) => setNewSizeQty(e.target.value)}
                  placeholder="Qty"
                  className="w-20 px-2.5 py-1.5 border rounded-xl text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    const key = newSizeKey.trim();
                    if (!key) return;
                    setEditProdForm({
                      ...editProdForm,
                      size_stock: {
                        ...editProdForm.size_stock,
                        [key]: Math.max(0, Math.round(Number(newSizeQty) || 0)),
                      },
                    });
                    setNewSizeKey("");
                    setNewSizeQty("5");
                  }}
                  className="px-3 py-1.5 rounded-xl border font-semibold text-xs hover:bg-blushSoft/40"
                >
                  + Add Size
                </button>
              </div>
            </div>

            {editProdErr && <p className="text-xs font-semibold text-red-600">{editProdErr}</p>}

            <div className="flex justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => { setEditingProduct(null); setEditProdForm(null); }}
                className="px-4 py-2 rounded-xl border text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProduct || uploadingModalImg}
                className="px-5 py-2 rounded-xl bg-charcoal text-white text-xs font-semibold uppercase inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" /> {savingProduct ? "Saving..." : "Save Product Changes"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
