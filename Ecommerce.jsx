import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import { 
    getAuth, 
    signInAnonymously, 
    signInWithCustomToken,
    onAuthStateChanged
} from 'firebase/auth';
import { 
    getFirestore, 
    doc, 
    onSnapshot, 
    setDoc, 
    collection,
    getDoc
} from 'firebase/firestore';
import { ShoppingCart, Package, DollarSign, Plus, Minus, X, Loader, AlertTriangle } from 'lucide-react';

// --- Global Variables (Provided by Canvas Environment) ---
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {};
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initial_auth_token : null;
// --- End Global Variables ---

// Mock Product Data
const initialProducts = [
    { id: 'p001', name: 'Artisan Coffee Blend', price: 15.99, image: 'https://placehold.co/400x300/10b981/ffffff?text=Coffee' },
    { id: 'p002', name: 'Organic Honey Jar', price: 12.50, image: 'https://placehold.co/400x300/f59e0b/ffffff?text=Honey' },
    { id: 'p003', name: 'Handmade Soap Bar', price: 7.95, image: 'https://placehold.co/400x300/ef4444/ffffff?text=Soap' },
    { id: 'p004', name: 'Local Olive Oil (L)', price: 29.99, image: 'https://placehold.co/400x300/3b82f6/ffffff?text=Oil' },
];

