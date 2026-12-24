import { useEffect } from "react";
import { Routes, Route, useNavigate } from "react-router-dom";
import Navbar from "./components/navbar/Navbar";
import ScrollToTop from "./components/scroll-to-top/ScrollToTop";
import LoadingScreen from "./components/loading/LoadingScreen";
import { useAllImagesLoaded } from "./hooks/useAllImagesLoaded";
import { useBodyScrollLock } from "./hooks/useBodyScrollLock";
import { setLoginRedirect } from "./lib/api";
import GuestRoute from "./auth/GuestRoute";
import ProtectedRoute from "./auth/ProtectedRoute";
import AdminRoute from "./auth/AdminRoute";
import { CartProvider } from "./cart/CartProvider";
import Home from "./pages/home/Home";
import About from "./pages/about/About";
import Products from "./pages/products/Products";
import ProductDetail from "./pages/product-detail/ProductDetail";
import Blogs from "./pages/blogs/Blogs";
import BlogPost from "./pages/blog-post/BlogPost";
import AdminBlogList from "./pages/admin/blog/AdminBlogList";
import AdminPostEditor from "./pages/admin/blog/AdminPostEditor";
import AdminProductList from "./pages/admin/products/AdminProductList";
import AdminProductEditor from "./pages/admin/products/AdminProductEditor";
import User from "./pages/user/User";
import Cart from "./pages/cart/Cart";
import Login from "./pages/login/Login";
import Register from "./pages/register/Register";
import ForgotPassword from "./pages/forgot-password/ForgotPassword";
import ResetPassword from "./pages/reset-password/ResetPassword";

function App() {
  const isLoaded = useAllImagesLoaded();
  useBodyScrollLock(!isLoaded);
  const navigate = useNavigate();

  // Send expired sessions to /login through the router instead of a reload.
  useEffect(() => {
    setLoginRedirect((url) => navigate(url, { replace: true }));
    return () => setLoginRedirect(null);
  }, [navigate]);

  return (
    <CartProvider>
      <div className="App">
        {!isLoaded && <LoadingScreen />}
        <Navbar />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/about" element={<About />} />
          <Route path="/products" element={<Products />} />
          <Route path="/products/:slug" element={<ProductDetail />} />
          <Route path="/blogs" element={<Blogs />} />
          <Route path="/blogs/:slug" element={<BlogPost />} />
          <Route
            path="/admin/products"
            element={
              <AdminRoute>
                <AdminProductList />
              </AdminRoute>
            }
          />
          <Route
            path="/admin/products/new"
            element={
              <AdminRoute>
                <AdminProductEditor />
              </AdminRoute>
            }
          />
          <Route
            path="/admin/products/:id/edit"
            element={
              <AdminRoute>
                <AdminProductEditor />
              </AdminRoute>
            }
          />
          <Route
            path="/admin/blog"
            element={
              <AdminRoute>
                <AdminBlogList />
              </AdminRoute>
            }
          />
          <Route
            path="/admin/blog/new"
            element={
              <AdminRoute>
                <AdminPostEditor />
              </AdminRoute>
            }
          />
          <Route
            path="/admin/blog/:id/edit"
            element={
              <AdminRoute>
                <AdminPostEditor />
              </AdminRoute>
            }
          />
          <Route
            path="/user"
            element={
              <ProtectedRoute>
                <User />
              </ProtectedRoute>
            }
          />
          <Route path="/cart" element={<Cart />} />
          <Route
            path="/login"
            element={
              <GuestRoute>
                <Login />
              </GuestRoute>
            }
          />
          <Route
            path="/register"
            element={
              <GuestRoute>
                <Register />
              </GuestRoute>
            }
          />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
        </Routes>
        <ScrollToTop />
      </div>
    </CartProvider>
  );
}

export default App;
