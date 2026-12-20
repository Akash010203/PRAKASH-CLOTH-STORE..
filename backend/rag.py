import json
import math
import re
from typing import Any, Dict, List, Tuple

HINGLISH_SYNONYMS = {
    "kaise": ["how", "steps", "guide", "process"],
    "kharide": ["buy", "order", "purchase", "whatsapp"],
    "kharidna": ["buy", "order", "purchase", "whatsapp"],
    "lena": ["buy", "order"],
    "mangwana": ["order", "buy", "whatsapp"],
    "payment": ["payment", "pay", "upi", "cod", "whatsapp"],
    "kitne": ["price", "cost", "quantity", "stock", "how", "many"],
    "kitna": ["price", "cost", "quantity", "stock", "how", "much"],
    "daam": ["price", "cost", "mrp"],
    "kimat": ["price", "cost"],
    "piece": ["stock", "quantity", "pcs", "available"],
    "pcs": ["stock", "quantity", "available"],
    "bacha": ["stock", "quantity", "left", "available"],
    "bache": ["stock", "quantity", "left", "available"],
    "milega": ["available", "stock"],
    "milegi": ["available", "stock"],
    "dukan": ["store", "shop", "address", "location", "timings"],
    "kaha": ["address", "location", "bhopal", "bhel"],
    "kahan": ["address", "location", "bhopal", "bhel"],
    "pata": ["address", "location", "bhopal"],
    "samay": ["timings", "open", "hours"],
    "kab": ["timings", "open", "hours"],
    "bachha": ["kids", "0", "size", "baby", "girls", "boys"],
    "baccha": ["kids", "0", "size", "baby", "girls", "boys"],
    "baccho": ["kids", "0", "size", "girls", "boys"],
    "chota": ["0", "size", "kids", "small"],
    "ladki": ["girls", "wear", "kids"],
    "ladka": ["boys", "kids", "men"],
    "gents": ["men", "shirts", "jeans"],
    "ladies": ["girls", "sarees", "tops", "dresses"],
    "sadi": ["saree", "sarees"],
    "saadi": ["saree", "sarees"],
    "kapde": ["clothes", "catalog", "products", "wear"],
    "dikhao": ["show", "catalog", "products"],
    "batao": ["tell", "explain", "show"],
    "chhut": ["discount", "sale", "offer"],
    "badalna": ["exchange", "return", "size"],
    "zaroori": ["required", "optional", "guest"],
    "rang": ["color", "colors"],
}

HINGLISH_MARKERS = {
    "kaise", "kaisa", "kaisi", "kitne", "kitna", "kitni", "kaha", "kahan", "kya", "hai", "hain",
    "kharide", "kharidna", "dikhao", "batao", "bhaiya", "didi", "dukan", "pata", "baccho", "bachha",
    "chota", "chote", "milega", "milegi", "bacha", "bache", "chhut", "sadi", "kapde", "zaroori",
    "namaste", "chahiye", "chaiye", "lena", "mangwana", "rang", "ladki", "ladka", "paisa", "paise", "daam", "kimat",
}


def detect_hinglish(text: str) -> bool:
    if any(0x0900 <= ord(ch) <= 0x097F for ch in text):
        return True
    words = re.sub(r"[^a-z0-9\s]", " ", text.lower()).split()
    return any(w in HINGLISH_MARKERS for w in words)


def tokenize_and_expand(text: str) -> List[str]:
    clean = re.sub(r"[^a-z0-9\s-]", " ", text.lower())
    raw = [w for w in clean.split() if len(w) > 1 or w == "0"]
    expanded = set(raw)
    if "0 size" in clean or "zero size" in clean:
        expanded.update(["0", "0-size", "kids"])
    for w in raw:
        if w in HINGLISH_SYNONYMS:
            expanded.update(HINGLISH_SYNONYMS[w])
    return list(expanded)