export default function App() {
    // --- Firebase and Auth State ---
    const [db, setDb] = useState(null);
    const [userId, setUserId] = useState(null);
    const [isAuthReady, setIsAuthReady] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);

    // --- App State ---
    const [cart, setCart] = useState({}); // { productId: quantity, ... }
    const [isCartOpen, setIsCartOpen] = useState(false);
    const [message, setMessage] = useState(null);

    // --- Firebase Initialization and Authentication ---
    useEffect(() => {
        if (Object.keys(firebaseConfig).length === 0) {
            setError('Firebase configuration is missing.');
            setIsLoading(false);
            return;
        }

        try {
            const firebaseApp = initializeApp(firebaseConfig);
            const firestoreDb = getFirestore(firebaseApp);
            const firebaseAuth = getAuth(firebaseApp);
            
            setDb(firestoreDb);

            const authenticate = async () => {
                try {
                    if (initialAuthToken) {
                        const userCredential = await signInWithCustomToken(firebaseAuth, initialAuthToken);
                        setUserId(userCredential.user.uid);
                    } else {
                        const userCredential = await signInAnonymously(firebaseAuth);
                        setUserId(userCredential.user.uid);
                    }
                } catch (e) {
                    setError(`Authentication failed: ${e.message}`);
                    setUserId('guest-' + crypto.randomUUID());
                }
                setIsAuthReady(true);
            };
            authenticate();
        } catch (e) {
            setError(`Failed to initialize Firebase: ${e.message}`);
            setIsLoading(false);
        }
    }, []);

    // --- Firestore Cart Listener (Read) ---
    useEffect(() => {
        if (!isAuthReady || !db || !userId) return;

        // Document path for private cart data: /artifacts/{appId}/users/{userId}/cart/main
        const cartDocPath = `artifacts/${appId}/users/${userId}/cart/main`;
        const cartDocRef = doc(db, cartDocPath);

        setIsLoading(true);

        const unsubscribe = onSnapshot(cartDocRef, (docSnap) => {
            if (docSnap.exists()) {
                const cartData = docSnap.data().items || {};
                // Firestore stores flat objects nicely, safe to use directly
                setCart(cartData);
            } else {
                setCart({}); // Cart document doesn't exist yet
            }
            setIsLoading(false);
        }, (err) => {
            console.error("Firestore cart fetch error:", err);
            setError("Failed to sync cart data.");
            setIsLoading(false);
        });

        return () => unsubscribe();
    }, [db, userId, isAuthReady]);

    // --- Cart Update Handler (Create, Update, Delete) ---
    const updateCartInFirestore = useCallback(async (newCart) => {
        if (!db || !userId) {
            showMessage("Cannot update cart. Database not connected.", true);
            return;
        }
        
        const cartDocPath = `artifacts/${appId}/users/${userId}/cart/main`;
        const cartDocRef = doc(db, cartDocPath);

        try {
            // Firestore requires the entire cart object to be set under the 'items' field
            await setDoc(cartDocRef, { items: newCart }, { merge: true });
            setCart(newCart); // Optimistic update (though onSnapshot handles real state)
        } catch (e) {
            console.error("Error updating cart:", e);
            showMessage("Failed to update cart on the server.", true);
        }
    }, [db, userId]);

    const handleAddToCart = (productId) => {
        const newCart = { ...cart };
        const currentQuantity = newCart[productId] || 0;
        newCart[productId] = currentQuantity + 1;
        updateCartInFirestore(newCart);
        showMessage("Item added to cart!");
    };

    const handleUpdateQuantity = (productId, newQuantity) => {
        const newCart = { ...cart };

        if (newQuantity <= 0) {
            delete newCart[productId]; // Remove item if quantity is zero or less
        } else {
            newCart[productId] = newQuantity;
        }
        updateCartInFirestore(newCart);
    };

    const handleRemoveItem = (productId) => {
        const newCart = { ...cart };
        delete newCart[productId];
        updateCartInFirestore(newCart);
        showMessage("Item removed from cart.");
    };

    // --- UI Helpers ---

    const cartItemCount = useMemo(() => {
        return Object.values(cart).reduce((sum, quantity) => sum + quantity, 0);
    }, [cart]);

    const cartTotal = useMemo(() => {
        let total = 0;
        const productsMap = new Map(initialProducts.map(p => [p.id, p]));
        
        for (const productId in cart) {
            const product = productsMap.get(productId);
            if (product) {
                total += product.price * cart[productId];
            }
        }
        return total.toFixed(2);
    }, [cart]);

    const getCartItems = useMemo(() => {
        const productsMap = new Map(initialProducts.map(p => [p.id, p]));
        return Object.keys(cart)
            .filter(productId => cart[productId] > 0)
            .map(productId => ({
                product: productsMap.get(productId),
                quantity: cart[productId]
            }));
    }, [cart]);

    const showMessage = (text, isError = false) => {
        setMessage({ text, isError });
        setTimeout(() => setMessage(null), 3000);
    };

    // --- Render Logic ---

    if (!isAuthReady || isLoading) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-gray-900 text-white">
                <Loader className="w-8 h-8 animate-spin mr-2" />
                <p>Establishing connection and securing your cart...</p>
            </div>
        );
    }
    
    if (error) {
         return (
            <div className="flex flex-col items-center justify-center min-h-screen bg-red-900 text-red-100 p-8">
                <AlertTriangle className="w-10 h-10 mb-4" />
                <h2 className="text-xl font-bold mb-2">Error Connecting to Store</h2>
                <p className="text-center">{error}</p>
                <p className="text-sm mt-4 text-red-200">User ID: {userId}</p>
            </div>
        );
    }


    const ProductCard = ({ product }) => (
        <div className="bg-gray-800 rounded-xl overflow-hidden shadow-2xl transition transform hover:scale-[1.02] duration-300 flex flex-col">
            <img 
                src={product.image} 
                alt={product.name} 
                className="w-full h-48 object-cover object-center"
                onError={(e) => e.target.src = 'https://placehold.co/400x300/4b5563/ffffff?text=Product'}
            />
            <div className="p-4 flex flex-col flex-grow">
                <h3 className="text-xl font-bold text-white mb-2">{product.name}</h3>
                <p className="text-gray-400 mb-4 flex-grow">High-quality, locally sourced item.</p>
                <div className="flex justify-between items-center mt-auto">
                    <span className="text-2xl font-extrabold text-green-400">${product.price.toFixed(2)}</span>
                    <button
                        onClick={() => handleAddToCart(product.id)}
                        className="flex items-center px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg shadow-md shadow-blue-500/50 transition duration-150"
                    >
                        <Plus className="w-4 h-4 mr-1" /> Add
                    </button>
                </div>
            </div>
        </div>
    );
    
    // --- Main Component Render ---
    return (
        <div className="min-h-screen bg-gray-900 text-white">
            {/* Header / Nav */}
            <header className="sticky top-0 z-40 bg-gray-800 shadow-lg p-4 flex justify-between items-center">
                <h1 className="text-3xl font-extrabold text-blue-400 flex items-center">
                    <Package className="w-6 h-6 mr-2" /> Local Store
                </h1>
                <div className="flex items-center space-x-4">
                    <span className="text-xs text-gray-500 hidden sm:block">
                         User ID: {userId.substring(0, 8)}...
                    </span>
                    <button 
                        onClick={() => setIsCartOpen(true)}
                        className="relative p-3 bg-blue-600 hover:bg-blue-700 rounded-full transition shadow-lg"
                    >
                        <ShoppingCart className="w-6 h-6" />
                        {cartItemCount > 0 && (
                            <span className="absolute -top-1 -right-1 bg-red-600 text-white text-xs font-bold rounded-full h-5 w-5 flex items-center justify-center">
                                {cartItemCount > 9 ? '9+' : cartItemCount}
                            </span>
                        )}
                    </button>
                </div>
            </header>

            {/* Notification/Message Bar */}
            {message && (
                <div 
                    className={`fixed top-16 right-4 z-50 p-3 rounded-lg shadow-xl transition-opacity duration-300 ${message.isError ? 'bg-red-600' : 'bg-green-600'} text-white w-full max-w-sm`}
                >
                    {message.text}
                </div>
            )}

            {/* Main Content: Product Grid */}
            <main className="p-4 sm:p-8">
                <h2 className="text-4xl font-bold text-center mb-10 text-gray-200">Featured Products</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8">
                    {initialProducts.map(product => (
                        <ProductCard key={product.id} product={product} />
                    ))}
                </div>
            </main>

            {/* Shopping Cart Sidebar (Modal) */}
            {isCartOpen && (
                <div className="fixed inset-0 z-50 overflow-hidden">
                    <div className="absolute inset-0 overflow-hidden">
                        {/* Overlay */}
                        <div className="absolute inset-0 bg-gray-900 bg-opacity-75 transition-opacity" onClick={() => setIsCartOpen(false)}></div>
                        
                        {/* Sidebar Panel */}
                        <section className="absolute inset-y-0 right-0 max-w-full flex">
                            <div className="w-screen max-w-md bg-gray-800 shadow-2xl flex flex-col transform transition ease-in-out duration-500 sm:duration-700 translate-x-0">
                                <div className="p-6 border-b border-gray-700 flex justify-between items-center">
                                    <h2 className="text-2xl font-bold text-blue-400 flex items-center">
                                        <ShoppingCart className="w-6 h-6 mr-2" /> Shopping Cart
                                    </h2>
                                    <button 
                                        type="button" 
                                        className="p-2 text-gray-400 hover:text-white rounded-full hover:bg-gray-700 transition"
                                        onClick={() => setIsCartOpen(false)}
                                    >
                                        <X className="w-6 h-6" />
                                    </button>
                                </div>
                                
                                {/* Cart Items List */}
                                <div className="flex-grow overflow-y-auto p-6 space-y-4">
                                    {getCartItems.length === 0 ? (
                                        <p className="text-gray-400 text-center pt-8">Your cart is empty. Start shopping!</p>
                                    ) : (
                                        getCartItems.map(({ product, quantity }) => (
                                            <div key={product.id} className="flex items-center justify-between bg-gray-700 p-3 rounded-lg shadow-md">
                                                <div className="flex items-center space-x-3">
                                                    <img src={product.image} alt={product.name} className="w-12 h-12 rounded object-cover" onError={(e) => e.target.src = 'https://placehold.co/50x50/4b5563/ffffff?text=P'} />
                                                    <div>
                                                        <p className="text-white font-medium">{product.name}</p>
                                                        <p className="text-sm text-gray-400">${product.price.toFixed(2)} each</p>
                                                    </div>
                                                </div>
                                                <div className="flex items-center space-x-2">
                                                    <button 
                                                        onClick={() => handleUpdateQuantity(product.id, quantity - 1)}
                                                        className="p-1 text-gray-300 hover:text-white rounded-full hover:bg-gray-600 transition"
                                                    >
                                                        <Minus className="w-4 h-4" />
                                                    </button>
                                                    <span className="font-bold w-5 text-center">{quantity}</span>
                                                     <button 
                                                        onClick={() => handleUpdateQuantity(product.id, quantity + 1)}
                                                        className="p-1 text-gray-300 hover:text-white rounded-full hover:bg-gray-600 transition"
                                                    >
                                                        <Plus className="w-4 h-4" />
                                                    </button>
                                                    <button
                                                        onClick={() => handleRemoveItem(product.id)}
                                                        className="ml-2 text-red-400 hover:text-red-300 p-1 rounded-full hover:bg-gray-600 transition"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>

                                {/* Cart Summary and Checkout */}
                                <div className="p-6 border-t border-gray-700 space-y-4 bg-gray-800">
                                    <div className="flex justify-between items-center text-xl font-bold">
                                        <span>Total:</span>
                                        <span className="text-green-400 flex items-center">
                                            <DollarSign className="w-5 h-5 mr-1" />{cartTotal}
                                        </span>
                                    </div>
                                    <button 
                                        className="w-full py-3 bg-green-600 hover:bg-green-700 text-white font-bold rounded-lg transition shadow-lg shadow-green-500/50 disabled:opacity-50"
                                        disabled={cartItemCount === 0}
                                        onClick={() => showMessage("Checkout is simulated. Order placed successfully!", false)}
                                    >
                                        Proceed to Checkout ({cartItemCount})
                                    </button>
                                </div>
                            </div>
                        </section>
                    </div>
                </div>
            )}
        </div>
    );
}