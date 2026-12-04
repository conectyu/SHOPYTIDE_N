"""Idempotent demo seed: categories, ~90 demo products, coupons, a demo supplier. Run: python seed.py"""
import asyncio
import hashlib
import random
import re
import uuid
from datetime import datetime, timedelta, timezone

from lib.db import db, ensure_indexes

U = "https://images.unsplash.com/photo-{}?w=900&q=80&auto=format&fit=crop"
IMG = {
    "tshirt": ["1521572163474-6864f9cf17ab", "1581655353564-df123a1eb820", "1562157873-818bc0726f68", "1651761179569-4ba2aa054997"],
    "mshirt": ["1626557981101-aae6f84aa6ff", "1621072156002-e2fccdc0b176", "1624835567150-0c530a20d8cc", "1642764873649-5c228ce3fe74"],
    "hoodie": ["1673092147872-5ddb03194341", "1584190810197-75f679c058fb", "1773236237682-5b5d5d771f06", "1796056546638-2742acbe764b"],
    "jeans": ["1576995853123-5a10305d93c0", "1714143136372-ddaf8b606da7", "1542272604-787c3835535d", "1721637286605-ae9be19d681f"],
    "kurta": ["1774438027294-3399070a2dbe", "1701365676249-9d7ab5022dec", "1727835523545-70ee992b5763", "1628250521470-28c1fc54616c"],
    "wdress": ["1721990336298-90832e791b5a", "1657373307141-349a3393d4d9", "1773439877855-cd193d949717", "1567966456076-905a50a06d8c"],
    "wtop": ["1584998316204-3b1e3b1895ae", "1643616955173-1c5af154060e", "1618244972963-dbee1a7edc95", "1509087859087-a384654eca4d"],
    "wethnic": ["1597983073540-684a10b15ab1", "1760287364219-160c234ded00", "1705921290165-14a43ba98bf2", "1764740146693-4955d02c98f9"],
    "sunglasses": ["1572635196237-14b3f281503f", "1577803645773-f96470509666", "1610136649349-0f646f318053", "1584036553516-bf83210aa16c"],
    "watch": ["1524805444758-089113d48a6d", "1523170335258-f5ed11844a49", "1620625515032-6ed0c1790c75", "1760135480339-6563e23a9248"],
    "jewel": ["1585960622850-ed33c41d6418", "1722410180687-b05b50922362", "1601121141461-9d6647bca1ed", "1722410180670-b6d5a2e704fa"],
    "leather": ["1624538000860-24716b9050f2", "1664286074176-5206ee5dc878", "1637868796504-32f45a96d5a0", "1627123424574-724758594e93"],
    "cap": ["1588850561407-ed78c282e89b", "1521369909029-2afed882baee", "1691256676359-20e5c6d4bc92", "1645266729222-17cd32e06fd0"],
    "sneaker": ["1560769629-975ec94e6a86", "1656944227421-416b1d2186c9", "1628413993904-94ecb60f1239", "1460353581641-37baddab0fa2"],
    "heels": ["1585488434451-7ee645d0574b", "1590099033615-be195f8d575c", "1553545985-1e0d8781d5db", "1563112643-5b286536a949"],
    "formal": ["1614252235316-8c857d38b5f4", "1668069226492-508742b03147", "1614253429340-98120bd6d753", "1641893843833-a006778dc00b"],
    "backpack": ["1553062407-98eeb64c6a62", "1622560480605-d83c853bc5c3", "1680039211156-66c721b87625", "1605733513597-a8f8341084e6"],
    "handbag": ["1598532163257-ae3c6b2524b6", "1637759292654-a12cb2be085e", "1624687943971-e86af76d57de", "1746880223690-359948154c53"],
    "earbuds": ["1578319439584-104c94d37305", "1504274066651-8d31a536b11a", "1632835746204-22f652dac3af"],
    "speaker": ["1608043152269-423dbba4e7e1", "1589256469067-ea99122bbdc4", "1772442363740-5e746c05b43d"],
    "charger": ["1557767382-97b28f5488e7", "1524226108234-3cccbbbfa86d", "1633381638729-27f730955c23"],
    "bottle": ["1602143407151-7111542de6e8", "1625708458528-802ec79b1ed8", "1544003484-3cd181d17917"],
    "decor": ["1615891618972-799500c621b9", "1644682973669-c81e90336245", "1721109890030-00faaa68981f", "1661548738084-b0ab7913b490"],
    "fitness": ["1683758507025-6e74ad3ca1e5", "1591291621164-2c6367723315", "1591291621060-89264efbeaed"],
    "grooming": ["1646376241249-f261e72c2029"],
}