def build_rag_chunks(products: List[Any], settings: Any) -> List[Dict[str, Any]]:
    phone = settings.display_phone if settings else "+91 9179369329"
    address = settings.store_address if settings else "Subhash Market, Civil Lines, Near Hema Hr. Secondary School, BHEL, Bhopal"
    timings = settings.store_timings if settings else "Open Daily, 10:30 AM - 9:30 PM"
    faqs = settings.ai_faqs if settings else ""

    disc_active = bool(getattr(settings, "store_discount_active", False)) if settings else False
    disc_pct = int(getattr(settings, "store_discount_percent", 0) or 0) if settings else 0
    disc_dept = getattr(settings, "store_discount_dept", "All") if settings else "All"
    disc_label = getattr(settings, "store_discount_label", "Store Sale") if settings else "Store Sale"
    disc_note = (
        f"Active Storewide Sale: {disc_pct}% OFF ({disc_label}) on {disc_dept}."
        if disc_active and disc_pct > 0
        else "Prices shown are exact live selling prices (extra storewide discount is currently OFF / 0%)."
    )

    chunks: List[Dict[str, Any]] = [
        {
            "id": "guide-buy",
            "type": "guide",
            "title": "How to Buy a Product (Buy Now Popup & WhatsApp)",
            "text": (
                f"How to buy on Prakash Cloth Store: 1) Browse or search any outfit. "
                f"2) Tap Buy Now on any product card. 3) A popup opens to select Size (with live stock count), Color, and Quantity. "
                f"4) Tap Buy Now on WhatsApp to send a pre-filled order directly to {phone}. "
                f"There is ZERO online payment gateway and ZERO location/address form on the website."
            ),
        },
        {
            "id": "guide-cart",
            "type": "guide",
            "title": "How Shopping Cart Works (Add to Cart & Buy All on WhatsApp)",
            "text": (
                f"How Add to Cart works (like Amazon/Flipkart without online payment): 1) Tap Add to Cart on any product. "
                f"2) Choose Size, Color, and Quantity in the popup. 3) Open the Shopping Cart icon, adjust quantities, "
                f"and tap Buy All on WhatsApp to forward every item in one message to {phone}."
            ),
        },
        {
            "id": "guide-login",
            "type": "guide",
            "title": "Optional Clerk Login vs Guest Mode",
            "text": (
                "Login is 100% optional. Shoppers can browse, check live size quantities, Add to Cart, and Buy on WhatsApp "
                "completely as Guests. Signing in via Clerk saves Wishlist, Cart, and Order History to the database."
            ),
        },
        {
            "id": "guide-store",
            "type": "guide",
            "title": "Store Address, Timings & Contact",
            "text": f"Store: Prakash Cloth Store (H&P Fashion). Address: {address}. Timings: {timings}. Phone/WhatsApp: {phone}. {faqs}",
        },
        {
            "id": "guide-sizing",
            "type": "guide",
            "title": "Departments, 0 Size Kids Wear & Discounts",
            "text": (
                f"Departments: Girls Wear (Sarees, Fancy Dresses, Tops, Jeans, Lowers, T-Shirts, Undergarments), "
                f"Girls Kids Wear (Fancy Dresses from 0 Size), Men's Wear (Shirts, Jeans, T-Shirts, Lowers, Undergarments), "
                f"Kids Boys Wear (Shirts, Jeans, Nehru Jacket Sets from 0 Size). Every product shows exact live per-size stock. {disc_note}"
            ),
        },
    ]

    for p in products:
        ss = json.loads(p.size_stock or "{}") if isinstance(p.size_stock, str) else (p.size_stock or {})
        cols = json.loads(p.colors or "[]") if isinstance(p.colors, str) else (p.colors or [])
        total = sum(int(v) for v in ss.values())
        applies = disc_active and disc_pct > 0 and (disc_dept == "All" or disc_dept == p.department)
        final_price = round(p.price * (1 - disc_pct / 100.0)) if applies else p.price
        size_str = ", ".join(f"{sz}: {qty} pcs" for sz, qty in ss.items())
        chunks.append({
            "id": f"prod-{p.id}",
            "type": "product",
            "title": p.title,
            "text": (
                f"Product: {p.title}. Department: {p.department}. Category: {p.subcategory}. "
                f"Price: ₹{final_price} (MRP ₹{p.mrp}). Colors: {', '.join(cols)}. "
                f"Total Stock: {total} pcs. Per-Size Stock: {size_str}. Description: {p.description}"
            ),
        })

    return chunks


