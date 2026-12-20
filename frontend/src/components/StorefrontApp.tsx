"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import Link from "next/link";
import { Show, SignInButton, SignUpButton, UserButton, useAuth, useUser } from "@clerk/nextjs";
import {
  Heart,
  ShoppingCart,
  ShoppingBag,
  Phone,
  MessageCircle,
  Sparkles,
  Send,
  X,
  Home,
  LayoutGrid,
  Trash2,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  MapPin,
  Clock,
  PackageCheck,
} from "lucide-react";
import { API_BASE, Product, formatINR, buildWhatsAppOrderUrl } from "@/lib/api";
import AppleSignInButton from "./AppleSignInButton";

interface BagItem {
  key: string;
  id: string;
  title: string;
  size: string;
  color: string;
  qty: number;
  price: number;
  image?: string;
}

interface OrderRecord {
  id: string;
  date: string;
  total: number;
  items: Array<{ title: string; size: string; color: string; qty: number; price: number }>;
}

export default function StorefrontApp({
  initialProducts,
  initialSettings,
}: {
  initialProducts: Product[];
  initialSettings: Record<string, any> | null;
}) {
  const { isSignedIn, getToken } = useAuth();
  const { user } = useUser();

  const [products] = useState<Product[]>(initialProducts);
  const [department, setDepartment] = useState("All");
  const [subcategory, setSubcategory] = useState("All");
  const [sizeFilter, setSizeFilter] = useState("All");
  const [priceFilter, setPriceFilter] = useState("All");
  const [newOnly, setNewOnly] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [heroIdx, setHeroIdx] = useState(0);
  const [touchStartX, setTouchStartX] = useState(0);
  const heroSlides = [
    {
      img: "/images/hero-1.jpg",
      title: initialSettings?.hero_title || "Where Elegance Meets Everyday",
      script: initialSettings?.hero_script || "Fashion",
      sub: initialSettings?.hero_subtitle || "Shop freely as a guest or sign in via Clerk to save your picks.",
    },
    {
      img: "/images/girls-kids.jpg",
      title: "Adorable Kids Wear Starting",
      script: "From 0 Size",
      sub: "Girls Kids Fancy Dresses & Kids Boys festive sets from newborn 0 Size to 8+ Yrs.",
    },
    {
      img: "/images/mens-shirt-jeans.jpg",
      title: "Refined Everyday",
      script: "Menswear",
      sub: "Linen-cotton shirts, stretch denim jeans, joggers & combed cotton essentials.",
    },
  ];
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [modalMode, setModalMode] = useState<"detail" | "cart" | "buy">("detail");
  const [selSize, setSelSize] = useState("");
  const [selColor, setSelColor] = useState("");
  const [qty, setQty] = useState(1);

  const [wishlist, setWishlist] = useState<string[]>([]);
  const [bag, setBag] = useState<BagItem[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [savedTab, setSavedTab] = useState<"wishlist" | "orders">("wishlist");
  const [custName, setCustName] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState([
    { role: "assistant", content: "Namaste! Ask me about Sarees, Fancy Dresses, Men's Wear, or live 0 Size kids stock!" },
  ]);

  const rawPhone = initialSettings?.whatsapp_number || process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "919179369329";
  const phone = String(rawPhone).replace(/[^\d]/g, "") || "919179369329";

  // Load saved localStorage on mount (persists across browser restarts & multi-day visits)
  useEffect(() => {
    try {
      const savedWish = localStorage.getItem("prakash_wishlist");
      const savedBag = localStorage.getItem("prakash_bag");
      const savedOrders = localStorage.getItem("prakash_orders");
      const savedName = localStorage.getItem("prakash_cust_name");
      if (savedWish) setWishlist(JSON.parse(savedWish));
      if (savedBag) setBag(JSON.parse(savedBag));
      if (savedOrders) setOrders(JSON.parse(savedOrders));
      if (savedName) setCustName(savedName);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (isSignedIn && user && !custName) {
      const full = user.fullName || user.firstName || "";
      if (full) setCustName(full);
    }
  }, [isSignedIn, user, custName]);

  useEffect(() => {
    try {
      if (custName.trim()) localStorage.setItem("prakash_cust_name", custName);
    } catch {
      // ignore
    }
  }, [custName]);

  // Sync saved Wishlist, Bag & Orders with Supabase when customer signs in via Clerk
  useEffect(() => {
    if (!isSignedIn) return;
    (async () => {
      try {
        const token = await getToken();
        const res = await fetch(`${API_BASE}/api/users/me/saved`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.wishlist) && data.wishlist.length > 0) setWishlist(data.wishlist);
          if (Array.isArray(data.bag) && data.bag.length > 0) setBag(data.bag);
          if (Array.isArray(data.orders) && data.orders.length > 0) setOrders(data.orders);
        }
      } catch {
        // graceful offline fallback
      }
    })();
  }, [isSignedIn, getToken]);

  async function persistSavedState(nextWish: string[], nextBag: BagItem[], nextOrders: OrderRecord[]) {
    try {
      localStorage.setItem("prakash_wishlist", JSON.stringify(nextWish));
      localStorage.setItem("prakash_bag", JSON.stringify(nextBag));
      localStorage.setItem("prakash_orders", JSON.stringify(nextOrders));
    } catch {
      // ignore storage quota errors
    }
    if (!isSignedIn) return;
    try {
      const token = await getToken();
      await fetch(`${API_BASE}/api/users/me/saved`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          email: user?.primaryEmailAddress?.emailAddress,
          wishlist: nextWish,
          bag: nextBag,
          orders: nextOrders,
        }),
      });
    } catch {
      // ignore network failure
    }
  }

  function toggleWish(id: string) {
    const next = wishlist.includes(id) ? wishlist.filter((x) => x !== id) : [...wishlist, id];
    setWishlist(next);
    persistSavedState(next, bag, orders);
  }

  const getEffectivePrice = useCallback(
    (p: Product) => {
      const discOn =
        Boolean(initialSettings?.store_discount_active) &&
        Number(initialSettings?.store_discount_percent || 0) > 0 &&
        (initialSettings?.store_discount_dept === "All" || initialSettings?.store_discount_dept === p.department);
      return discOn ? Math.round(p.price * (1 - Number(initialSettings?.store_discount_percent) / 100)) : p.price;
    },
    [initialSettings]
  );

  function addToCart(p: Product, sz?: string, col?: string, count = 1) {
    const sizes = Object.keys(p.size_stock || {});
    const chosenSize = sz || sizes.find((s) => (p.size_stock[s] || 0) > 0) || sizes[0] || "Free Size";
    const chosenColor = col || p.colors[0] || "Standard";
    const unitPrice = getEffectivePrice(p);
    const key = `${p.id}|${chosenSize}|${chosenColor}`;
    const existing = bag.find((i) => i.key === key);
    const nextBag = existing
      ? bag.map((i) => (i.key === key ? { ...i, qty: i.qty + count } : i))
      : [...bag, { key, id: p.id, title: p.title, size: chosenSize, color: chosenColor, qty: count, price: unitPrice, image: p.images[0] }];
    setBag(nextBag);
    persistSavedState(wishlist, nextBag, orders);
  }

  function updateCartQty(key: string, delta: number) {
    const nextBag = bag
      .map((i) => (i.key === key ? { ...i, qty: i.qty + delta } : i))
      .filter((i) => i.qty > 0);
    setBag(nextBag);
    persistSavedState(wishlist, nextBag, orders);
  }

  function logWhatsAppOrder(
    items: Array<{ id: string; title: string; size: string; color: string; qty: number; price: number }>
  ) {
    if (items.length === 0) return;
    const total = items.reduce((s, i) => s + i.price * i.qty, 0);
    const rec: OrderRecord = {
      id: `ORD-${Date.now().toString().slice(-6)}`,
      date: new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
      total,
      items,
    };
    const nextOrders = [rec, ...orders].slice(0, 20);
    setOrders(nextOrders);
    persistSavedState(wishlist, bag, nextOrders);

    try {
      fetch(`${API_BASE}/api/website-orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: JSON.stringify({
          customer_name: custName.trim() || user?.fullName || user?.firstName || "Website Customer",
          clerk_user_id: user?.id || null,
          items: items.map((it) => ({
            product_id: it.id,
            title: it.title,
            size: it.size,
            color: it.color,
            qty: it.qty,
            unit_price: it.price,
          })),
        }),
      }).catch(() => {});
    } catch {
      // non-blocking
    }
  }

  function buildCartWhatsAppUrl() {
    const total = bag.reduce((s, i) => s + i.price * i.qty, 0);
    const lines = bag.map(
      (item, idx) => `${idx + 1}. ${item.title} | Size: ${item.size} | Color: ${item.color} | Qty: ${item.qty} | ${formatINR(item.price * item.qty)}`
    );
    const msg = [
      "Hello Prakash Cloth Store! I would like to buy these items from my Cart:",
      ...(custName.trim() ? [`Customer: ${custName.trim()}`] : []),
      "",
      ...lines,
      "",
      `Estimated Total: ${formatINR(total)}`,
      "Please confirm availability and next steps.",
    ].join("\n");
    return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  }

  function openProduct(p: Product, mode: "detail" | "cart" | "buy" = "detail") {
    const sizes = Object.keys(p.size_stock || {});
    setActiveProduct(p);
    setModalMode(mode);
    setSelSize(sizes.find((s) => (p.size_stock[s] || 0) > 0) || sizes[0] || "Free Size");
    setSelColor(p.colors[0] || "Standard");
    setQty(1);
  }

  async function sendChat(text: string) {
    if (!text.trim() || chatLoading) return;
    const next = [...chatMessages, { role: "user", content: text.trim() }];
    setChatMessages(next);
    setChatInput("");
    setChatLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next }),
      });
      const data = await res.json();
      setChatMessages([...next, { role: "assistant", content: data.reply || "Contact us on WhatsApp!" }]);
    } catch {
      setChatMessages([...next, { role: "assistant", content: "Could not reach assistant. Please message us on WhatsApp!" }]);
    } finally {
      setChatLoading(false);
    }
  }

  const filtered = useMemo(() => {
    return products.filter((p) => {
      if (department !== "All" && p.department !== department) return false;
      if (subcategory !== "All" && p.subcategory !== subcategory) return false;
      if (sizeFilter !== "All") {
        const qtyForSize = Number((p.size_stock || {})[sizeFilter] || 0);
        if (qtyForSize <= 0) return false;
      }
      if (priceFilter !== "All") {
        const fp = getEffectivePrice(p);
        if (priceFilter === "under799" && fp >= 800) return false;
        if (priceFilter === "800-1499" && (fp < 800 || fp > 1499)) return false;
        if (priceFilter === "1500-2499" && (fp < 1500 || fp > 2499)) return false;
        if (priceFilter === "2500plus" && fp < 2500) return false;
      }
      if (newOnly && !p.is_new) return false;
      if (search.trim() && !`${p.title} ${p.department} ${p.subcategory} ${p.description}`.toLowerCase().includes(search.toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [products, department, subcategory, sizeFilter, priceFilter, newOnly, search, getEffectivePrice]);

  const wishlistedProducts = useMemo(() => products.filter((p) => wishlist.includes(p.id)), [products, wishlist]);

  const activeFilterCount =
    (department !== "All" ? 1 : 0) +
    (subcategory !== "All" ? 1 : 0) +
    (sizeFilter !== "All" ? 1 : 0) +
    (priceFilter !== "All" ? 1 : 0) +
    (newOnly ? 1 : 0);

  const departments = ["All", "Girls Wear", "Girls Kids Wear", "Men's Wear", "Kids Boys Wear"];

  const clothingStripItems = [
    { id: "All", label: "For You", mode: "sub", icon: "M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z M3 6h18 M16 10a4 4 0 01-8 0" },
    { id: "Sarees", label: "Sarees", mode: "sub", icon: "M7 3h10l2 18H5L7 3z M7 8l10 3 M6 14l11 3" },
    { id: "Fancy Dresses", label: "Dresses", mode: "sub", icon: "M9 3h6l1 4 3 14H5L8 7l1-4z M8 10h8" },
    { id: "Fancy Tops", label: "Tops", mode: "sub", icon: "M8 4l-4 3 2 3 2-1v11h8V9l2 1 2-3-4-3a3 3 0 01-8 0z" },
    { id: "Jeans", label: "Jeans", mode: "sub", icon: "M7 3h10l1 18h-4.5L12 11l-1.5 10H6L7 3z M7 7h10" },
    { id: "Shirts", label: "Shirts", mode: "sub", icon: "M9 3l3 3 3-3 5 4-2 3-2-1v12H8V9l-2 1-2-3 5-4z M12 6v15" },
    { id: "T-Shirts", label: "T-Shirts", mode: "sub", icon: "M8 4l-5 4 2.5 3 2.5-1.5V20h8V9.5L18.5 11 21 8l-5-4a4 4 0 01-8 0z" },
    { id: "Lowers", label: "Lowers", mode: "sub", icon: "M7 3h10l1.5 18H14l-2-10-2 10H5.5L7 3z M7 6h10" },
    { id: "Undergarments", label: "Innerwear", mode: "sub", icon: "M6 5h12v5a6 6 0 01-6 6 6 6 0 01-6-6V5z M6 9h12" },
    { id: "0 Size", label: "0 Size", mode: "size", icon: "M12 3a3 3 0 100 6 3 3 0 000-6z M7 10h10l2 9H5l2-9z" },
  ];

  const allSizesList = ["All", "0 Size", "6-12M", "1-2 Yrs", "3-4 Yrs", "5-6 Yrs", "7-8 Yrs", "S", "M", "L", "XL", "XXL", "Free Size"];
  const priceRangesList = [
    { id: "All", label: "Any Price" },
    { id: "under799", label: "Under ₹799" },
    { id: "800-1499", label: "₹800 – ₹1,499" },
    { id: "1500-2499", label: "₹1,500 – ₹2,499" },
    { id: "2500plus", label: "₹2,500+" },
  ];

  return (
    <div className="min-h-screen bg-white text-charcoal pb-20 md:pb-0">
      {/* Announcement Bar */}
      <div className="bg-blush text-charcoal text-xs py-2 px-4 text-center sm:flex sm:justify-between">
        <span>{initialSettings?.announcement_left || "All Sizes Available — From 0 Size Kids to Adult Wear"}</span>
        <span className="hidden sm:inline">{initialSettings?.announcement_right || "Direct WhatsApp Ordering • Call: 9179369329"}</span>
      </div>

      {/* Active Storewide Sale Strip */}
      {Boolean(initialSettings?.store_discount_active) && Number(initialSettings?.store_discount_percent || 0) > 0 && (
        <div className="bg-charcoal text-blush text-[11px] font-semibold tracking-wider uppercase py-1.5 px-4 text-center border-b border-white/10">
          {initialSettings?.store_discount_label || "Store Sale"}: {initialSettings?.store_discount_percent}% OFF on{" "}
          {initialSettings?.store_discount_dept || "All"} — Applied Automatically!
        </div>
      )}

      {/* Header with Transparent H&P Logo & Optional Clerk Login */}
      <header className="sticky top-0 z-40 bg-charcoal text-white shadow">
        <div className="max-w-7xl mx-auto px-4 h-[70px] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img src="/images/logo-hp-dark.png" alt="H&P Logo" className="h-12 sm:h-14 w-auto object-contain" />
            <div>
              <div className="font-serif text-base sm:text-lg tracking-wider">PRAKASH</div>
              <div className="text-[9px] tracking-[0.24em] uppercase text-champagne">Cloth Store</div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSavedTab("wishlist");
                setSavedOpen(true);
              }}
              className="relative p-2 rounded-full hover:bg-white/10"
              aria-label="Wishlist and Orders"
            >
              <Heart className="w-4 h-4" />
              {wishlist.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-roseMuted text-white text-[10px] font-bold flex items-center justify-center">
                  {wishlist.length}
                </span>
              )}
            </button>
            <button type="button" onClick={() => setCartOpen(true)} className="relative p-2 rounded-full hover:bg-white/10" aria-label="Shopping Cart">
              <ShoppingCart className="w-4 h-4" />
              {bag.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-blush text-charcoal text-[10px] font-bold flex items-center justify-center">
                  {bag.reduce((s, i) => s + i.qty, 0)}
                </span>
              )}
            </button>
            <a href={`tel:+${phone}`} className="p-2 rounded-full hover:bg-white/10" aria-label="Call">
              <Phone className="w-4 h-4" />
            </a>
            <Show when="signed-out">
              <SignInButton mode="modal">
                <button type="button" className="px-2.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium">
                  Sign In
                </button>
              </SignInButton>
              <SignUpButton mode="modal">
                <button type="button" className="hidden sm:inline-flex px-2.5 py-1.5 rounded-full bg-blush text-charcoal hover:bg-white text-xs font-semibold">
                  Sign Up
                </button>
              </SignUpButton>
            </Show>
            <Show when="signed-in">
              <UserButton />
            </Show>
            <Link href="/admin" className="px-2.5 py-1.5 rounded border border-white/25 text-xs uppercase tracking-wider hover:bg-white/10">
              Admin
            </Link>
          </div>
        </div>
      </header>

      {/* Garment-Only Hero Slider */}
      <section
        onTouchStart={(e) => setTouchStartX(e.touches[0]?.clientX || 0)}
        onTouchEnd={(e) => {
          const dx = (e.changedTouches[0]?.clientX || 0) - touchStartX;
          if (Math.abs(dx) > 40) {
            setHeroIdx((i) => (dx < 0 ? (i + 1) % heroSlides.length : (i - 1 + heroSlides.length) % heroSlides.length));
          }
        }}
        className="relative min-h-[420px] sm:min-h-[520px] flex items-center bg-[#EFE7E1] overflow-hidden touch-pan-y select-none"
      >
        <img src={heroSlides[heroIdx].img} alt="Prakash Cloth Store Garments" className="absolute inset-0 w-full h-full object-cover transition-all duration-500" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#F6EFE9]/95 via-[#F6EFE9]/80 to-transparent" />
        <div className="relative z-10 max-w-7xl mx-auto px-12 sm:px-16 py-14 w-full">
          <div className="max-w-xl">
            <h1 className="font-serif text-3xl sm:text-5xl font-semibold">{heroSlides[heroIdx].title}</h1>
            <div className="font-script text-5xl sm:text-6xl text-[#C6868B] -mt-1 mb-4">{heroSlides[heroIdx].script}</div>
            <p className="text-xs sm:text-sm text-charcoal/80 mb-6">{heroSlides[heroIdx].sub}</p>
            <div className="flex flex-wrap gap-3">
              <a href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer" className="px-6 py-3.5 bg-charcoal text-white text-xs font-semibold uppercase tracking-widest inline-flex items-center gap-2 rounded-lg">
                <MessageCircle className="w-4 h-4 text-waGreen" /> Chat on WhatsApp
              </a>
              <a href="#catalog" className="px-5 py-3.5 bg-white/90 text-charcoal border border-charcoal/20 text-xs font-semibold uppercase tracking-widest inline-flex items-center rounded-lg hover:bg-white">
                Explore Catalog
              </a>
            </div>
          </div>
        </div>
        <button type="button" aria-label="Previous slide" onClick={() => setHeroIdx((i) => (i - 1 + heroSlides.length) % heroSlides.length)} className="flex absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/90 text-charcoal shadow-md items-center justify-center">
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button type="button" aria-label="Next slide" onClick={() => setHeroIdx((i) => (i + 1) % heroSlides.length)} className="flex absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/90 text-charcoal shadow-md items-center justify-center">
          <ChevronRight className="w-5 h-5" />
        </button>
      </section>

      {/* Horizontal Clothing Category Icon Strip */}
      <section aria-label="Clothing categories" className="bg-charcoal text-white border-b border-white/10">
        <div className="max-w-7xl mx-auto px-3 sm:px-6">
          <div className="flex items-stretch gap-1 sm:gap-3 overflow-x-auto no-scrollbar py-2.5">
            {clothingStripItems.map((item) => {
              const isActive =
                item.mode === "size"
                  ? sizeFilter === "0 Size"
                  : item.id === "All"
                  ? subcategory === "All" && sizeFilter === "All"
                  : subcategory === item.id;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    if (item.mode === "size") {
                      setSizeFilter("0 Size");
                      setSubcategory("All");
                    } else {
                      setSubcategory(item.id);
                      if (item.id === "All") setSizeFilter("All");
                    }
                    document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
                  }}
                  className={`relative flex flex-col items-center justify-center min-w-[68px] sm:min-w-[82px] px-2 pt-1.5 pb-2.5 rounded-xl transition shrink-0 ${
                    isActive ? "bg-white/15 text-blush" : "text-white/80 hover:text-white hover:bg-white/5"
                  }`}
                >
                  <svg className="w-6 h-6 mb-1" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                    <path d={item.icon} />
                  </svg>
                  <span className="text-[11px] font-medium whitespace-nowrap">{item.label}</span>
                  {isActive && <span className="absolute bottom-0 left-3 right-3 h-[3px] rounded-full bg-blush" />}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Catalog */}
      <section id="catalog" className="max-w-7xl mx-auto px-4 py-8">
        {/* Department Pills */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-3 mb-3">
          {departments.map((dept) => (
            <button
              key={dept}
              type="button"
              onClick={() => setDepartment(dept)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
                department === dept
                  ? "bg-charcoal text-white border-charcoal"
                  : "bg-white text-charcoal border-blush hover:bg-blushSoft"
              }`}
            >
              {dept === "All" ? "All Departments" : dept}
            </button>
          ))}
        </div>

        {/* Search + Filter Button + Quick Chips */}
        <div className="mb-6 space-y-2.5">
          <div className="flex items-center gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search sarees, jeans, tops, 0 size..."
              className="flex-1 min-w-0 px-4 py-2.5 text-sm border border-blush rounded-xl bg-white focus:outline-none focus:border-charcoal"
            />
            <button
              type="button"
              onClick={() => setFilterOpen(true)}
              className="px-4 py-2.5 rounded-xl bg-charcoal text-white text-xs font-semibold uppercase tracking-wider inline-flex items-center gap-2 shrink-0 hover:opacity-90"
            >
              <SlidersHorizontal className="w-4 h-4 text-blush" />
              <span>Filter</span>
              {activeFilterCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-blush text-charcoal text-[10px] font-bold">{activeFilterCount}</span>
              )}
            </button>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 text-xs">
            <button
              type="button"
              onClick={() => setFilterOpen(true)}
              className={`px-3 py-1.5 rounded-full border whitespace-nowrap ${sizeFilter !== "All" ? "bg-charcoal text-white border-charcoal" : "bg-blushSoft/70 border-blush text-charcoal"}`}
            >
              Size: {sizeFilter}
            </button>
            <button
              type="button"
              onClick={() => setFilterOpen(true)}
              className={`px-3 py-1.5 rounded-full border whitespace-nowrap ${priceFilter !== "All" ? "bg-charcoal text-white border-charcoal" : "bg-blushSoft/70 border-blush text-charcoal"}`}
            >
              Price: {priceRangesList.find((r) => r.id === priceFilter)?.label || "Any"}
            </button>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setDepartment("All");
                  setSubcategory("All");
                  setSizeFilter("All");
                  setPriceFilter("All");
                  setNewOnly(false);
                  setSearch("");
                }}
                className="px-3 py-1.5 rounded-full border border-charcoal/20 text-charcoal/70 hover:text-charcoal whitespace-nowrap"
              >
                Reset
              </button>
            )}
            <span className="ml-auto text-[11px] text-charcoal/60 whitespace-nowrap">
              Showing {filtered.length} of {products.length} styles
            </span>
          </div>
        </div>

        {/* Filter Drawer */}
        {filterOpen && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="flex items-center justify-between px-5 py-4 border-b border-blush/50 bg-blushSoft/40">
                <div>
                  <h3 className="font-serif text-lg font-semibold text-charcoal">Filter by Size, Price & Category</h3>
                  <p className="text-[11px] text-charcoal/60">{filtered.length} styles match your selection</p>
                </div>
                <button type="button" onClick={() => setFilterOpen(false)} className="w-8 h-8 rounded-full bg-white flex items-center justify-center border border-blush">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 overflow-y-auto space-y-5">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-charcoal/70 mb-2">Size-by-Size (0 Size to XXL)</div>
                  <div className="flex flex-wrap gap-2">
                    {allSizesList.map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setSizeFilter(sz)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${sizeFilter === sz ? "bg-charcoal text-white border-charcoal" : "bg-white border-blush text-charcoal"}`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-charcoal/70 mb-2">Price Range (₹)</div>
                  <div className="flex flex-wrap gap-2">
                    {priceRangesList.map((pr) => (
                      <button
                        key={pr.id}
                        type="button"
                        onClick={() => setPriceFilter(pr.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${priceFilter === pr.id ? "bg-charcoal text-white border-charcoal" : "bg-white border-blush text-charcoal"}`}
                      >
                        {pr.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-charcoal/70 mb-1.5">Department</label>
                    <select value={department} onChange={(e) => setDepartment(e.target.value)} className="w-full px-3 py-2.5 text-sm border border-blush rounded-xl bg-white">
                      <option value="All">All Departments</option>
                      <option>Girls Wear</option>
                      <option>Girls Kids Wear</option>
                      <option>Men's Wear</option>
                      <option>Kids Boys Wear</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-charcoal/70 mb-1.5">Category</label>
                    <select value={subcategory} onChange={(e) => setSubcategory(e.target.value)} className="w-full px-3 py-2.5 text-sm border border-blush rounded-xl bg-white">
                      <option value="All">All Categories</option>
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
                </div>
                <label className="flex items-center gap-2.5 text-sm text-charcoal cursor-pointer">
                  <input type="checkbox" checked={newOnly} onChange={(e) => setNewOnly(e.target.checked)} className="w-4 h-4 accent-charcoal" />
                  <span>Show New Arrivals Only</span>
                </label>
              </div>
              <div className="px-5 py-3.5 border-t border-blush/50 bg-blushSoft/30 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setDepartment("All");
                    setSubcategory("All");
                    setSizeFilter("All");
                    setPriceFilter("All");
                    setNewOnly(false);
                  }}
                  className="px-4 py-2.5 rounded-xl border border-charcoal/20 text-xs font-semibold uppercase tracking-wider text-charcoal"
                >
                  Clear All
                </button>
                <button
                  type="button"
                  onClick={() => setFilterOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-charcoal text-white text-xs font-semibold uppercase tracking-wider"
                >
                  Show {filtered.length} Styles
                </button>
              </div>
            </div>
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="py-16 text-center bg-blushSoft/40 rounded-2xl border border-blush/60 space-y-3">
            <p className="font-serif text-lg text-charcoal">No matching styles found for your current filters.</p>
            <button
              type="button"
              onClick={() => {
                setDepartment("All");
                setSubcategory("All");
                setSizeFilter("All");
                setPriceFilter("All");
                setNewOnly(false);
                setSearch("");
              }}
              className="px-5 py-2.5 bg-charcoal text-white text-xs font-semibold uppercase tracking-wider rounded-xl"
            >
              Show All Products
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {filtered.map((p) => {
              const finalP = getEffectivePrice(p);
              const refMrp = Math.max(p.mrp || 0, p.price);
              const pct = refMrp > finalP ? Math.round(((refMrp - finalP) / refMrp) * 100) : 0;
              return (
                <article key={p.id} className="flex flex-col">
                  <div className="relative aspect-[3/4] rounded-xl overflow-hidden bg-blushSoft mb-2">
                    <img src={p.images[0] || "/images/girls-dress.jpg"} alt={p.title} onClick={() => openProduct(p)} className="w-full h-full object-cover cursor-pointer hover:scale-[1.02] transition-transform duration-300" />
                    {p.is_new && (
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-charcoal text-white text-[9px] font-bold uppercase tracking-wider">
                        New
                      </span>
                    )}
                    <span className={`absolute bottom-2 left-2 px-2 py-0.5 rounded bg-white/90 text-[10px] font-semibold ${p.total_stock > 0 ? "text-emerald-800" : "text-red-700"}`}>
                      {p.total_stock > 0 ? `${p.total_stock} pcs left` : "Out of stock"}
                    </span>
                    <button type="button" onClick={() => toggleWish(p.id)} className="absolute top-2 right-2 w-8 h-8 rounded-full bg-white/90 flex items-center justify-center shadow-sm" aria-label="Toggle Wishlist">
                      <Heart className={`w-4 h-4 ${wishlist.includes(p.id) ? "fill-roseMuted text-roseMuted" : "text-charcoal/70"}`} />
                    </button>
                  </div>
                  <div className="text-[10px] uppercase font-semibold text-champagneDark">
                    {p.department} • {p.subcategory}
                  </div>
                  <h3 onClick={() => openProduct(p)} className="text-sm font-medium truncate cursor-pointer hover:underline">
                    {p.title}
                  </h3>
                  <div className="flex items-baseline flex-wrap gap-1.5 mt-0.5">
                    <span className="text-sm font-bold">{formatINR(finalP)}</span>
                    {refMrp > finalP && <span className="text-[11px] text-charcoal/45 line-through">{formatINR(refMrp)}</span>}
                    {pct > 0 && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blush text-charcoal">{pct}% OFF</span>}
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => openProduct(p, "cart")}
                      className="py-2 px-2 rounded-lg bg-blushSoft hover:bg-blush text-charcoal text-[10px] font-semibold uppercase tracking-wider flex items-center justify-center gap-1"
                    >
                      <ShoppingCart className="w-3.5 h-3.5 shrink-0" /> <span className="sm:hidden">Cart</span><span className="hidden sm:inline">Add to Cart</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openProduct(p, "buy")}
                      className="py-2 px-2 rounded-lg bg-charcoal hover:bg-waDark text-white text-[10px] font-bold uppercase tracking-wider flex items-center justify-center gap-1"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-waGreen shrink-0" /> <span className="sm:hidden">Buy</span><span className="hidden sm:inline">Buy Now</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Festive Family Promo Banner */}
      <section className="max-w-7xl mx-auto px-4 py-6">
        <div className="relative rounded-2xl overflow-hidden bg-charcoal text-white min-h-[240px] flex items-center">
          <img src="/images/promo-banner.jpg" alt="Festive Family Edit" className="absolute inset-0 w-full h-full object-cover opacity-45" />
          <div className="relative z-10 p-6 sm:p-10 max-w-2xl space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-blush">
              {initialSettings?.promo_eyebrow || "LIMITED TIME FAMILY OFFER"}
            </div>
            <h2 className="font-serif text-2xl sm:text-4xl font-semibold">
              {initialSettings?.promo_headline || "FESTIVE FAMILY EDIT"}
            </h2>
            <p className="text-xs sm:text-sm text-white/85">
              {initialSettings?.promo_subtext || "Special bundle pricing on Sarees, Kids Party Dresses & Men's Festive Wear. Visit Subhash Market, BHEL Bhopal."}
            </p>
            <div className="pt-1 flex flex-wrap gap-3">
              <a
                href={`https://wa.me/${phone}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-2.5 bg-blush text-charcoal text-xs font-bold uppercase tracking-wider rounded-lg inline-flex items-center gap-2"
              >
                <MessageCircle className="w-4 h-4" /> Inquire on WhatsApp
              </a>
              <button
                type="button"
                onClick={() => {
                  setSizeFilter("0 Size");
                  setSubcategory("All");
                  document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth" });
                }}
                className="px-5 py-2.5 bg-white/15 hover:bg-white/25 text-white text-xs font-semibold uppercase tracking-wider rounded-lg"
              >
                Shop 0 Size Kids
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Store Location, Timings & Guest/Clerk Footer */}
      <footer className="bg-charcoal text-white mt-8 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 py-10 grid grid-cols-1 md:grid-cols-3 gap-8 text-xs">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <img src="/images/logo-hp-dark.png" alt="H&P Logo" className="h-11 w-auto object-contain" />
              <div>
                <div className="font-serif text-base tracking-wider">PRAKASH CLOTH STORE</div>
                <div className="text-[10px] tracking-[0.2em] uppercase text-champagne">Family Fashion Boutique</div>
              </div>
            </div>
            <p className="text-white/70 leading-relaxed">
              Curated family fashion from newborn 0 Size kids wear to adult sarees, dresses, shirts, jeans & essentials.
            </p>
          </div>
          <div className="space-y-2.5">
            <div className="text-[11px] font-bold uppercase tracking-widest text-blush">Visit Our Store</div>
            <div className="flex items-start gap-2 text-white/80">
              <MapPin className="w-4 h-4 text-blush shrink-0 mt-0.5" />
              <span>{initialSettings?.store_address || "Subhash Market, Civil Lines, Near Hema Hr. Secondary School, BHEL, Bhopal"}</span>
            </div>
            <div className="flex items-center gap-2 text-white/80">
              <Clock className="w-4 h-4 text-blush shrink-0" />
              <span>{initialSettings?.store_timings || "Open Daily, 10:30 AM – 9:30 PM"}</span>
            </div>
          </div>
          <div className="space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-widest text-blush">Customer Mode &amp; Login</div>
            <Show when="signed-in">
              <p className="text-white/80">Signed in via Clerk — your Wishlist, Cart &amp; WhatsApp Order History sync across visits.</p>
            </Show>
            <Show when="signed-out">
              <p className="text-white/75">Browsing in Guest Mode (zero login required). Sign in optionally to sync Wishlist &amp; Orders across devices.</p>
              <div className="flex flex-wrap items-center gap-2">
                <SignInButton mode="modal">
                  <button type="button" className="px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold">
                    Sign In
                  </button>
                </SignInButton>
                <AppleSignInButton
                  label="Sign in with Apple ID"
                  className="px-3.5 py-2 rounded-lg bg-white text-charcoal hover:bg-blushSoft"
                />
              </div>
            </Show>
            <div className="flex flex-wrap gap-2">
              <a href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer" className="px-4 py-2 rounded-lg bg-waDark text-white font-semibold inline-flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5" /> {initialSettings?.display_phone || "+91 9179369329"}
              </a>
              <a href={`tel:+${phone}`} className="px-4 py-2 rounded-lg border border-white/25 text-white font-semibold inline-flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5" /> Call Store
              </a>
            </div>
          </div>
        </div>
      </footer>

      {/* Product Modal with Live Per-Size Stock */}
      {activeProduct && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 relative space-y-4">
            <button type="button" onClick={() => setActiveProduct(null)} className="absolute top-4 right-4 p-1.5 rounded-full bg-blushSoft">
              <X className="w-4 h-4" />
            </button>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <img src={activeProduct.images[0] || "/images/girls-dress.jpg"} alt={activeProduct.title} className="w-full aspect-[3/4] object-cover rounded-xl" />
              <div className="space-y-4">
                <h2 className="font-serif text-2xl font-semibold">{activeProduct.title}</h2>
                {(() => {
                  const finalP = getEffectivePrice(activeProduct);
                  const refMrp = Math.max(activeProduct.mrp || 0, activeProduct.price);
                  const pct = refMrp > finalP ? Math.round(((refMrp - finalP) / refMrp) * 100) : 0;
                  return (
                    <div className="flex items-baseline gap-2">
                      <span className="text-xl font-bold">{formatINR(finalP)}</span>
                      {refMrp > finalP && <span className="text-sm text-charcoal/45 line-through">{formatINR(refMrp)}</span>}
                      {pct > 0 && <span className="text-xs font-bold px-2 py-0.5 rounded bg-blush text-charcoal">{pct}% OFF</span>}
                    </div>
                  );
                })()}
                <p className="text-xs text-charcoal/75">{activeProduct.description}</p>
                <div>
                  <div className="text-xs font-semibold uppercase mb-2">Select Size (Live Stock)</div>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(activeProduct.size_stock).map(([sz, count]) => (
                      <button
                        key={sz}
                        type="button"
                        disabled={count <= 0}
                        onClick={() => setSelSize(sz)}
                        className={`px-3 py-1.5 rounded-lg text-xs border ${
                          selSize === sz ? "bg-charcoal text-white border-charcoal" : count <= 0 ? "opacity-40 border-black/10 line-through" : "border-black/15"
                        }`}
                      >
                        {sz} ({count} left)
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold uppercase mb-2">
                    Select Color: <span className="font-normal">{selColor}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(activeProduct.colors || ["Standard"]).map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => setSelColor(col)}
                        className={`px-3 py-1.5 rounded-lg text-xs border ${selColor === col ? "bg-blushSoft border-charcoal font-semibold" : "border-black/15"}`}
                      >
                        {col}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase">Quantity</span>
                  <div className="inline-flex items-center border border-black/15 rounded-lg overflow-hidden">
                    <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} className="px-3 py-1.5 text-sm font-semibold hover:bg-blushSoft">
                      −
                    </button>
                    <span className="px-3 text-sm font-bold">{qty}</span>
                    <button type="button" onClick={() => setQty((q) => Math.min(Math.max(1, activeProduct.size_stock[selSize] || 10), q + 1))} className="px-3 py-1.5 text-sm font-semibold hover:bg-blushSoft">
                      +
                    </button>
                  </div>
                </div>
                {modalMode === "cart" ? (
                  <button
                    type="button"
                    onClick={() => {
                      addToCart(activeProduct, selSize, selColor, qty);
                      setActiveProduct(null);
                      setCartOpen(true);
                    }}
                    className="w-full py-3.5 bg-charcoal hover:bg-champagneDark text-white text-xs font-bold uppercase tracking-wider rounded-xl flex items-center justify-center gap-2"
                  >
                    <ShoppingCart className="w-4 h-4 text-blush" /> Add to Cart • {formatINR(getEffectivePrice(activeProduct) * qty)}
                  </button>
                ) : modalMode === "buy" ? (
                  <a
                    href={buildWhatsAppOrderUrl(phone, { ...activeProduct, price: getEffectivePrice(activeProduct) }, selSize, selColor, qty)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      logWhatsAppOrder([
                        { id: activeProduct.id, title: activeProduct.title, size: selSize, color: selColor, qty, price: getEffectivePrice(activeProduct) },
                      ]);
                      setActiveProduct(null);
                    }}
                    className="w-full py-3.5 bg-charcoal hover:bg-waDark text-white text-xs font-bold uppercase tracking-wider rounded-xl flex items-center justify-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4 text-waGreen" /> Buy Now on WhatsApp • {formatINR(getEffectivePrice(activeProduct) * qty)}
                  </a>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        addToCart(activeProduct, selSize, selColor, qty);
                        setActiveProduct(null);
                        setCartOpen(true);
                      }}
                      className="py-3 bg-blushSoft hover:bg-blush text-charcoal text-xs font-bold uppercase tracking-wider rounded-xl flex items-center justify-center gap-1.5"
                    >
                      <ShoppingCart className="w-4 h-4" /> Add to Cart
                    </button>
                    <a
                      href={buildWhatsAppOrderUrl(phone, { ...activeProduct, price: getEffectivePrice(activeProduct) }, selSize, selColor, qty)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        logWhatsAppOrder([
                          { id: activeProduct.id, title: activeProduct.title, size: selSize, color: selColor, qty, price: getEffectivePrice(activeProduct) },
                        ]);
                      }}
                      className="py-3 bg-charcoal text-white text-xs font-bold uppercase tracking-wider rounded-xl flex items-center justify-center gap-1.5"
                    >
                      <MessageCircle className="w-4 h-4 text-waGreen" /> Buy Now
                    </a>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shopping Cart Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div onClick={() => setCartOpen(false)} className="absolute inset-0 bg-black/55" />
          <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col">
            <div className="p-5 bg-charcoal text-white flex items-center justify-between">
              <div>
                <h3 className="font-serif text-lg">Shopping Cart</h3>
                <p className="text-[11px] text-champagne">No payment or location needed — Buy forwards all items to WhatsApp</p>
              </div>
              <button type="button" onClick={() => setCartOpen(false)} className="p-1.5 rounded-lg hover:bg-white/10">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {bag.length === 0 ? (
                <p className="text-center text-sm text-charcoal/60 py-12">Your cart is empty. Tap Add to Cart on any outfit you like!</p>
              ) : (
                bag.map((item) => (
                  <div key={item.key} className="flex gap-3 p-3 rounded-xl border border-black/10">
                    {item.image && <img src={item.image} alt={item.title} className="w-16 h-20 object-cover rounded-lg shrink-0" />}
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between gap-2">
                        <div className="text-xs font-semibold truncate">{item.title}</div>
                        <button type="button" onClick={() => updateCartQty(item.key, -item.qty)} className="text-charcoal/40 hover:text-red-600">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="text-[11px] text-charcoal/60">
                        Size: {item.size} • {item.color}
                      </div>
                      <div className="flex items-center justify-between mt-2">
                        <span className="text-xs font-bold">{formatINR(item.price * item.qty)}</span>
                        <div className="inline-flex items-center border rounded-md text-xs">
                          <button type="button" onClick={() => updateCartQty(item.key, -1)} className="px-2 py-0.5">
                            −
                          </button>
                          <span className="px-2 font-semibold">{item.qty}</span>
                          <button type="button" onClick={() => updateCartQty(item.key, 1)} className="px-2 py-0.5">
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="p-5 border-t bg-blushSoft/60 space-y-3">
              <input value={custName} onChange={(e) => setCustName(e.target.value)} placeholder="Your Name (optional)" className="w-full px-3 py-2 text-xs bg-white border rounded-lg" />
              <div className="flex justify-between text-sm font-semibold">
                <span>Estimated Total</span>
                <span className="text-lg font-bold">{formatINR(bag.reduce((s, i) => s + i.price * i.qty, 0))}</span>
              </div>
              {bag.length > 0 ? (
                <a
                  href={buildCartWhatsAppUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => logWhatsAppOrder(bag.map((i) => ({ id: i.id, title: i.title, size: i.size, color: i.color, qty: i.qty, price: i.price })))}
                  className="w-full py-3.5 bg-charcoal text-white text-xs font-bold uppercase tracking-wider rounded-xl flex items-center justify-center gap-2"
                >
                  <MessageCircle className="w-4 h-4 text-waGreen" /> Buy All on WhatsApp
                </a>
              ) : (
                <button type="button" disabled className="w-full py-3.5 bg-charcoal/40 text-white text-xs font-bold uppercase tracking-wider rounded-xl">
                  Add items to Buy
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Wishlist & Saved Orders Drawer */}
      {savedOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div onClick={() => setSavedOpen(false)} className="absolute inset-0 bg-black/55" />
          <div className="relative w-full max-w-md bg-white h-full shadow-2xl flex flex-col">
            <div className="p-5 bg-charcoal text-white flex items-center justify-between">
              <div>
                <h3 className="font-serif text-lg">Saved Picks &amp; Orders</h3>
                <p className="text-[11px] text-champagne">{isSignedIn ? "Stay logged in active — synced to Clerk + database" : "Saved locally in this browser (stays across visits)"}</p>
              </div>
              <button type="button" onClick={() => setSavedOpen(false)} className="p-1.5 rounded-lg hover:bg-white/10">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 border-b text-xs font-semibold">
              <button
                type="button"
                onClick={() => setSavedTab("wishlist")}
                className={`py-3 border-b-2 ${savedTab === "wishlist" ? "border-charcoal text-charcoal" : "border-transparent text-charcoal/50"}`}
              >
                Wishlist ({wishlistedProducts.length})
              </button>
              <button
                type="button"
                onClick={() => setSavedTab("orders")}
                className={`py-3 border-b-2 ${savedTab === "orders" ? "border-charcoal text-charcoal" : "border-transparent text-charcoal/50"}`}
              >
                WhatsApp Orders ({orders.length})
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {savedTab === "wishlist" ? (
                wishlistedProducts.length === 0 ? (
                  <p className="text-center text-sm text-charcoal/60 py-12">Tap the heart icon on any outfit to save it here.</p>
                ) : (
                  wishlistedProducts.map((p) => (
                    <div key={p.id} className="flex gap-3 p-3 rounded-xl border border-black/10">
                      <img src={p.images[0] || "/images/girls-dress.jpg"} alt={p.title} className="w-16 h-20 object-cover rounded-lg shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-semibold truncate">{p.title}</div>
                        <div className="text-xs font-bold mt-0.5">{formatINR(getEffectivePrice(p))}</div>
                        <div className="flex gap-2 mt-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSavedOpen(false);
                              openProduct(p, "cart");
                            }}
                            className="px-2.5 py-1 rounded bg-charcoal text-white text-[10px] font-semibold uppercase"
                          >
                            Select Size
                          </button>
                          <button type="button" onClick={() => toggleWish(p.id)} className="px-2.5 py-1 rounded border text-[10px] text-charcoal/70">
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )
              ) : orders.length === 0 ? (
                <p className="text-center text-sm text-charcoal/60 py-12">Your WhatsApp inquiry &amp; order history will appear here.</p>
              ) : (
                orders.map((ord) => (
                  <div key={ord.id} className="p-3.5 rounded-xl border border-black/10 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between font-semibold">
                      <span className="inline-flex items-center gap-1">
                        <PackageCheck className="w-3.5 h-3.5 text-waDark" /> {ord.id}
                      </span>
                      <span className="text-charcoal/50">{ord.date}</span>
                    </div>
                    {ord.items.map((it, idx) => (
                      <div key={idx} className="text-charcoal/75">
                        {it.qty}× {it.title} ({it.size}, {it.color})
                      </div>
                    ))}
                    <div className="font-bold pt-1">Estimated Total: {formatINR(ord.total)}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Fashion AI Assistant */}
      <div className="fixed bottom-20 md:bottom-5 right-4 z-40 flex flex-col items-end gap-2">
        {chatOpen && (
          <div className="w-[330px] max-w-[calc(100vw-2rem)] h-[430px] bg-white rounded-2xl shadow-2xl border flex flex-col overflow-hidden">
            <div className="bg-charcoal text-white px-4 py-3 flex justify-between items-center">
              <span className="text-xs font-semibold">Prakash Fashion Assistant</span>
              <button type="button" onClick={() => setChatOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs bg-blushSoft/35">
              {chatMessages.map((m, i) => (
                <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[85%] whitespace-pre-line px-3 py-2 rounded-xl ${m.role === "user" ? "bg-charcoal text-white" : "bg-white border"}`}>
                    {m.content}
                  </div>
                </div>
              ))}
              {chatLoading && <div className="text-[11px] text-charcoal/55 px-2">Checking live stock...</div>}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendChat(chatInput);
              }}
              className="p-2.5 border-t flex gap-2"
            >
              <input value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="Ask about sizes or prices..." className="flex-1 px-3 py-2 text-xs border rounded-lg" />
              <button type="submit" disabled={chatLoading} className="p-2 bg-charcoal text-white rounded-lg">
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}
        <button type="button" onClick={() => setChatOpen((o) => !o)} className="px-4 py-3 rounded-full bg-charcoal text-white shadow-xl flex items-center gap-2 text-xs font-semibold">
          <Sparkles className="w-4 h-4 text-blush" /> <span className="hidden sm:inline">Fashion Assistant</span>
        </button>
      </div>

      {/* Mobile Bottom Nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t h-16 grid grid-cols-4 text-[10px]">
        <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} className="flex flex-col items-center justify-center gap-0.5">
          <Home className="w-5 h-5" />
          Home
        </button>
        <a href="#catalog" className="flex flex-col items-center justify-center gap-0.5">
          <LayoutGrid className="w-5 h-5" />
          Catalog
        </a>
        <a href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer" className="flex flex-col items-center justify-center gap-0.5 text-waDark">
          <MessageCircle className="w-5 h-5" />
          WhatsApp
        </a>
        <Link href="/admin" className="flex flex-col items-center justify-center gap-0.5">
          <ShoppingBag className="w-5 h-5" />
          Admin
        </Link>
      </nav>
    </div>
  );
}
