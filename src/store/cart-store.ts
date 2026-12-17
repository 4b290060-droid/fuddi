"use client";

import { create } from "zustand";
import type { OrderType } from "@prisma/client";

export type CartItem = {
  menuItemId: number;
  name: string;
  price: number;
  quantity: number;
};

type CartState = {
  orderType: OrderType;
  items: CartItem[];
  setOrderType: (type: OrderType) => void;
  addItem: (item: Omit<CartItem, "quantity">) => void;
  increment: (menuItemId: number) => void;
  decrement: (menuItemId: number) => void;
  removeItem: (menuItemId: number) => void;
  clear: () => void;
};

export const useCartStore = create<CartState>((set) => ({
  orderType: "PICKUP",
  items: [],
  setOrderType: (orderType) => set({ orderType }),
  addItem: (item) =>
    set((state) => {
      const existing = state.items.find((i) => i.menuItemId === item.menuItemId);
      if (existing) {
        return {
          items: state.items.map((i) =>
            i.menuItemId === item.menuItemId ? { ...i, quantity: i.quantity + 1 } : i,
          ),
        };
      }
      return { items: [...state.items, { ...item, quantity: 1 }] };
    }),
  increment: (menuItemId) =>
    set((state) => ({
      items: state.items.map((i) =>
        i.menuItemId === menuItemId ? { ...i, quantity: i.quantity + 1 } : i,
      ),
    })),
  decrement: (menuItemId) =>
    set((state) => ({
      items: state.items
        .map((i) => (i.menuItemId === menuItemId ? { ...i, quantity: i.quantity - 1 } : i))
        .filter((i) => i.quantity > 0),
    })),
  removeItem: (menuItemId) =>
    set((state) => ({ items: state.items.filter((i) => i.menuItemId !== menuItemId) })),
  clear: () => set({ items: [] }),
}));

export function getCartSubtotal(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.price * item.quantity, 0);
}

export function getCartCount(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}
