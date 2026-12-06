import { create } from "zustand";
import axios from "axios";
import toast from "react-hot-toast";
import { getApiBaseUrl, isSandboxMode } from "../../apiConfig";

const STORAGE_KEY = "react_showcase_products_v1";
const SEED_PRODUCTS = [
  {
    id: 1,
    name: "Wireless Mechanical Keyboard",
    price: 149.0,
    image: "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=640&q=80",
  },
  {
    id: 2,
    name: "USB-C 4K Studio Hub",
    price: 89.5,
    image: "https://images.unsplash.com/photo-1625723044792-44de16ccb4e9?auto=format&fit=crop&w=640&q=80",
  },
  {
    id: 3,
    name: "Ergonomic Desk Lamp",
    price: 68.0,
    image: "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=640&q=80",
  },
];

function loadSandboxProducts() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (_) {}
  return [...SEED_PRODUCTS];
}

function saveSandboxProducts(items) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch (_) {}
}

export const useProductStore = create((set, get) => ({
  products: [],
  loading: false,
  error: null,
  currentProduct: null,
  sandboxActive: isSandboxMode(),

  formData: {
    name: "",
    price: "",
    image: "",
  },

  setFormData: (formData) => set({ formData }),
  resetForm: () => set({ formData: { name: "", price: "", image: "" } }),

  addProduct: async (e) => {
    e.preventDefault();
    set({ loading: true });
    const { formData } = get();
    const baseUrl = getApiBaseUrl();

    if (!baseUrl) {
      const current = loadSandboxProducts();
      const nextId = current.reduce((m, p) => Math.max(m, Number(p.id) || 0), 0) + 1;
      const item = {
        id: nextId,
        name: formData.name || "Untitled Product",
        price: Number(formData.price) || 0,
        image:
          formData.image ||
          "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=640&q=80",
      };
      const next = [...current, item];
      saveSandboxProducts(next);
      set({ products: next, loading: false, sandboxActive: true });
      get().resetForm();
      toast.success("Product added (Browser Sandbox)");
      document.getElementById("add_product_modal")?.close();
      return;
    }

    try {
      await axios.post(`${baseUrl}/api/products`, formData);
      await get().fetchProducts();
      get().resetForm();
      toast.success("Product added successfully");
      document.getElementById("add_product_modal")?.close();
    } catch (error) {
      toast.error("Something went wrong");
    } finally {
      set({ loading: false });
    }
  },

  fetchProducts: async () => {
    set({ loading: true });
    const baseUrl = getApiBaseUrl();
    if (!baseUrl) {
      const items = loadSandboxProducts();
      saveSandboxProducts(items);
      set({ products: items, error: null, loading: false, sandboxActive: true });
      return;
    }
    try {
      const response = await axios.get(`${baseUrl}/api/products`);
      set({ products: response.data.data, error: null, sandboxActive: false });
    } catch (err) {
      // Fall back cleanly to browser sandbox if live endpoint is unreachable
      const items = loadSandboxProducts();
      set({ products: items, error: null, sandboxActive: true });
    } finally {
      set({ loading: false });
    }
  },

  deleteProduct: async (id) => {
    set({ loading: true });
    const baseUrl = getApiBaseUrl();
    if (!baseUrl || get().sandboxActive) {
      const next = loadSandboxProducts().filter((product) => String(product.id) !== String(id));
      saveSandboxProducts(next);
      set({ products: next, loading: false });
      toast.success("Product deleted (Browser Sandbox)");
      return;
    }
    try {
      await axios.delete(`${baseUrl}/api/products/${id}`);
      set((prev) => ({ products: prev.products.filter((product) => product.id !== id) }));
      toast.success("Product deleted successfully");
    } catch (error) {
      toast.error("Something went wrong");
    } finally {
      set({ loading: false });
    }
  },

  fetchProduct: async (id) => {
    set({ loading: true });
    const baseUrl = getApiBaseUrl();
    if (!baseUrl || get().sandboxActive) {
      const found = loadSandboxProducts().find((p) => String(p.id) === String(id)) || null;
      set({
        currentProduct: found,
        formData: found || { name: "", price: "", image: "" },
        error: found ? null : "Product not found",
        loading: false,
      });
      return;
    }
    try {
      const response = await axios.get(`${baseUrl}/api/products/${id}`);
      set({
        currentProduct: response.data.data,
        formData: response.data.data,
        error: null,
      });
    } catch (error) {
      set({ error: "Something went wrong", currentProduct: null });
    } finally {
      set({ loading: false });
    }
  },

  updateProduct: async (id) => {
    set({ loading: true });
    const { formData } = get();
    const baseUrl = getApiBaseUrl();
    if (!baseUrl || get().sandboxActive) {
      const next = loadSandboxProducts().map((p) =>
        String(p.id) === String(id) ? { ...p, ...formData, price: Number(formData.price) || p.price } : p
      );
      saveSandboxProducts(next);
      const updated = next.find((p) => String(p.id) === String(id)) || null;
      set({ products: next, currentProduct: updated, loading: false });
      toast.success("Product updated (Browser Sandbox)");
      return;
    }
    try {
      const response = await axios.put(`${baseUrl}/api/products/${id}`, formData);
      set({ currentProduct: response.data.data });
      toast.success("Product updated successfully");
    } catch (error) {
      toast.error("Something went wrong");
    } finally {
      set({ loading: false });
    }
  },
}));
