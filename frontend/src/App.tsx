import { Route, Routes } from "react-router-dom";
import ClerkAuthProvider from "@/components/auth/ClerkAuthProvider";
import Layout from "@/components/layout/Shell";
import Home from "@/pages/Home";
import Shop from "@/pages/Shop";
import ProductPage from "@/pages/Product";
import Cart, { Wishlist } from "@/pages/Cart";
import Checkout from "@/pages/Checkout";
import OrderConfirmation, { TrackOrder } from "@/pages/Orders";
import { Contact, Faq, NotFound, Policy, SignInPage, SignUpPage } from "@/pages/Info";
import AccountLayout, { AccountAddresses, AccountOrders, AccountOverview, AccountProfile, AccountReviews, AccountWishlist } from "@/pages/Account";
import AdminLayout, { AdminCategories, AdminContent, AdminCoupons, AdminCustomers, AdminDashboard, AdminOrders, AdminPayments, AdminProducts, AdminRefunds, AdminReports, AdminSettings, AdminShipments, AdminSuppliers } from "@/pages/Admin";
import { ShopProvider } from "@/lib/store";

const LISTING = ["/shop", "/new-arrivals", "/trending", "/best-sellers", "/sale", "/men", "/women", "/accessories", "/jewellery", "/footwear", "/essentials", "/gadgets", "/search"];
const POLICIES = ["/about", "/privacy-policy", "/terms-and-conditions", "/shipping-policy", "/return-refund-policy", "/cancellation-policy", "/payment-policy", "/disclaimer"];

export default function App() {
  return (
    <ShopProvider>
      <ClerkAuthProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<Home />} />
            {LISTING.map((p) => <Route key={p} path={p} element={<Shop />} />)}
            <Route path="/category/:slug" element={<Shop />} />
            <Route path="/product/:slug" element={<ProductPage />} />
            <Route path="/cart" element={<Cart />} />
            <Route path="/wishlist" element={<Wishlist />} />
            <Route path="/checkout" element={<Checkout />} />
            <Route path="/order-confirmation" element={<OrderConfirmation />} />
            <Route path="/track-order" element={<TrackOrder />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/faq" element={<Faq />} />
            {POLICIES.map((p) => <Route key={p} path={p} element={<Policy />} />)}
            <Route path="/sign-in/*" element={<SignInPage />} />
            <Route path="/sign-up/*" element={<SignUpPage />} />
            <Route path="/account" element={<AccountLayout />}>
              <Route index element={<AccountOverview />} />
              <Route path="profile" element={<AccountProfile />} />
              <Route path="orders" element={<AccountOrders />} />
              <Route path="addresses" element={<AccountAddresses />} />
              <Route path="wishlist" element={<AccountWishlist />} />
              <Route path="reviews" element={<AccountReviews />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboard />} />
            <Route path="products" element={<AdminProducts />} />
            <Route path="categories" element={<AdminCategories />} />
            <Route path="orders" element={<AdminOrders />} />
            <Route path="customers" element={<AdminCustomers />} />
            <Route path="payments" element={<AdminPayments />} />
            <Route path="refunds" element={<AdminRefunds />} />
            <Route path="coupons" element={<AdminCoupons />} />
            <Route path="suppliers" element={<AdminSuppliers />} />
            <Route path="shipments" element={<AdminShipments />} />
            <Route path="reports" element={<AdminReports />} />
            <Route path="content" element={<AdminContent />} />
            <Route path="settings" element={<AdminSettings />} />
          </Route>
        </Routes>
      </ClerkAuthProvider>
    </ShopProvider>
  );
}