CATS = [
    ("men", "Men Wear", "Shirts, tees, denim and ethnic edits for him.", "mshirt", ["T-Shirts", "Polo T-Shirts", "Casual Shirts", "Formal Shirts", "Hoodies", "Sweatshirts", "Jackets", "Jeans", "Trousers", "Shorts", "Track Pants", "Ethnic Wear"]),
    ("women", "Women Wear", "Dresses, kurtis, co-ords and everyday staples.", "wdress", ["Dresses", "Tops", "Kurtis", "Shirts", "T-Shirts", "Jeans", "Trousers", "Skirts", "Leggings", "Ethnic Wear", "Co-ord Sets", "Jackets", "Nightwear"]),
    ("accessories", "Accessories", "Sunglasses, belts, caps and finishing touches.", "sunglasses", ["Sunglasses", "Belts", "Caps", "Hats", "Hair Accessories"]),
    ("jewellery", "Jewellery", "Everyday gold-tone pieces and statement sets.", "jewel", ["Necklaces", "Earrings", "Rings", "Bracelets"]),
    ("footwear", "Footwear", "Sneakers, formals, heels and sandals.", "sneaker", ["Sneakers", "Casual Shoes", "Formal Shoes", "Sandals", "Slippers", "Flats", "Heels", "Sports Shoes"]),
    ("watches", "Watches", "Analog classics and smart everyday watches.", "watch", ["Analog Watches", "Chronographs", "Smart Watches"]),
    ("bags", "Bags & Backpacks", "Backpacks, totes, slings and travel bags.", "backpack", ["Backpacks", "Sling Bags", "Handbags", "Tote Bags", "Laptop Bags", "Travel Bags", "Wallets"]),
    ("beauty", "Beauty & Personal Care", "Grooming tools and personal care accessories.", "grooming", ["Grooming Accessories", "Personal Care"]),
    ("home-living", "Home & Living", "Décor, storage and kitchen essentials.", "decor", ["Home Décor", "Storage", "Kitchen Essentials"]),
    ("gadgets", "Gadgets & Electronics", "Audio, charging and smart desk gadgets.", "earbuds", ["Wireless Earbuds", "Bluetooth Speakers", "Mobile Accessories", "Phone Stands", "Charging Accessories", "Desk Gadgets"]),
    ("travel", "Travel Essentials", "Bottles, organisers and on-the-go kits.", "bottle", ["Water Bottles", "Travel Accessories"]),
    ("lifestyle", "Lifestyle Products", "Fitness gear and everyday utility.", "fitness", ["Fitness Accessories", "Everyday Utility"]),
]

APPAREL = ["XS", "S", "M", "L", "XL", "XXL"]
WAIST = ["28", "30", "32", "34", "36"]
SHOE = ["UK 5", "UK 6", "UK 7", "UK 8", "UK 9", "UK 10"]
C = {"Black": "#111111", "White": "#F5F5F0", "Navy": "#1F2A44", "Olive": "#5B5F3A", "Beige": "#D8C8A8", "Grey": "#8A8A8A",
     "Maroon": "#6B1E2B", "Sky Blue": "#8DB8D8", "Mustard": "#C9A227", "Brown": "#6B4A2E", "Tan": "#B07D4F", "Gold": "#C5A059",
     "Silver": "#BFC1C2", "Rose Gold": "#C98F7A", "Pink": "#E8B4B8", "Green": "#3F6B4F", "Indigo": "#2E3A87", "Red": "#A8262B"}

