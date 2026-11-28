import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ProductProvider } from './context/ProductContext';
import { ToastProvider } from './context/ToastContext';
import { ChatbotWidget } from './components/ChatbotWidget';
import { LogInScreen } from './screens/LogInScreen';
import { SignUpScreen } from './screens/SignUpScreen';
import { AllProductsScreen } from './screens/AllProductsScreen';
import { ProductDetailScreen } from './screens/ProductDetailScreen';
import { OrderScreen } from './screens/OrderScreen';
import { AdminScreen } from './screens/AdminScreen';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <ProductProvider>
            <Routes>
              <Route path="/" element={<Navigate to="/login" replace />} />
              <Route path="/login" element={<LogInScreen />} />
              <Route path="/signup" element={<SignUpScreen />} />
              <Route
                path="/products"
                element={
                  <ProtectedRoute>
                    <AllProductsScreen />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/product/:productId"
                element={
                  <ProtectedRoute>
                    <ProductDetailScreen />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/order/:productId"
                element={
                  <ProtectedRoute>
                    <OrderScreen />
                  </ProtectedRoute>
                }
              />
              <Route path="/admin" element={<AdminScreen />} />
              <Route path="*" element={<Navigate to="/login" replace />} />
            </Routes>
            <ChatbotWidget />
          </ProductProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;
