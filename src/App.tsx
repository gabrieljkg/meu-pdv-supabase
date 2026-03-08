import React, { useState, useEffect } from 'react';
import { 
  LayoutDashboard, 
  Package, 
  TrendingUp, 
  AlertTriangle, 
  ShoppingCart, 
  Plus, 
  Search,
  Calendar,
  ChevronRight,
  RefreshCw,
  BrainCircuit,
  ArrowUpRight,
  ArrowDownRight,
  DollarSign,
  CreditCard,
  History,
  PieChart,
  Trash2,
  CheckCircle2,
  X,
  Pencil,
  FileText,
  Upload,
  Link,
  FileCode,
  Printer
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Cell,
  LineChart,
  Line,
  AreaChart,
  Area
} from 'recharts';
import { Product, Sale, AIInsight, XMLProduct } from './types';
import { getAIInsights } from './services/geminiService';
import { supabase } from './lib/supabase';

export default function App() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'inventory' | 'pos' | 'reports' | 'ai' | 'xml'>('dashboard');
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [cart, setCart] = useState<{product: Product, quantity: number}[]>([]);
  const [xmlProducts, setXmlProducts] = useState<XMLProduct[]>([]);
  const [isParsingXml, setIsParsingXml] = useState(false);
  const [posSearch, setPosSearch] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [isProcessingSale, setIsProcessingSale] = useState(false);
  const [expiring, setExpiring] = useState<Product[]>([]);
  const [lowStock, setLowStock] = useState<Product[]>([]);
  const [aiInsights, setAiInsights] = useState<AIInsight[]>([]);
  const [loading, setLoading] = useState(true);
  const [productToDelete, setProductToDelete] = useState<number | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [newProduct, setNewProduct] = useState({
    name: '',
    category: '',
    sku: '',
    barcode: '',
    current_stock: 0,
    min_stock: 5,
    price: 0,
    expiry_date: new Date().toISOString().split('T')[0]
  });

  const fetchData = async () => {
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseAnonKey) {
      setError("Configuração pendente: Por favor, adicione as chaves VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY nas variáveis de ambiente (Secrets) para conectar ao seu banco de dados.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      // Fetch Products
      const { data: pData, error: pError } = await supabase
        .from('products')
        .select('*')
        .order('id', { ascending: false });
      
      if (pError) {
        console.error("Products fetch error:", pError);
        if (pError.code === '42P01') {
          setError("Tabela 'products' não encontrada. Certifique-se de criar a tabela no SQL Editor do Supabase.");
        } else if (pError.code === 'PGRST301') {
          setError("Erro de permissão (RLS). Desabilite o RLS ou adicione uma política de acesso público no Supabase.");
        } else {
          setError(`Erro ao carregar produtos: ${pError.message}`);
        }
        setLoading(false);
        return;
      }

      setProducts(pData || []);

      // Fetch Sales (Optional - don't block if it fails)
      try {
        const { data: sData, error: sError } = await supabase
          .from('sales')
          .select('*, products(name)')
          .order('sale_date', { ascending: false });

        if (!sError && sData) {
          const formattedSales = sData.map(s => ({
            ...s,
            product_name: (s as any).products?.name || 'Produto Removido'
          }));
          setSales(formattedSales);
        } else if (sError && sError.code !== '42P01') {
          console.warn("Sales fetch error:", sError);
        }
      } catch (sErr) {
        console.warn("Sales fetch exception:", sErr);
      }

      // Calculate Insights locally from fetched data
      const pDataSafe = pData || [];
      const nextMonth = new Date();
      nextMonth.setMonth(nextMonth.getMonth() + 1);
      const nextMonthStr = nextMonth.toISOString().split('T')[0];

      const expiringProducts = pDataSafe.filter(p => p.expiry_date && p.expiry_date <= nextMonthStr);
      const lowStockProducts = pDataSafe.filter(p => p.current_stock <= p.min_stock);

      setExpiring(expiringProducts);
      setLowStock(lowStockProducts);
    } catch (err) {
      console.error("Supabase General Fetch error:", err);
      setError("Erro de conexão com o Supabase.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (successMessage) {
      const timer = setTimeout(() => setSuccessMessage(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [successMessage]);

  const generateAIInsights = async () => {
    setAiLoading(true);
    try {
      const insights = await getAIInsights(products, sales);
      setAiInsights(insights);
      setActiveTab('ai');
    } catch (err) {
      console.error("AI Error:", err);
    } finally {
      setAiLoading(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseAnonKey) {
      setError("Erro: Chaves do Supabase não configuradas. Verifique as variáveis de ambiente.");
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      // Ensure numeric fields are numbers
      const productData = {
        name: newProduct.name.trim(),
        category: newProduct.category.trim(),
        sku: newProduct.sku.trim().toUpperCase(),
        barcode: newProduct.barcode.trim(),
        current_stock: Number(newProduct.current_stock),
        min_stock: Number(newProduct.min_stock),
        price: Number(newProduct.price),
        expiry_date: newProduct.expiry_date
      };

      if (!productData.name || !productData.sku) {
        throw new Error("Nome e SKU são obrigatórios.");
      }

      if (editingProduct) {
        const { error: updateError } = await supabase
          .from('products')
          .update(productData)
          .eq('id', editingProduct.id);
        
        if (updateError) throw updateError;
        setSuccessMessage("Produto atualizado com sucesso!");
      } else {
        const { error: insertError } = await supabase
          .from('products')
          .insert([productData]);
        
        if (insertError) throw insertError;
        setSuccessMessage("Produto adicionado com sucesso!");
      }

      setIsModalOpen(false);
      setEditingProduct(null);
      setNewProduct({
        name: '',
        category: '',
        sku: '',
        barcode: '',
        current_stock: 0,
        min_stock: 5,
        price: 0,
        expiry_date: new Date().toISOString().split('T')[0]
      });
      await fetchData();
    } catch (err: any) {
      console.error("Supabase Save product error details:", err);
      if (err.code === '23505') {
        setError("Erro: Já existe um produto com este SKU.");
      } else if (err.code === '42P01') {
        setError("Erro: Tabela 'products' não encontrada. Crie-a no SQL Editor do Supabase.");
      } else if (err.code === 'PGRST301') {
        setError("Erro de permissão: RLS está ativado. Desabilite o RLS nas configurações da tabela no Supabase.");
      } else {
        setError(`Erro ao salvar: ${err.message || 'Erro desconhecido'}`);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setNewProduct({
      name: product.name,
      category: product.category,
      sku: product.sku,
      barcode: product.barcode || '',
      current_stock: product.current_stock,
      min_stock: product.min_stock,
      price: product.price,
      expiry_date: product.expiry_date
    });
    setIsModalOpen(true);
  };

  const openAddModal = () => {
    setEditingProduct(null);
    setNewProduct({
      name: '',
      category: '',
      sku: '',
      barcode: '',
      current_stock: 0,
      min_stock: 5,
      price: 0,
      expiry_date: new Date().toISOString().split('T')[0]
    });
    setIsModalOpen(true);
  };

  const handleXmlUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsParsingXml(true);
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const xmlText = event.target?.result as string;
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(xmlText, "text/xml");
        
        // NFe structure: det -> prod
        const details = xmlDoc.getElementsByTagName("det");
        const parsedProducts: XMLProduct[] = [];

        for (let i = 0; i < details.length; i++) {
          const prod = details[i].getElementsByTagName("prod")[0];
          if (prod) {
            const name = prod.getElementsByTagName("xProd")[0]?.textContent || "";
            const sku = prod.getElementsByTagName("cProd")[0]?.textContent || "";
            const quantity = parseFloat(prod.getElementsByTagName("qCom")[0]?.textContent || "0");
            const price = parseFloat(prod.getElementsByTagName("vUnCom")[0]?.textContent || "0");
            
            // Try to match with existing product by SKU
            const matched = products.find(p => p.sku === sku);

            parsedProducts.push({
              name,
              sku,
              quantity,
              price,
              matchedProductId: matched?.id
            });
          }
        }

        if (parsedProducts.length === 0) {
          setError("Nenhum produto encontrado no XML. Verifique se é uma NFe válida.");
        } else {
          setXmlProducts(parsedProducts);
          setSuccessMessage(`${parsedProducts.length} produtos encontrados na nota.`);
        }
      } catch (err) {
        console.error("XML Parse Error:", err);
        setError("Erro ao processar arquivo XML. Verifique se é uma NFe válida.");
      } finally {
        setIsParsingXml(false);
      }
    };
    reader.readAsText(file);
  };

  const syncXmlToStock = async () => {
    setIsSaving(true);
    setError(null);
    try {
      const updates = xmlProducts.filter(p => p.matchedProductId);
      if (updates.length === 0) {
        throw new Error("Nenhum produto vinculado encontrado para atualizar.");
      }

      for (const xmlP of updates) {
        const existingProduct = products.find(p => p.id === xmlP.matchedProductId);
        if (existingProduct) {
          const newStock = existingProduct.current_stock + xmlP.quantity;
          
          const { error: updateError } = await supabase
            .from('products')
            .update({ current_stock: newStock })
            .eq('id', existingProduct.id);
          
          if (updateError) throw updateError;
        }
      }

      setSuccessMessage("Estoque atualizado com sucesso!");
      setXmlProducts([]);
      await fetchData();
    } catch (err: any) {
      console.error("Sync Error:", err);
      setError(`Erro ao sincronizar: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteProduct = async (productId: number) => {
    setIsSaving(true);
    setError(null);
    setSuccessMessage(null);
    
    try {
      // First, delete all sales associated with this product
      const { error: salesDeleteError } = await supabase
        .from('sales')
        .delete()
        .eq('product_id', productId);

      if (salesDeleteError) {
        console.warn("Erro ao excluir vendas vinculadas:", salesDeleteError);
        // We continue anyway, or we could throw. 
        // If the user wants automatic deletion, we should ensure this succeeds or handle it.
      }

      // Then delete the product
      const { error: deleteError } = await supabase
        .from('products')
        .delete()
        .eq('id', productId);

      if (deleteError) throw deleteError;

      setSuccessMessage("Produto e vendas vinculadas excluídos com sucesso!");
      await fetchData();
    } catch (err: any) {
      console.error("Delete Error:", err);
      setError(`Erro ao excluir: ${err.message || 'Erro desconhecido'}`);
    } finally {
      setIsSaving(false);
      setProductToDelete(null);
    }
  };

  const addToCart = (product: Product) => {
    if (product.current_stock <= 0) {
      setError("Produto sem estoque!");
      setTimeout(() => setError(null), 3000);
      return;
    }

    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.current_stock) {
          setError("Quantidade máxima em estoque atingida!");
          setTimeout(() => setError(null), 3000);
          return prev;
        }
        return prev.map(item => 
          item.product.id === product.id 
            ? { ...item, quantity: item.quantity + 1 } 
            : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const removeFromCart = (productId: number) => {
    setCart(prev => prev.filter(item => item.product.id !== productId));
  };

  const updateCartQuantity = (productId: number, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.product.id === productId) {
        const newQty = item.quantity + delta;
        if (newQty <= 0) return item;
        if (newQty > item.product.current_stock) {
          setError("Estoque insuficiente!");
          setTimeout(() => setError(null), 3000);
          return item;
        }
        return { ...item, quantity: newQty };
      }
      return item;
    }));
  };

  const handleCheckout = async () => {
    if (cart.length === 0) {
      setError("Adicione itens ao carrinho primeiro.");
      setTimeout(() => setError(null), 3000);
      return;
    }
    
    setIsProcessingSale(true);
    setError(null);

    try {
      // Process each item
      for (const item of cart) {
        // 1. Double check stock
        const { data: currentProd, error: fetchError } = await supabase
          .from('products')
          .select('current_stock')
          .eq('id', item.product.id)
          .maybeSingle();
        
        if (fetchError) throw fetchError;
        
        if (!currentProd || currentProd.current_stock < item.quantity) {
          throw new Error(`Estoque insuficiente para ${item.product.name}. Disponível: ${currentProd?.current_stock || 0}`);
        }

        // 2. Create Sale Record
        const { error: saleError } = await supabase
          .from('sales')
          .insert([{
            product_id: item.product.id,
            quantity: item.quantity,
            total_price: item.product.price * item.quantity,
            sale_date: new Date().toISOString()
          }]);

        if (saleError) throw saleError;

        // 3. Update Product Stock
        const { error: stockError } = await supabase
          .from('products')
          .update({ current_stock: currentProd.current_stock - item.quantity })
          .eq('id', item.product.id);

        if (stockError) throw stockError;
      }

      setCart([]);
      setSuccessMessage("Venda realizada com sucesso!");
      await fetchData();
    } catch (err: any) {
      console.error("Checkout error details:", err);
      if (err.code === 'PGRST301') {
        setError("Erro de permissão: Row Level Security (RLS) está ativado no Supabase sem políticas. Desabilite o RLS para testar.");
      } else if (err.code === '42P01') {
        setError("Erro: Tabela 'sales' não encontrada no seu Supabase.");
      } else {
        setError(`Erro ao finalizar venda: ${err.message || 'Erro desconhecido'}`);
      }
    } finally {
      setIsProcessingSale(false);
    }
  };

  const cartTotal = cart.reduce((acc, item) => acc + (item.product.price * item.quantity), 0);
  
  const filteredProducts = products.filter(p => 
    p.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    p.sku.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (p.barcode && p.barcode.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const filteredProductsForPOS = products.filter(p => 
    p.name.toLowerCase().includes(posSearch.toLowerCase()) || 
    p.sku.toLowerCase().includes(posSearch.toLowerCase()) ||
    (p.barcode && p.barcode.toLowerCase().includes(posSearch.toLowerCase()))
  );

  const salesByDay = sales.reduce((acc: any[], sale) => {
    const date = new Date(sale.sale_date).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    const existing = acc.find(item => item.date === date);
    if (existing) {
      existing.total += sale.total_price;
    } else {
      acc.push({ date, total: sale.total_price });
    }
    return acc;
  }, []).reverse().slice(-7);

  const salesByCategory = sales.reduce((acc: any[], sale) => {
    const product = products.find(p => p.id === sale.product_id);
    const category = product?.category || 'Outros';
    const existing = acc.find(item => item.name === category);
    if (existing) {
      existing.value += sale.total_price;
    } else {
      acc.push({ name: category, value: sale.total_price });
    }
    return acc;
  }, []);

  const totalStockValue = products.reduce((acc, p) => acc + (p.current_stock * p.price), 0);
  const monthlySales = sales.reduce((acc, s) => acc + s.total_price, 0);

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex text-slate-900 font-sans">
      {/* Success Message Toast */}
      <AnimatePresence>
        {successMessage && (
          <motion.div 
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            className="fixed bottom-8 right-8 z-[100] bg-emerald-600 text-white px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-3 font-bold"
          >
            <div className="w-8 h-8 bg-white/20 rounded-full flex items-center justify-center">
              <Plus size={20} />
            </div>
            {successMessage}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <aside className="w-64 bg-white border-r border-slate-200 flex flex-col sticky top-0 h-screen no-print">
        <div className="p-6 flex items-center gap-3">
          <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-indigo-200">
            <Package size={24} />
          </div>
          <h1 className="font-bold text-xl tracking-tight">StockSense AI</h1>
        </div>

        <nav className="flex-1 px-4 py-4 space-y-1">
          <NavItem 
            active={activeTab === 'dashboard'} 
            onClick={() => setActiveTab('dashboard')}
            icon={<LayoutDashboard size={20} />}
            label="Dashboard"
          />
          <NavItem 
            active={activeTab === 'inventory'} 
            onClick={() => setActiveTab('inventory')}
            icon={<Package size={20} />}
            label="Estoque"
          />
          <NavItem 
            active={activeTab === 'pos'} 
            onClick={() => setActiveTab('pos')}
            icon={<ShoppingCart size={20} />}
            label="Caixa (PDV)"
          />
          <NavItem 
            active={activeTab === 'reports'} 
            onClick={() => setActiveTab('reports')}
            icon={<TrendingUp size={20} />}
            label="Relatórios"
          />
          <NavItem 
            active={activeTab === 'ai'} 
            onClick={() => setActiveTab('ai')}
            icon={<BrainCircuit size={20} />}
            label="IA Insights"
            badge={aiInsights.length > 0 ? aiInsights.length : undefined}
          />
          <NavItem 
            active={activeTab === 'xml'} 
            onClick={() => setActiveTab('xml')}
            icon={<FileCode size={20} />}
            label="Importar XML"
          />
        </nav>

        <div className="p-4 border-t border-slate-100">
          <button 
            onClick={generateAIInsights}
            disabled={aiLoading}
            className="w-full flex items-center justify-center gap-2 bg-indigo-50 text-indigo-600 py-3 rounded-xl font-semibold hover:bg-indigo-100 transition-colors disabled:opacity-50"
          >
            {aiLoading ? <RefreshCw size={18} className="animate-spin" /> : <BrainCircuit size={18} />}
            Prever Demanda
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto print-container">
        <header className="h-20 bg-white border-bottom border-slate-200 flex items-center justify-between px-8 sticky top-0 z-10 no-print">
          <div className="relative w-96">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input 
              type="text" 
              placeholder="Buscar produtos, SKUs, código de barras..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
            />
          </div>
          <div className="flex items-center gap-4">
            <div className="flex flex-col items-end">
              <span className="text-sm font-medium">Gabriel Calid</span>
              <span className="text-xs text-slate-500 uppercase tracking-wider">Administrador</span>
            </div>
            <div className="w-10 h-10 bg-slate-200 rounded-full overflow-hidden">
              <img src="https://picsum.photos/seed/user/100/100" alt="Avatar" referrerPolicy="no-referrer" />
            </div>
          </div>
        </header>

        <div className="p-8 max-w-7xl mx-auto">
          {error && activeTab !== 'pos' && (
            <motion.div 
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              className="mb-8 p-6 bg-rose-50 border border-rose-200 rounded-3xl flex flex-col md:flex-row items-center justify-between gap-4 shadow-sm"
            >
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-rose-100 rounded-2xl flex items-center justify-center text-rose-600 shrink-0">
                  <AlertTriangle size={24} />
                </div>
                <div>
                  <h4 className="font-bold text-rose-900">Problema de Conexão</h4>
                  <p className="text-rose-700 text-sm leading-relaxed">{error}</p>
                </div>
              </div>
              <button 
                onClick={fetchData}
                className="px-6 py-2.5 bg-rose-600 text-white rounded-xl font-bold hover:bg-rose-700 transition-all flex items-center gap-2 shrink-0"
              >
                <RefreshCw size={18} />
                Tentar Novamente
              </button>
            </motion.div>
          )}

          <AnimatePresence mode="wait">
            {activeTab === 'dashboard' && (
              <motion.div 
                key="dashboard"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="space-y-8"
              >
                <div className="flex items-end justify-between">
                  <div>
                    <h2 className="text-3xl font-bold tracking-tight">Visão Geral</h2>
                    <p className="text-slate-500 mt-1">Bem-vindo de volta! Aqui está o status do seu estoque hoje.</p>
                  </div>
                  <div className="flex gap-2">
                    <button className="px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-semibold hover:bg-slate-50 transition-colors flex items-center gap-2">
                      <Calendar size={16} />
                      Últimos 30 dias
                    </button>
                  </div>
                </div>

                {/* Stats Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                  <StatCard 
                    title="Valor em Estoque" 
                    value={`R$ ${totalStockValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`}
                    trend="+12.5%"
                    trendUp={true}
                    icon={<Package className="text-indigo-600" size={24} />}
                  />
                  <StatCard 
                    title="Vendas Mensais" 
                    value={`R$ ${monthlySales.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`}
                    trend="+8.2%"
                    trendUp={true}
                    icon={<TrendingUp className="text-emerald-600" size={24} />}
                  />
                  <StatCard 
                    title="Produtos Baixos" 
                    value={lowStock.length.toString()}
                    trend={lowStock.length > 0 ? "Ação necessária" : "Tudo ok"}
                    trendUp={false}
                    icon={<AlertTriangle className="text-amber-500" size={24} />}
                    alert={lowStock.length > 0}
                  />
                  <StatCard 
                    title="Próximos ao Vencimento" 
                    value={expiring.length.toString()}
                    trend="Próximos 30 dias"
                    trendUp={false}
                    icon={<Calendar className="text-rose-500" size={24} />}
                    alert={expiring.length > 0}
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                  {/* Low Stock Table */}
                  <div className="lg:col-span-2 space-y-8">
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                      <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                        <h3 className="font-bold text-lg">Produtos com Estoque Baixo</h3>
                        <button 
                          onClick={() => setActiveTab('inventory')}
                          className="text-indigo-600 text-sm font-semibold hover:underline"
                        >
                          Ver todos
                        </button>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left">
                          <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider">
                            <tr>
                              <th className="px-6 py-4 font-semibold">Produto</th>
                              <th className="px-6 py-4 font-semibold">Atual</th>
                              <th className="px-6 py-4 font-semibold">Mínimo</th>
                              <th className="px-6 py-4 font-semibold">Status</th>
                              <th className="px-6 py-4 font-semibold"></th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {lowStock.map(p => (
                              <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                                <td className="px-6 py-4 font-medium">{p.name}</td>
                                <td className="px-6 py-4 text-slate-600">{p.current_stock}</td>
                                <td className="px-6 py-4 text-slate-600">{p.min_stock}</td>
                                <td className="px-6 py-4">
                                  <span className="px-2 py-1 bg-amber-100 text-amber-700 text-xs font-bold rounded-full">Crítico</span>
                                </td>
                                <td className="px-6 py-4 text-right">
                                  <div className="flex items-center justify-end gap-2">
                                    <button 
                                      onClick={() => openEditModal(p)}
                                      className="p-2 hover:bg-slate-100 rounded-lg transition-colors text-slate-400 hover:text-indigo-600"
                                      title="Editar Produto"
                                    >
                                      <Pencil size={18} />
                                    </button>
                                    <button 
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setProductToDelete(p.id);
                                      }}
                                      className="p-2 hover:bg-rose-50 rounded-lg transition-colors text-slate-400 hover:text-rose-600"
                                      title="Excluir Produto"
                                    >
                                      <Trash2 size={18} />
                                    </button>
                                    <button 
                                      onClick={() => {
                                        addToCart(p);
                                        setActiveTab('pos');
                                      }}
                                      className="p-2 hover:bg-slate-100 rounded-lg transition-colors text-slate-400 hover:text-indigo-600"
                                      title="Vender"
                                    >
                                      <ShoppingCart size={18} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                            {lowStock.length === 0 && (
                              <tr>
                                <td colSpan={5} className="px-6 py-12 text-center text-slate-400">
                                  Nenhum produto com estoque baixo no momento.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Recent Products */}
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                      <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                        <h3 className="font-bold text-lg">Produtos Adicionados Recentemente</h3>
                        <button 
                          onClick={() => setActiveTab('inventory')}
                          className="text-indigo-600 text-sm font-semibold hover:underline"
                        >
                          Ver inventário completo
                        </button>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left">
                          <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider">
                            <tr>
                              <th className="px-6 py-4 font-semibold">Produto</th>
                              <th className="px-6 py-4 font-semibold">Categoria</th>
                              <th className="px-6 py-4 font-semibold">Preço</th>
                              <th className="px-6 py-4 font-semibold">Estoque</th>
                              <th className="px-6 py-4 font-semibold"></th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {products.slice(0, 5).map(p => (
                              <tr key={p.id} className="hover:bg-slate-50 transition-colors">
                                <td className="px-6 py-4 font-medium">{p.name}</td>
                                <td className="px-6 py-4 text-slate-600 text-sm">{p.category}</td>
                                <td className="px-6 py-4 text-slate-600 text-sm">R$ {p.price.toFixed(2)}</td>
                                <td className="px-6 py-4 text-slate-600 text-sm">{p.current_stock} un.</td>
                                <td className="px-6 py-4 text-right">
                                  <div className="flex items-center justify-end gap-2">
                                    <button 
                                      onClick={() => openEditModal(p)}
                                      className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all"
                                      title="Editar Produto"
                                    >
                                      <Pencil size={18} />
                                    </button>
                                    <button 
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setProductToDelete(p.id);
                                      }}
                                      className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                                      title="Excluir Produto"
                                    >
                                      <Trash2 size={18} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>

                  {/* Expiry Alerts */}
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="p-6 border-b border-slate-100">
                      <h3 className="font-bold text-lg">Alertas de Vencimento</h3>
                    </div>
                    <div className="p-4 space-y-4">
                      {expiring.map(p => (
                        <div key={p.id} className="flex items-start gap-4 p-4 bg-rose-50 rounded-xl border border-rose-100">
                          <div className="w-10 h-10 bg-rose-100 rounded-lg flex items-center justify-center text-rose-600 shrink-0">
                            <AlertTriangle size={20} />
                          </div>
                          <div>
                            <h4 className="font-bold text-rose-900">{p.name}</h4>
                            <p className="text-sm text-rose-700 mt-0.5">Vence em: {new Date(p.expiry_date).toLocaleDateString('pt-BR')}</p>
                            <div className="mt-2 flex gap-2">
                              <button 
                                onClick={() => openEditModal(p)}
                                className="text-xs font-bold text-rose-800 bg-rose-200 px-2 py-1 rounded hover:bg-rose-300 transition-colors"
                              >
                                Editar
                              </button>
                              <button className="text-xs font-bold text-rose-800 bg-rose-200 px-2 py-1 rounded hover:bg-rose-300 transition-colors">Promoção</button>
                              <button 
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setProductToDelete(p.id);
                                }}
                                className="text-xs font-bold text-rose-800 bg-rose-200 px-2 py-1 rounded hover:bg-rose-300 transition-colors"
                              >
                                Descartar
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                      {expiring.length === 0 && (
                        <div className="py-12 text-center text-slate-400">
                          Nenhum produto próximo ao vencimento.
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'inventory' && (
              <motion.div 
                key="inventory"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="space-y-6"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-3xl font-bold tracking-tight">Inventário</h2>
                  <button 
                    onClick={openAddModal}
                    className="bg-indigo-600 text-white px-6 py-2.5 rounded-xl font-bold flex items-center gap-2 hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-200"
                  >
                    <Plus size={20} />
                    Novo Produto
                  </button>
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider">
                        <tr>
                          <th className="px-6 py-4 font-semibold">SKU</th>
                          <th className="px-6 py-4 font-semibold">Produto</th>
                          <th className="px-6 py-4 font-semibold">Categoria</th>
                          <th className="px-6 py-4 font-semibold">Preço</th>
                          <th className="px-6 py-4 font-semibold">Estoque</th>
                          <th className="px-6 py-4 font-semibold">Vencimento</th>
                          <th className="px-6 py-4 font-semibold">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredProducts.map(p => (
                          <tr key={p.id} className="hover:bg-slate-50 transition-colors group">
                            <td className="px-6 py-4 font-mono text-xs text-slate-500">{p.sku}</td>
                            <td className="px-6 py-4 font-bold">{p.name}</td>
                            <td className="px-6 py-4 text-slate-600">{p.category}</td>
                            <td className="px-6 py-4 font-medium">R$ {p.price.toFixed(2)}</td>
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-2">
                                <span className={`w-2 h-2 rounded-full ${p.current_stock <= p.min_stock ? 'bg-rose-500' : 'bg-emerald-500'}`}></span>
                                {p.current_stock} un.
                              </div>
                            </td>
                            <td className="px-6 py-4 text-slate-600">{new Date(p.expiry_date).toLocaleDateString('pt-BR')}</td>
                            <td className="px-6 py-4">
                              <div className="flex items-center gap-2">
                                <button 
                                  onClick={() => openEditModal(p)}
                                  className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all"
                                  title="Editar Produto"
                                >
                                  <Pencil size={18} />
                                </button>
                                <button 
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setProductToDelete(p.id);
                                  }}
                                  className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                                  title="Excluir Produto"
                                >
                                  <Trash2 size={18} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'pos' && (
              <motion.div 
                key="pos"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                className="grid grid-cols-1 lg:grid-cols-3 gap-8 h-[calc(100vh-12rem)]"
              >
                {/* Product Selection */}
                <div className="lg:col-span-2 flex flex-col space-y-6">
                  <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
                    <div className="relative">
                      <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={20} />
                      <input 
                        type="text" 
                        placeholder="Pesquisar produto por nome, SKU ou código de barras..." 
                        value={posSearch}
                        onChange={(e) => setPosSearch(e.target.value)}
                        className="w-full pl-12 pr-4 py-4 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all text-lg"
                      />
                    </div>
                  </div>

                  <div className="flex-1 overflow-y-auto pr-2 grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredProductsForPOS.map(p => (
                      <button 
                        key={p.id}
                        onClick={() => addToCart(p)}
                        disabled={p.current_stock <= 0}
                        className={`p-4 bg-white rounded-2xl border border-slate-200 shadow-sm hover:border-indigo-500 hover:shadow-md transition-all text-left flex flex-col justify-between group ${p.current_stock <= 0 ? 'opacity-50 grayscale cursor-not-allowed' : ''}`}
                      >
                        <div>
                          <div className="flex justify-between items-start mb-2">
                            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">{p.category}</span>
                            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${p.current_stock <= p.min_stock ? 'bg-rose-100 text-rose-600' : 'bg-emerald-100 text-emerald-600'}`}>
                              {p.current_stock} em estoque
                            </span>
                          </div>
                          <h4 className="font-bold text-lg group-hover:text-indigo-600 transition-colors">{p.name}</h4>
                          <p className="text-xs text-slate-400 font-mono mt-1">{p.sku}</p>
                        </div>
                        <div className="mt-4 flex items-center justify-between">
                          <span className="text-xl font-black text-slate-900">R$ {p.price.toFixed(2)}</span>
                          <div className="w-10 h-10 bg-indigo-50 rounded-xl flex items-center justify-center text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-all">
                            <Plus size={20} />
                          </div>
                        </div>
                      </button>
                    ))}
                    {filteredProductsForPOS.length === 0 && (
                      <div className="col-span-full py-20 text-center bg-white rounded-3xl border-2 border-dashed border-slate-200">
                        <p className="text-slate-400">Nenhum produto encontrado.</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Cart / Checkout */}
                <div className="bg-white rounded-3xl border border-slate-200 shadow-xl flex flex-col overflow-hidden">
                  {error && activeTab === 'pos' && (
                    <div className="p-4 bg-rose-50 border-b border-rose-100 text-rose-600 text-xs font-bold flex items-center gap-2">
                      <AlertTriangle size={14} />
                      <span className="flex-1">{error}</span>
                      <button onClick={() => setError(null)} className="p-1 hover:bg-rose-100 rounded">
                        <X size={14} />
                      </button>
                    </div>
                  )}
                  <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white">
                        <ShoppingCart size={20} />
                      </div>
                      <h3 className="font-bold text-xl">Carrinho</h3>
                    </div>
                    <span className="bg-indigo-100 text-indigo-600 px-3 py-1 rounded-full text-xs font-bold">
                      {cart.length} itens
                    </span>
                  </div>

                  <div className="flex-1 overflow-y-auto p-6 space-y-4">
                    {cart.map(item => (
                      <div key={item.product.id} className="flex items-center gap-4 group">
                        <div className="flex-1">
                          <h5 className="font-bold text-sm leading-tight">{item.product.name}</h5>
                          <p className="text-xs text-slate-400 mt-1">R$ {item.product.price.toFixed(2)} / un</p>
                        </div>
                        <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-lg">
                          <button 
                            onClick={() => updateCartQuantity(item.product.id, -1)}
                            className="w-6 h-6 flex items-center justify-center hover:bg-white rounded transition-colors text-slate-600"
                          >
                            -
                          </button>
                          <span className="w-6 text-center text-xs font-bold">{item.quantity}</span>
                          <button 
                            onClick={() => updateCartQuantity(item.product.id, 1)}
                            className="w-6 h-6 flex items-center justify-center hover:bg-white rounded transition-colors text-slate-600"
                          >
                            +
                          </button>
                        </div>
                        <div className="text-right min-w-[80px] flex flex-col items-end gap-1">
                          <p className="font-bold text-sm">R$ {(item.product.price * item.quantity).toFixed(2)}</p>
                          <button 
                            onClick={() => removeFromCart(item.product.id)}
                            className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Remover do Carrinho"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                    {cart.length === 0 && (
                      <div className="h-full flex flex-col items-center justify-center text-center space-y-4 opacity-40">
                        <ShoppingCart size={48} />
                        <p className="font-medium">Seu carrinho está vazio</p>
                      </div>
                    )}
                  </div>

                  <div className="p-6 bg-slate-50 border-t border-slate-100 space-y-4">
                    <div className="space-y-2">
                      <div className="flex justify-between text-slate-500 text-sm">
                        <span>Subtotal</span>
                        <span>R$ {cartTotal.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-slate-900 font-black text-2xl pt-2 border-t border-slate-200">
                        <span>Total</span>
                        <span>R$ {cartTotal.toFixed(2)}</span>
                      </div>
                    </div>

                    <div className="flex gap-3">
                      <button 
                        onClick={() => setCart([])}
                        disabled={cart.length === 0 || isProcessingSale}
                        className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold hover:bg-slate-200 transition-all disabled:opacity-50"
                      >
                        Limpar
                      </button>
                      <button 
                        onClick={handleCheckout}
                        disabled={isProcessingSale}
                        className={`flex-[2] py-4 text-white rounded-2xl font-bold text-lg transition-all shadow-lg flex items-center justify-center gap-3 ${
                          cart.length === 0 
                            ? 'bg-slate-400 cursor-not-allowed opacity-70' 
                            : 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-200'
                        } ${isProcessingSale ? 'grayscale cursor-wait' : ''}`}
                      >
                        {isProcessingSale ? (
                          <RefreshCw className="animate-spin" size={24} />
                        ) : (
                          <CheckCircle2 size={24} />
                        )}
                        {isProcessingSale ? 'Processando...' : 'Finalizar Venda'}
                      </button>
                    </div>
                    {cart.length > 0 && (
                      <p className="text-[10px] text-slate-400 text-center mt-2">
                        Clique para confirmar a venda e atualizar o estoque.
                      </p>
                    )}
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'reports' && (
              <motion.div 
                key="reports"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="space-y-8"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-3xl font-bold tracking-tight">Relatórios Financeiros</h2>
                    <p className="text-slate-500 mt-1">Acompanhe o desempenho das suas vendas e saúde financeira.</p>
                  </div>
                  <div className="flex gap-3 no-print">
                    <button className="px-4 py-2 bg-white border border-slate-200 rounded-xl text-sm font-bold flex items-center gap-2 hover:bg-slate-50 transition-all">
                      <Calendar size={18} />
                      Este Mês
                    </button>
                    <button 
                      onClick={() => window.print()}
                      className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-sm font-bold flex items-center gap-2 hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100"
                    >
                      <Printer size={18} />
                      Imprimir Relatório
                    </button>
                  </div>
                </div>

                <div className="print-only mb-8">
                  <div className="flex items-center gap-4 mb-4">
                    <div className="w-12 h-12 bg-indigo-600 rounded-xl flex items-center justify-center text-white">
                      <Package size={28} />
                    </div>
                    <div>
                      <h1 className="text-2xl font-bold">Relatório StockSense AI</h1>
                      <p className="text-slate-500">Gerado em {new Date().toLocaleString('pt-BR')}</p>
                    </div>
                  </div>
                  <div className="h-px bg-slate-200 w-full mb-8"></div>
                </div>

                {/* Financial Summary */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 print:grid-cols-3">
                  <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm print-card">
                    <div className="w-12 h-12 bg-emerald-50 rounded-2xl flex items-center justify-center text-emerald-600 mb-4">
                      <DollarSign size={24} />
                    </div>
                    <p className="text-slate-500 text-sm font-medium">Receita Total</p>
                    <h3 className="text-3xl font-black mt-1">R$ {monthlySales.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</h3>
                    <div className="mt-4 flex items-center gap-2 text-emerald-600 text-xs font-bold">
                      <ArrowUpRight size={14} />
                      +15% em relação ao mês anterior
                    </div>
                  </div>
                  <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm print-card">
                    <div className="w-12 h-12 bg-indigo-50 rounded-2xl flex items-center justify-center text-indigo-600 mb-4">
                      <ShoppingCart size={24} />
                    </div>
                    <p className="text-slate-500 text-sm font-medium">Total de Vendas</p>
                    <h3 className="text-3xl font-black mt-1">{sales.length}</h3>
                    <div className="mt-4 flex items-center gap-2 text-indigo-600 text-xs font-bold">
                      <TrendingUp size={14} />
                      Média de {(sales.length / 30).toFixed(1)} vendas/dia
                    </div>
                  </div>
                  <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm print-card">
                    <div className="w-12 h-12 bg-amber-50 rounded-2xl flex items-center justify-center text-amber-600 mb-4">
                      <PieChart size={24} />
                    </div>
                    <p className="text-slate-500 text-sm font-medium">Ticket Médio</p>
                    <h3 className="text-3xl font-black mt-1">
                      R$ {sales.length > 0 ? (monthlySales / sales.length).toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : '0,00'}
                    </h3>
                    <div className="mt-4 flex items-center gap-2 text-amber-600 text-xs font-bold">
                      <History size={14} />
                      Baseado em todo o histórico
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                  {/* Sales Chart */}
                  <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm print-card">
                    <h3 className="font-bold text-xl mb-8">Vendas nos Últimos 7 Dias</h3>
                    <div className="h-80 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={salesByDay}>
                          <defs>
                            <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.1}/>
                              <stop offset="95%" stopColor="#4f46e5" stopOpacity={0}/>
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                          <XAxis 
                            dataKey="date" 
                            axisLine={false} 
                            tickLine={false} 
                            tick={{fill: '#94a3b8', fontSize: 12}} 
                            dy={10}
                          />
                          <YAxis 
                            axisLine={false} 
                            tickLine={false} 
                            tick={{fill: '#94a3b8', fontSize: 12}} 
                            tickFormatter={(value) => `R$ ${value}`}
                          />
                          <Tooltip 
                            contentStyle={{borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)'}}
                            formatter={(value: number) => [`R$ ${value.toFixed(2)}`, 'Vendas']}
                          />
                          <Area 
                            type="monotone" 
                            dataKey="total" 
                            stroke="#4f46e5" 
                            strokeWidth={3}
                            fillOpacity={1} 
                            fill="url(#colorTotal)" 
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Sales by Category */}
                  <div className="bg-white p-8 rounded-3xl border border-slate-200 shadow-sm print-card">
                    <h3 className="font-bold text-xl mb-8">Vendas por Categoria</h3>
                    <div className="h-80 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={salesByCategory} layout="vertical">
                          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                          <XAxis type="number" hide />
                          <YAxis 
                            dataKey="name" 
                            type="category" 
                            axisLine={false} 
                            tickLine={false} 
                            tick={{fill: '#64748b', fontSize: 12, fontWeight: 600}}
                            width={100}
                          />
                          <Tooltip 
                            cursor={{fill: '#f8fafc'}}
                            contentStyle={{borderRadius: '16px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)'}}
                            formatter={(value: number) => [`R$ ${value.toFixed(2)}`, 'Total']}
                          />
                          <Bar dataKey="value" radius={[0, 10, 10, 0]} barSize={30}>
                            {salesByCategory.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={['#4f46e5', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'][index % 5]} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                </div>

                {/* Recent Sales Table */}
                <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden print-card">
                  <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                    <h3 className="font-bold text-xl">Histórico de Vendas Recentes</h3>
                    <button className="text-indigo-600 font-bold text-sm hover:underline no-print">Ver tudo</button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider">
                        <tr>
                          <th className="px-6 py-4 font-bold">Data/Hora</th>
                          <th className="px-6 py-4 font-bold">Produto</th>
                          <th className="px-6 py-4 font-bold">Qtd</th>
                          <th className="px-6 py-4 font-bold">Total</th>
                          <th className="px-6 py-4 font-bold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {sales.slice(0, 10).map(sale => (
                          <tr key={sale.id} className="hover:bg-slate-50 transition-colors">
                            <td className="px-6 py-4 text-sm text-slate-500">
                              {new Date(sale.sale_date).toLocaleString('pt-BR')}
                            </td>
                            <td className="px-6 py-4 font-bold">{sale.product_name}</td>
                            <td className="px-6 py-4 text-slate-600">{sale.quantity} un.</td>
                            <td className="px-6 py-4 font-black">R$ {sale.total_price.toFixed(2)}</td>
                            <td className="px-6 py-4">
                              <span className="px-3 py-1 bg-emerald-100 text-emerald-700 text-[10px] font-black uppercase rounded-full">Concluída</span>
                            </td>
                          </tr>
                        ))}
                        {sales.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-6 py-12 text-center text-slate-400">Nenhuma venda registrada ainda.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </motion.div>
            )}

            {activeTab === 'ai' && (
              <motion.div 
                key="ai"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="space-y-8"
              >
                <div className="bg-indigo-600 rounded-3xl p-10 text-white relative overflow-hidden shadow-2xl shadow-indigo-200">
                  <div className="relative z-10 max-w-2xl">
                    <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/20 backdrop-blur-md rounded-full text-xs font-bold uppercase tracking-widest mb-6">
                      <BrainCircuit size={14} />
                      IA StockSense Ativa
                    </div>
                    <h2 className="text-4xl font-bold mb-4 leading-tight">Previsão de Demanda & Sugestões de Compra</h2>
                    <p className="text-indigo-100 text-lg leading-relaxed">
                      Nossa inteligência artificial analisou seu histórico de vendas e níveis de estoque para sugerir as melhores ações para os próximos 30 dias.
                    </p>
                  </div>
                  <div className="absolute top-0 right-0 w-1/2 h-full opacity-10 pointer-events-none">
                    <BrainCircuit size={400} className="translate-x-1/4 -translate-y-1/4" />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {aiInsights.map((insight, idx) => (
                    <motion.div 
                      key={insight.productId}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.1 }}
                      className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm hover:border-indigo-300 transition-all group"
                    >
                      <div className="flex items-start justify-between mb-6">
                        <div>
                          <h3 className="font-bold text-xl">{insight.productName}</h3>
                          <p className="text-slate-500 text-sm">ID: #{insight.productId}</p>
                        </div>
                        <div className="w-12 h-12 bg-indigo-50 rounded-xl flex items-center justify-center text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                          <ShoppingCart size={24} />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-4 mb-6">
                        <div className="bg-slate-50 p-4 rounded-xl">
                          <span className="text-xs text-slate-500 uppercase font-bold tracking-wider block mb-1">Demanda Prevista</span>
                          <div className="flex items-center gap-2">
                            <span className="text-2xl font-bold">{insight.predictedDemand}</span>
                            <span className="text-xs text-slate-400">un / mês</span>
                          </div>
                        </div>
                        <div className="bg-indigo-50 p-4 rounded-xl border border-indigo-100">
                          <span className="text-xs text-indigo-600 uppercase font-bold tracking-wider block mb-1">Sugestão de Compra</span>
                          <div className="flex items-center gap-2">
                            <span className="text-2xl font-bold text-indigo-700">{insight.suggestedRestock}</span>
                            <span className="text-xs text-indigo-400">unidades</span>
                          </div>
                        </div>
                      </div>

                      <div className="p-4 bg-slate-50 rounded-xl mb-6">
                        <p className="text-sm text-slate-600 italic leading-relaxed">
                          "{insight.reason}"
                        </p>
                      </div>

                      <button className="w-full py-3 bg-slate-900 text-white rounded-xl font-bold hover:bg-slate-800 transition-colors flex items-center justify-center gap-2">
                        Aprovar Pedido de Compra
                        <ChevronRight size={18} />
                      </button>
                    </motion.div>
                  ))}
                  {aiInsights.length === 0 && !aiLoading && (
                    <div className="col-span-full py-20 text-center bg-white rounded-3xl border-2 border-dashed border-slate-200">
                      <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center text-slate-400 mx-auto mb-4">
                        <BrainCircuit size={32} />
                      </div>
                      <h3 className="text-xl font-bold text-slate-600">Nenhum insight gerado ainda</h3>
                      <p className="text-slate-400 mt-2">Clique em "Prever Demanda" na barra lateral para começar.</p>
                      <button 
                        onClick={generateAIInsights}
                        className="mt-6 px-8 py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 transition-all"
                      >
                        Gerar Insights Agora
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
            {activeTab === 'xml' && (
              <motion.div 
                key="xml"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="space-y-8"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-3xl font-bold tracking-tight">Importar Nota Fiscal (XML)</h2>
                    <p className="text-slate-500 mt-1">Carregue o arquivo XML da NFe para atualizar seu estoque automaticamente.</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                  <div className="lg:col-span-1 space-y-6">
                    <div className="bg-white p-8 rounded-3xl border-2 border-dashed border-slate-200 flex flex-col items-center text-center">
                      <div className="w-16 h-16 bg-indigo-50 rounded-2xl flex items-center justify-center text-indigo-600 mb-6">
                        <Upload size={32} />
                      </div>
                      <h3 className="text-lg font-bold mb-2">Carregar Arquivo XML</h3>
                      <p className="text-slate-400 text-sm mb-6">Selecione o arquivo .xml da nota fiscal eletrônica</p>
                      
                      <label className="w-full">
                        <input 
                          type="file" 
                          accept=".xml" 
                          onChange={handleXmlUpload}
                          className="hidden"
                        />
                        <div className="w-full py-3 bg-indigo-600 text-white rounded-xl font-bold hover:bg-indigo-700 transition-all cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-indigo-200">
                          {isParsingXml ? <RefreshCw size={20} className="animate-spin" /> : <FileCode size={20} />}
                          Selecionar XML
                        </div>
                      </label>
                    </div>

                    {xmlProducts.length > 0 && (
                      <div className="bg-indigo-900 text-white p-8 rounded-3xl shadow-xl">
                        <h3 className="font-bold text-xl mb-4">Resumo da Nota</h3>
                        <div className="space-y-4">
                          <div className="flex justify-between items-center py-3 border-b border-white/10">
                            <span className="text-indigo-200">Total de Itens</span>
                            <span className="font-bold text-lg">{xmlProducts.length}</span>
                          </div>
                          <div className="flex justify-between items-center py-3 border-b border-white/10">
                            <span className="text-indigo-200">Itens Vinculados</span>
                            <span className="font-bold text-lg text-emerald-400">
                              {xmlProducts.filter(p => p.matchedProductId).length}
                            </span>
                          </div>
                          <div className="flex justify-between items-center py-3">
                            <span className="text-indigo-200">Itens Não Encontrados</span>
                            <span className="font-bold text-lg text-rose-400">
                              {xmlProducts.filter(p => !p.matchedProductId).length}
                            </span>
                          </div>
                        </div>
                        
                        <button 
                          onClick={syncXmlToStock}
                          disabled={isSaving || xmlProducts.filter(p => p.matchedProductId).length === 0}
                          className="w-full mt-8 py-4 bg-emerald-500 text-white rounded-2xl font-bold hover:bg-emerald-600 transition-all shadow-lg shadow-emerald-900/20 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {isSaving ? <RefreshCw size={20} className="animate-spin" /> : <Link size={20} />}
                          Vincular e Atualizar Estoque
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-2">
                    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
                      <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                        <h3 className="font-bold text-lg">Produtos na Nota</h3>
                        {xmlProducts.length > 0 && (
                          <button 
                            onClick={() => setXmlProducts([])}
                            className="text-slate-400 hover:text-rose-600 transition-colors"
                          >
                            Limpar
                          </button>
                        )}
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left">
                          <thead className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider">
                            <tr>
                              <th className="px-6 py-4 font-bold">SKU (Nota)</th>
                              <th className="px-6 py-4 font-bold">Produto</th>
                              <th className="px-6 py-4 font-bold">Qtd</th>
                              <th className="px-6 py-4 font-bold">Status</th>
                              <th className="px-6 py-4 font-bold text-right">Ações</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {xmlProducts.map((p, idx) => (
                              <tr key={idx} className="hover:bg-slate-50 transition-colors">
                                <td className="px-6 py-4 font-mono text-xs text-slate-500">{p.sku}</td>
                                <td className="px-6 py-4">
                                  <div className="font-bold">{p.name}</div>
                                  <div className="text-xs text-slate-400">Preço Unit: R$ {p.price.toFixed(2)}</div>
                                </td>
                                <td className="px-6 py-4 font-bold text-indigo-600">+{p.quantity}</td>
                                <td className="px-6 py-4">
                                  {p.matchedProductId ? (
                                    <div className="flex items-center gap-2 text-emerald-600 text-xs font-bold uppercase">
                                      <CheckCircle2 size={14} />
                                      Vinculado
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-2 text-rose-500 text-xs font-bold uppercase">
                                      <AlertTriangle size={14} />
                                      Não Cadastrado
                                    </div>
                                  )}
                                </td>
                                <td className="px-6 py-4 text-right">
                                  <button 
                                    onClick={() => setXmlProducts(prev => prev.filter((_, i) => i !== idx))}
                                    className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                                    title="Remover da Lista"
                                  >
                                    <Trash2 size={16} />
                                  </button>
                                </td>
                              </tr>
                            ))}
                            {xmlProducts.length === 0 && (
                              <tr>
                                <td colSpan={4} className="px-6 py-20 text-center text-slate-400">
                                  <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4">
                                    <FileText size={32} className="text-slate-200" />
                                  </div>
                                  Nenhum arquivo carregado.
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* New Product Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsModalOpen(false)}
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden"
            >
              <div className="p-8 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-2xl font-bold">{editingProduct ? 'Editar Produto' : 'Adicionar Novo Produto'}</h3>
                <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600 transition-colors">
                  <Plus size={24} className="rotate-45" />
                </button>
              </div>
              <form onSubmit={handleSaveProduct} className="p-8 space-y-6">
                {error && (
                  <motion.div 
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    className="p-4 bg-rose-50 border border-rose-100 rounded-xl text-rose-600 text-sm font-medium flex items-center gap-2"
                  >
                    <AlertTriangle size={18} />
                    {error}
                  </motion.div>
                )}
                <div className="grid grid-cols-2 gap-6">
                  <div className="col-span-2">
                    <label className="block text-sm font-bold text-slate-700 mb-2">Nome do Produto</label>
                    <input 
                      required
                      type="text" 
                      value={newProduct.name}
                      onChange={e => setNewProduct({...newProduct, name: e.target.value})}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all"
                      placeholder="Ex: Arroz Integral"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">Categoria</label>
                    <input 
                      required
                      type="text" 
                      value={newProduct.category}
                      onChange={e => setNewProduct({...newProduct, category: e.target.value})}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all"
                      placeholder="Ex: Grãos"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">SKU</label>
                    <input 
                      required
                      type="text" 
                      value={newProduct.sku}
                      onChange={e => setNewProduct({...newProduct, sku: e.target.value})}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all"
                      placeholder="Ex: ARR-001"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">Código de Barras</label>
                    <input 
                      type="text" 
                      value={newProduct.barcode}
                      onChange={e => setNewProduct({...newProduct, barcode: e.target.value})}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all"
                      placeholder="Ex: 7891234567890"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">{editingProduct ? 'Estoque Atual' : 'Estoque Inicial'}</label>
                    <input 
                      required
                      type="number" 
                      value={newProduct.current_stock}
                      onChange={e => setNewProduct({...newProduct, current_stock: parseInt(e.target.value) || 0})}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">Estoque Mínimo</label>
                    <input 
                      required
                      type="number" 
                      value={newProduct.min_stock}
                      onChange={e => setNewProduct({...newProduct, min_stock: parseInt(e.target.value) || 0})}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">Preço (R$)</label>
                    <input 
                      required
                      type="number" 
                      step="0.01"
                      value={newProduct.price}
                      onChange={e => setNewProduct({...newProduct, price: parseFloat(e.target.value) || 0})}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-2">Data de Vencimento</label>
                    <input 
                      required
                      type="date" 
                      value={newProduct.expiry_date}
                      onChange={e => setNewProduct({...newProduct, expiry_date: e.target.value})}
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all"
                    />
                  </div>
                </div>
                <div className="flex gap-4 pt-4">
                  <button 
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="flex-1 py-4 bg-slate-100 text-slate-600 rounded-2xl font-bold hover:bg-slate-200 transition-all"
                  >
                    Cancelar
                  </button>
                  <button 
                    type="submit"
                    disabled={isSaving}
                    className="flex-[2] py-4 bg-indigo-600 text-white rounded-2xl font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                  >
                    {isSaving ? (
                      <>
                        <RefreshCw className="animate-spin" size={20} />
                        Salvando...
                      </>
                    ) : (
                      <>
                        <Plus size={20} />
                        Salvar Produto
                      </>
                    )}
                  </button>
                </div>
              </form>
              {/* Debug Info for User */}
              <div className="px-8 pb-8">
                <p className="text-[10px] text-slate-400 text-center">
                  Dica: Se o erro persistir, verifique se o RLS está desativado no Supabase.
                </p>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {productToDelete && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="bg-white rounded-3xl p-8 max-w-sm w-full shadow-2xl"
            >
              <div className="w-16 h-16 bg-rose-100 rounded-2xl flex items-center justify-center text-rose-600 mb-6">
                <Trash2 size={32} />
              </div>
              <h3 className="text-xl font-bold text-slate-900 mb-2">Excluir Produto?</h3>
              <p className="text-slate-600 mb-8">Esta ação excluirá o produto e <strong>todas as vendas vinculadas</strong> a ele permanentemente.</p>
              <div className="flex gap-3">
                <button 
                  onClick={() => setProductToDelete(null)}
                  className="flex-1 px-4 py-3 bg-slate-100 text-slate-600 rounded-xl font-bold hover:bg-slate-200 transition-colors"
                >
                  Cancelar
                </button>
                <button 
                  onClick={() => handleDeleteProduct(productToDelete)}
                  disabled={isSaving}
                  className="flex-1 px-4 py-3 bg-rose-600 text-white rounded-xl font-bold hover:bg-rose-700 transition-colors disabled:opacity-50"
                >
                  {isSaving ? 'Excluindo...' : 'Excluir'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function NavItem({ active, onClick, icon, label, badge }: { active: boolean, onClick: () => void, icon: React.ReactNode, label: string, badge?: number }) {
  return (
    <button 
      onClick={onClick}
      className={`w-full flex items-center justify-between px-4 py-3 rounded-xl transition-all group ${active ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-100' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'}`}
    >
      <div className="flex items-center gap-3">
        <span className={`${active ? 'text-white' : 'text-slate-400 group-hover:text-indigo-600'} transition-colors`}>{icon}</span>
        <span className="font-semibold">{label}</span>
      </div>
      {badge && (
        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${active ? 'bg-white text-indigo-600' : 'bg-indigo-100 text-indigo-600'}`}>
          {badge}
        </span>
      )}
    </button>
  );
}

function StatCard({ title, value, trend, trendUp, icon, alert }: { title: string, value: string, trend: string, trendUp: boolean, icon: React.ReactNode, alert?: boolean }) {
  return (
    <div className={`bg-white p-6 rounded-2xl border ${alert ? 'border-rose-200 bg-rose-50/30' : 'border-slate-200'} shadow-sm`}>
      <div className="flex items-center justify-between mb-4">
        <div className="p-2 bg-slate-50 rounded-lg">
          {icon}
        </div>
        <div className={`flex items-center gap-1 text-xs font-bold ${trendUp ? 'text-emerald-600' : 'text-slate-500'}`}>
          {trendUp ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
          {trend}
        </div>
      </div>
      <h4 className="text-slate-500 text-sm font-medium">{title}</h4>
      <p className="text-2xl font-bold mt-1 tracking-tight">{value}</p>
    </div>
  );
}