# (category, subcategory, name, price, mrp, image_group, size_kind, colors, flags[n=new,b=best,t=trending,f=featured], gst)
P = [
    ("men", "T-Shirts", "Essential Supima Cotton Crew Tee", 599, 999, "tshirt", "a", "White,Black,Navy", "nbf", 5),
    ("men", "T-Shirts", "Oversized Drop-Shoulder Graphic Tee", 699, 1199, "tshirt", "a", "Black,Beige", "nt", 5),
    ("men", "T-Shirts", "Heavyweight Boxy Fit Tee", 749, 1299, "tshirt", "a", "Olive,White", "b", 5),
    ("men", "Polo T-Shirts", "Classic Piqué Polo T-Shirt", 899, 1499, "tshirt", "a", "Navy,White,Maroon", "bt", 5),
    ("men", "Polo T-Shirts", "Knitted Resort Polo", 1199, 1999, "tshirt", "a", "Beige,Black", "n", 12),
    ("men", "Casual Shirts", "Linen Blend Check Shirt", 1299, 2199, "mshirt", "a", "Sky Blue,White", "nbf", 12),
    ("men", "Casual Shirts", "Oxford Button-Down Shirt", 1099, 1799, "mshirt", "a", "White,Sky Blue", "t", 12),
    ("men", "Casual Shirts", "Cuban Collar Printed Shirt", 999, 1699, "mshirt", "a", "Olive,Black", "n", 5),
    ("men", "Formal Shirts", "Slim Fit Poplin Formal Shirt", 1199, 1999, "mshirt", "a", "White,Sky Blue,Navy", "b", 12),
    ("men", "Formal Shirts", "Wrinkle-Free Twill Office Shirt", 1399, 2299, "mshirt", "a", "White,Grey", "", 12),
    ("men", "Hoodies", "Fleece Pullover Hoodie", 1499, 2499, "hoodie", "a", "Black,Grey,Olive", "bt", 12),
    ("men", "Sweatshirts", "Brushed Cotton Crewneck Sweatshirt", 1199, 1999, "hoodie", "a", "Grey,Navy", "n", 12),
    ("men", "Jackets", "Quilted Puffer Jacket", 2999, 4999, "hoodie", "a", "Black,Red", "f", 12),
    ("men", "Jackets", "Washed Denim Trucker Jacket", 2499, 3999, "jeans", "a", "Indigo", "t", 12),
    ("men", "Jeans", "Slim Tapered Stretch Jeans", 1599, 2599, "jeans", "w", "Indigo,Black", "bt", 12),
    ("men", "Jeans", "Relaxed Straight Fit Jeans", 1699, 2799, "jeans", "w", "Sky Blue,Indigo", "n", 12),
    ("men", "Trousers", "Pleated Cotton Chino Trousers", 1399, 2299, "jeans", "w", "Beige,Olive,Navy", "", 12),
    ("men", "Shorts", "Everyday Chino Shorts", 799, 1299, "jeans", "w", "Beige,Navy", "n", 5),
    ("men", "Track Pants", "Tapered Jogger Track Pants", 999, 1599, "hoodie", "a", "Black,Grey", "t", 12),
    ("men", "Ethnic Wear", "Cotton Silk Festive Kurta", 1499, 2499, "kurta", "a", "Mustard,Maroon", "nbf", 5),
    ("men", "Ethnic Wear", "Mandarin Collar Linen Kurta", 1299, 1999, "kurta", "a", "Olive,White", "", 5),
    ("men", "Ethnic Wear", "Embroidered Nehru Jacket", 1999, 3299, "kurta", "a", "Navy,Maroon", "t", 12),
    ("women", "Dresses", "Floral Tiered Midi Dress", 1499, 2499, "wdress", "a", "Pink,White", "nbf", 12),
    ("women", "Dresses", "Satin Slip Evening Dress", 1899, 3199, "wdress", "a", "Black,Gold", "t", 12),
    ("women", "Dresses", "Linen Shirt Dress", 1599, 2599, "wdress", "a", "Beige,White", "b", 12),
    ("women", "Tops", "Ribbed Square-Neck Top", 699, 1199, "wtop", "a", "Black,White,Pink", "bt", 5),
    ("women", "Tops", "Puff Sleeve Cotton Blouse", 899, 1499, "wtop", "a", "White,Sky Blue", "n", 5),
    ("women", "Kurtis", "Block Print A-Line Kurti", 999, 1699, "wethnic", "a", "Indigo,Mustard", "bf", 5),
    ("women", "Kurtis", "Chikankari Straight Kurti", 1299, 2199, "wethnic", "a", "White,Pink", "nt", 5),
    ("women", "Shirts", "Oversized Poplin Shirt", 999, 1599, "wtop", "a", "White,Sky Blue", "", 12),
    ("women", "T-Shirts", "Relaxed Fit Organic Tee", 549, 899, "wtop", "a", "White,Black,Beige", "b", 5),
    ("women", "Jeans", "High-Rise Wide Leg Jeans", 1599, 2599, "jeans", "w", "Indigo,Sky Blue", "nt", 12),
    ("women", "Trousers", "Tailored Pleat-Front Trousers", 1399, 2299, "wtop", "w", "Beige,Black", "", 12),
    ("women", "Skirts", "Pleated Satin Midi Skirt", 1199, 1999, "wtop", "a", "Gold,Black", "n", 12),
    ("women", "Leggings", "High-Waist Stretch Leggings", 599, 999, "fitness", "a", "Black,Grey", "b", 5),
    ("women", "Ethnic Wear", "Handloom Cotton Saree", 2299, 3799, "wethnic", "", "Green,Red", "f", 5),
    ("women", "Ethnic Wear", "Printed Anarkali Set with Dupatta", 2499, 3999, "wethnic", "a", "Indigo,Maroon", "nt", 12),
    ("women", "Co-ord Sets", "Linen Co-ord Shirt & Pant Set", 1999, 3299, "wdress", "a", "Beige,White", "n", 12),
    ("women", "Jackets", "Cropped Denim Jacket", 1899, 2999, "wtop", "a", "Indigo", "", 12),
    ("women", "Nightwear", "Cotton Pyjama Set", 999, 1599, "wdress", "a", "Pink,Sky Blue", "", 5),
    ("accessories", "Sunglasses", "Classic Wayfarer Sunglasses", 899, 1799, "sunglasses", "", "Black", "bt", 18),
    ("accessories", "Sunglasses", "Round Retro Sunglasses", 999, 1999, "sunglasses", "", "Tan,White", "n", 18),
    ("accessories", "Sunglasses", "Polarised Aviator Sunglasses", 1199, 2299, "sunglasses", "", "Gold,Silver", "f", 18),
    ("accessories", "Belts", "Genuine Leather Reversible Belt", 899, 1499, "leather", "w", "Brown,Black", "b", 12),
    ("accessories", "Belts", "Braided Casual Belt", 699, 1199, "leather", "w", "Tan", "", 12),
    ("accessories", "Caps", "Washed Cotton Baseball Cap", 499, 899, "cap", "", "White,Grey,Mustard", "nt", 18),
    ("accessories", "Caps", "Minimal Logo Dad Cap", 449, 799, "cap", "", "White,Black", "", 18),
    ("accessories", "Hats", "Structured Bucket Hat", 599, 999, "cap", "", "Grey,Beige", "n", 18),
    ("accessories", "Hair Accessories", "Pearl Claw Clip Set", 349, 599, "jewel", "", "Gold", "", 18),
    ("jewellery", "Necklaces", "Gold-Tone Layered Chain Necklace", 799, 1499, "jewel", "", "Gold", "bf", 3),
    ("jewellery", "Necklaces", "Kundan Choker Necklace Set", 1499, 2799, "jewel", "", "Gold", "nt", 3),
    ("jewellery", "Earrings", "Statement Jhumka Earrings", 599, 1099, "jewel", "", "Gold", "b", 3),
    ("jewellery", "Earrings", "Minimal Huggie Hoops", 499, 899, "jewel", "", "Gold,Silver", "n", 3),
    ("jewellery", "Rings", "Stackable Ring Set of 5", 449, 799, "jewel", "", "Gold,Rose Gold", "t", 3),
    ("jewellery", "Bracelets", "Beaded Charm Bracelet", 549, 999, "jewel", "", "Gold", "", 3),
    ("footwear", "Sneakers", "Court Classic Leather Sneakers", 2499, 3999, "sneaker", "s", "White,Black", "bft", 18),
    ("footwear", "Sneakers", "Retro High-Top Sneakers", 2799, 4499, "sneaker", "s", "White,Red", "n", 18),
    ("footwear", "Sports Shoes", "Lightweight Running Shoes", 2199, 3499, "sneaker", "s", "White,Grey", "t", 18),
    ("footwear", "Casual Shoes", "Canvas Low-Top Shoes", 1299, 1999, "sneaker", "s", "White,Navy", "", 18),
    ("footwear", "Formal Shoes", "Leather Oxford Formal Shoes", 2999, 4999, "formal", "s", "Brown,Black", "bf", 18),
    ("footwear", "Formal Shoes", "Classic Derby Shoes", 2699, 4299, "formal", "s", "Black", "", 18),
    ("footwear", "Casual Shoes", "Suede Penny Loafers", 2299, 3699, "formal", "s", "Tan,Brown", "n", 18),
    ("footwear", "Heels", "Strappy Block Heel Sandals", 1499, 2499, "heels", "s", "Black,Beige", "nt", 18),
    ("footwear", "Heels", "Peep Toe Stilettos", 1799, 2999, "heels", "s", "Grey,Black", "", 18),
    ("footwear", "Sandals", "Leather Flat Sandals", 999, 1699, "heels", "s", "Tan,Brown", "b", 5),
    ("footwear", "Flats", "Cushioned Ballet Flats", 899, 1499, "heels", "s", "Beige,Black", "", 5),
    ("footwear", "Slippers", "Soft Footbed Slides", 599, 999, "sneaker", "s", "Black,White", "", 5),
    ("watches", "Analog Watches", "Minimal Leather Strap Watch", 1999, 3499, "watch", "", "Brown,Black", "bft", 18),
    ("watches", "Chronographs", "Steel Chronograph Watch", 3499, 5999, "watch", "", "Silver", "n", 18),
    ("watches", "Analog Watches", "Classic Mesh Strap Watch", 2299, 3999, "watch", "", "Silver,Rose Gold", "t", 18),
    ("bags", "Backpacks", "Urban Commuter Backpack 25L", 1799, 2999, "backpack", "", "Black,Grey", "bft", 18),
    ("bags", "Backpacks", "Vegan Leather Backpack", 2199, 3499, "backpack", "", "Brown,Black", "n", 18),
    ("bags", "Laptop Bags", "Padded 15.6\" Laptop Bag", 1999, 3299, "backpack", "", "Black", "", 18),
    ("bags", "Handbags", "Structured Top-Handle Handbag", 2499, 3999, "handbag", "", "Tan,Black", "bf", 18),
    ("bags", "Tote Bags", "Everyday Canvas & Leather Tote", 1499, 2499, "handbag", "", "Beige,Brown", "nt", 18),
    ("bags", "Sling Bags", "Compact Crossbody Sling Bag", 1199, 1999, "handbag", "", "Brown,Black", "", 18),
    ("bags", "Travel Bags", "Weekender Duffel Bag", 2799, 4499, "backpack", "", "Grey,Brown", "", 18),
    ("bags", "Wallets", "Slim RFID Leather Wallet", 799, 1399, "leather", "", "Brown,Black", "b", 18),
    ("bags", "Wallets", "Bifold Card Wallet", 699, 1199, "leather", "", "Tan", "n", 18),
    ("gadgets", "Wireless Earbuds", "ANC True Wireless Earbuds", 2499, 4999, "earbuds", "", "Black,White", "bft", 18),
    ("gadgets", "Wireless Earbuds", "Sport Fit Wireless Earbuds", 1499, 2999, "earbuds", "", "Black", "n", 18),
    ("gadgets", "Bluetooth Speakers", "Portable Waterproof Speaker", 1999, 3499, "speaker", "", "Black,Red", "bt", 18),
    ("gadgets", "Bluetooth Speakers", "Retro Home Bluetooth Speaker", 3999, 5999, "speaker", "", "Black", "f", 18),
    ("gadgets", "Charging Accessories", "20W Fast Charger with Type-C Cable", 799, 1499, "charger", "", "White,Black", "b", 18),
    ("gadgets", "Phone Stands", "Aluminium Adjustable Phone Stand", 599, 999, "charger", "", "Silver,Black", "n", 18),
    ("gadgets", "Desk Gadgets", "Wireless Silent Mouse", 699, 1199, "charger", "", "Black,White", "", 18),
    ("gadgets", "Mobile Accessories", "Braided USB-C Cable Pack", 449, 799, "charger", "", "Black", "", 18),
    ("travel", "Water Bottles", "Insulated Steel Bottle 750ml", 799, 1299, "bottle", "", "Green,Black", "bt", 18),
    ("travel", "Water Bottles", "Insulated Tumbler with Lid", 699, 1099, "bottle", "", "Black,Pink", "n", 18),
    ("travel", "Travel Accessories", "Travel Organiser Pouch Set", 599, 999, "backpack", "", "Grey", "", 18),
    ("home-living", "Home Décor", "Handcrafted Ceramic Vase", 899, 1499, "decor", "", "White", "nf", 12),
    ("home-living", "Home Décor", "Scented Soy Candle Duo", 699, 1199, "decor", "", "Beige", "t", 18),
    ("home-living", "Storage", "Stoneware Bud Vase Set of 3", 1099, 1799, "decor", "", "Beige,White", "", 12),
    ("beauty", "Grooming Accessories", "Cordless Beard Trimmer Kit", 1499, 2499, "grooming", "", "Black", "b", 18),
    ("lifestyle", "Fitness Accessories", "Neoprene Dumbbell Pair 2kg", 999, 1599, "fitness", "", "Pink,Black", "n", 18),
    ("lifestyle", "Fitness Accessories", "Anti-Slip Yoga Mat 6mm", 899, 1499, "fitness", "", "Black,Pink", "t", 12),
]