def retrieve_top_k(query: str, chunks: List[Dict[str, Any]], k: int = 6) -> List[Dict[str, Any]]:
    q_tokens = tokenize_and_expand(query)
    q_lower = query.lower()

    df: Dict[str, int] = {}
    doc_data = []
    for ch in chunks:
        toks = tokenize_and_expand(f"{ch['title']} {ch['text']}")
        uniq = set(toks)
        for t in uniq:
            df[t] = df.get(t, 0) + 1
        doc_data.append((ch, toks, uniq))

    n = len(chunks)
    scored: List[Tuple[float, Dict[str, Any]]] = []
    for ch, toks, uniq in doc_data:
        score = 0.0
        for qt in q_tokens:
            if qt in uniq:
                idf = math.log((n + 1) / (df.get(qt, 0) + 1)) + 1.0
                tf = toks.count(qt)
                score += idf * (1.0 + math.log(1.0 + tf))
        if ch["type"] == "guide":
            if ch["id"] == "guide-buy" and re.search(r"kaise|kharid|buy|order|work|website|step", q_lower):
                score += 6.0
            if ch["id"] == "guide-cart" and re.search(r"cart|bag|add|multiple|payment", q_lower):
                score += 6.0
            if ch["id"] == "guide-store" and re.search(r"address|kaha|kahan|pata|location|bhopal|bhel|phone|contact|timing|kab|open|owner", q_lower):
                score += 7.0
            if ch["id"] == "guide-login" and re.search(r"login|sign|guest|account|clerk|zaroori", q_lower):
                score += 6.0
        elif ch["type"] == "product":
            if ("0 size" in q_lower or "zero size" in q_lower or "chota" in q_lower) and "0 Size:" in ch["text"]:
                score += 6.0
        scored.append((score, ch))

    scored.sort(key=lambda x: x[0], reverse=True)
    top = [ch for sc, ch in scored if sc > 0.5][:k]
    return top if top else chunks[:4]


def build_rag_system_prompt(query: str, products: List[Any], settings: Any) -> Tuple[str, List[str], bool]:
    is_hinglish = detect_hinglish(query)
    chunks = build_rag_chunks(products, settings)
    top_chunks = retrieve_top_k(query, chunks, k=6)
    context_str = (chr(10) * 2).join(f"[Source {i+1} - {c['title']}]" + chr(10) + c["text"] for i, c in enumerate(top_chunks))
    lang_rule = (
        "The customer is writing in Hinglish/Hindi. Reply in warm, natural, friendly Hinglish!"
        if is_hinglish
        else "Reply in warm, clear, conversational English (and seamlessly understand any Hinglish terms)."
    )
    nl = chr(10)
    prompt = (
        "You are Prakash Fashion Assistant, a real AI shopping assistant for Prakash Cloth Store (H&P Fashion, BHEL Bhopal)." + nl + nl
        + f"RETRIEVED RAG CONTEXT (LIVE INVENTORY + WEBSITE GUIDE):{nl}{context_str}{nl}{nl}"
        + f"RULES:{nl}1. {lang_rule}{nl}"
        + f"2. Explain website features clearly (Add to Cart / Buy Now Size-Color-Qty popup, Buy All on WhatsApp, Optional Guest Mode, ZERO online payment, ZERO location form).{nl}"
        + f"3. Only cite exact ₹ prices and per-size quantities present in the retrieved context.{nl}"
        + "4. Keep replies concise, helpful, and natural."
    )
    return prompt, [c["title"] for c in top_chunks], is_hinglish
