"""Default India-focused policy text (markdown-lite). Admin edits override these. Placeholders come from settings.business."""


def default_policy(slug: str, s: dict) -> str:
    b, sh, cod = s["business"], s["shipping"], s["cod"]
    biz = f"{b['legal_name']} (\"ShopyTide\", \"we\", \"us\")"
    contact = f"Email: {b['email']} · Phone: {b['phone']} · Address: {b['address']}"
    texts = {
        "about": f"""## Ride the Wave of Style
ShopyTide is an Indian online shopping destination for fashion, accessories, jewellery, footwear, gadgets and everyday essentials.
We curate products from trusted partners and deliver them across India.

## What we stand for
- A carefully selected catalogue, refreshed regularly.
- Secure payments through established payment gateways, plus Cash on Delivery on eligible orders.
- Honest product information — what you see is what you get.
- Responsive customer support for orders, payments and deliveries.

## How we work
Many of our products are fulfilled directly by our partner suppliers. This lets us offer a wider range while keeping prices fair. Every order is tracked by our team from confirmation to delivery.

## Contact
{contact}""",
        "privacy-policy": f"""## Overview
This Privacy Policy explains how {biz} collects, uses and protects your personal data when you use our website, in line with the Information Technology Act, 2000 and the Digital Personal Data Protection Act, 2023.

## Data we collect
- Account details: name, email address, mobile number.
- Order details: delivery addresses, items purchased, order history.
- Payment information is processed by our payment partners (Razorpay / Paytm). We never store your card, UPI PIN or net-banking credentials.
- Technical data such as device and browser information, and cookies (with your consent for analytics/marketing cookies).

## How we use your data
To process and deliver orders, provide support, prevent fraud, send transactional updates, and — only with your consent — send marketing emails.

## Sharing
We share only what is necessary with payment gateways, logistics partners and fulfilment suppliers to complete your order. We do not sell your personal data.

## Your rights
You may access, correct or request deletion of your data, and withdraw consent at any time by contacting us.

## Grievance Officer
{b['grievance_officer']}

## Contact
{contact}""",
        "terms-and-conditions": f"""## Acceptance
By using this website you agree to these Terms. The website is operated by {biz}.

## Products & pricing
All prices are in Indian Rupees (₹) and inclusive of applicable GST unless stated otherwise. Product images are representative; minor variations in colour may occur. We may correct pricing errors and cancel affected orders with a full refund.

## Orders
An order is confirmed only after successful payment verification or, for Cash on Delivery, after confirmation by us. We may refuse or cancel orders in cases of suspected fraud, stock unavailability or incorrect information.

## Accounts
You are responsible for keeping your account credentials confidential.

## Limitation of liability
To the extent permitted by law, our liability is limited to the value of the order in question.

## Governing law
These Terms are governed by the laws of India. Courts at [city] shall have exclusive jurisdiction.

## Contact
{contact}""",
        "shipping-policy": f"""## Where we ship
We ship across India to serviceable PIN codes. You can check delivery availability on every product page.

## Shipping charges
- Standard shipping: ₹{sh['flat_rate']} — free on orders of ₹{sh['free_threshold']:,} and above (after discounts).
- Express shipping (where available): ₹{sh['express_rate']}.

## Delivery timelines
- Standard: {sh['min_days']}–{sh['max_days']} business days.
- Express: {sh['express_min_days']}–{sh['express_max_days']} business days.
Timelines are estimates and may vary due to location, weather, festivals or courier delays.

## Tracking
Once shipped, you will see the courier name and tracking ID under My Orders and on the Track My Order page.

## Multiple shipments
As some items are fulfilled by different partners, one order may arrive in more than one package.""",
        "return-refund-policy": """## Return window
Eligible items can be returned within 7 days of delivery by raising a request from My Orders.

## Eligibility
Items must be unused, unwashed, with original tags and packaging. Innerwear, beauty & personal care, earrings and items marked non-returnable cannot be returned for hygiene reasons.

## Damaged or wrong items
If you receive a damaged, defective or wrong item, raise a request within 48 hours of delivery with photos. We will arrange a replacement or refund.

## Refunds
- Prepaid orders: refunded to the original payment method within 5–7 business days after the return is approved and received.
- Cash on Delivery orders: refunded to your bank account / UPI ID shared with support.
Shipping and COD fees are non-refundable unless the item was damaged or incorrect.""",
        "cancellation-policy": """## Cancelling an order
You can cancel an order from My Orders (or via Track My Order support) until it has been packed.

## After dispatch
Once an order is packed or shipped, it cannot be cancelled. You may refuse delivery or request a return after delivery as per our Return & Refund Policy.

## Refunds for cancelled orders
Prepaid cancellations are refunded to the original payment method within 5–7 business days.

## Cancellation by ShopyTide
We may cancel orders due to stock unavailability, pricing errors, unserviceable addresses or suspected fraud. Any amount paid will be refunded in full.""",
        "payment-policy": f"""## Accepted payment methods
- Razorpay: UPI, debit/credit cards, net banking and supported wallets.
- Paytm: UPI, Paytm wallet, cards and net banking.
- Cash on Delivery (COD): on eligible orders up to ₹{cod['max_order_value']:,}. A handling fee of ₹{cod['fee']} applies.

## Payment security
Payments are processed by PCI-DSS compliant gateways. ShopyTide never sees or stores your card number, CVV, UPI PIN or banking passwords.

## Payment verification
Every online payment is verified server-side with the payment gateway before an order is confirmed. If money is debited but the order shows as unpaid, it is usually auto-reversed by your bank within 5–7 business days — contact support with your order number.

## Failed payments
If a payment fails, you can retry from the order confirmation page or choose another method.""",
        "disclaimer": f"""## General
The information on this website is provided by {biz} for general shopping purposes.

## Product information
We make every effort to display products accurately. Colours, sizes and appearance may vary slightly from images. Product photos on this website may be representative.

## Demo catalogue notice
Products currently shown may include sample catalogue entries that will be replaced with live supplier listings. Stock levels and availability are confirmed at checkout.

## External links
We are not responsible for the content of external websites linked from ours.""",
    }
    return texts.get(slug, "")