HL = {"a": ["Breathable, skin-friendly fabric", "True-to-size regular fit", "Machine washable"],
      "w": ["Stretch comfort waistband", "Durable everyday construction", "Easy care"],
      "s": ["Cushioned insole", "Flexible, grippy outsole", "Lightweight build"],
      "": ["Quality-checked before dispatch", "Gift-ready packaging", "Designed for everyday use"]}


def slugify(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


async def main():
    await ensure_indexes()
    for i, (slug, name, desc, grp, subs) in enumerate(CATS):
        await db.categories.update_one({"slug": slug}, {"$setOnInsert": {"slug": slug, "name": name, "description": desc,
                                       "image": U.format(IMG[grp][0]), "subcategories": subs, "sort": i}}, upsert=True)
    sup = await db.suppliers.find_one({"name": "Demo Supplier (replace me)"})
    sup_id = sup["id"] if sup else str(uuid.uuid4())
    if not sup:
        await db.suppliers.insert_one({"id": sup_id, "name": "Demo Supplier (replace me)", "contact_person": "", "email": "", "phone": "",
                                       "address": "", "notes": "Placeholder supplier for demo catalogue.", "active": True,
                                       "created_at": datetime.now(timezone.utc)})
    counters: dict[str, int] = {}
    base = datetime.now(timezone.utc)
    for idx, (cat, sub, name, price, mrp, grp, sk, colors, flags, gst) in enumerate(P):
        slug = slugify(name)
        if await db.products.find_one({"slug": slug}):
            continue
        imgs = IMG[grp]
        k = counters.get(grp, 0); counters[grp] = k + 1
        ordered = [imgs[(k + j) % len(imgs)] for j in range(len(imgs))]
        rnd = random.Random(int(hashlib.md5(slug.encode()).hexdigest()[:8], 16))
        sizes = {"a": APPAREL, "w": WAIST, "s": SHOE}.get(sk, [])
        cols = [{"name": c, "hex": C[c]} for c in colors.split(",") if c]
        doc = {
            "id": str(uuid.uuid4()), "name": name, "slug": slug, "category": cat, "subcategory": sub,
            "brand": rnd.choice(["Tide Studio", "Wave & Co.", "Tide Basics"]),
            "description": f"{name} from the ShopyTide {sub.lower()} edit — a versatile piece designed for everyday style and comfort. "
                           "Pair it with your favourites for an easy, put-together look. (Demo catalogue item — details will be updated with supplier listings.)",
            "highlights": HL[sk], "price": price, "mrp": mrp, "discount_pct": round((1 - price / mrp) * 100),
            "sku": f"ST-{cat[:3].upper()}-{idx + 1:04d}", "images": [U.format(x) for x in ordered[:3]],
            "sizes": sizes, "colors": cols, "stock": rnd.randint(8, 60), "weight_g": rnd.choice([200, 350, 500, 800]),
            "dimensions": "", "shipping_info": "Ships in 1–3 business days. Delivered in 4–8 business days across India.",
            "tags": [cat, sub.lower(), *name.lower().split()[:3]], "seo_title": f"{name} | ShopyTide",
            "seo_description": f"Shop {name} online at ShopyTide. {sub} at ₹{price}. Ride the Wave of Style!",
            "gst_rate": gst, "featured": "f" in flags, "new_arrival": "n" in flags, "best_seller": "b" in flags,
            "trending": "t" in flags, "archived": False, "popularity": rnd.randint(5, 100) + (40 if "b" in flags else 0),
            "rating_avg": 0, "rating_count": 0, "supplier_id": sup_id, "supplier_sku": f"SUP-{idx + 1:05d}",
            "supplier_price": round(price * 0.55), "is_demo": True, "created_at": base - timedelta(hours=idx * (1 if "n" in flags else 30)),
        }
        await db.products.insert_one(doc)
    for c in [{"code": "TIDE10", "description": "10% off on orders above ₹1,499 (max ₹500)", "type": "percent", "value": 10, "min_cart": 1499, "max_discount": 500},
              {"code": "WELCOME200", "description": "Flat ₹200 off on orders above ₹1,999", "type": "fixed", "value": 200, "min_cart": 1999, "max_discount": 0},
              {"code": "FREESHIP", "description": "Free standard shipping", "type": "free_shipping", "value": 0, "min_cart": 0, "max_discount": 0}]:
        await db.coupons.update_one({"code": c["code"]}, {"$setOnInsert": {**c, "usage_limit": 0, "used_count": 0, "expires_at": None,
                                                                           "free_shipping": c["type"] == "free_shipping", "active": True}}, upsert=True)
    await db.settings.update_one({"id": "site"}, {"$setOnInsert": {"id": "site", "offer": {
        "active": True, "eyebrow": "Limited-time offer", "title": "The Season Edit Sale",
        "subtitle": "Use code TIDE10 for 10% off on orders above ₹1,499.", "code": "TIDE10",
        "ends_at": (base + timedelta(days=7)).isoformat(), "link": "/sale"}}}, upsert=True)
    print("products:", await db.products.count_documents({}), "categories:", await db.categories.count_documents({}))


if __name__ == "__main__":
    asyncio.run(main())
