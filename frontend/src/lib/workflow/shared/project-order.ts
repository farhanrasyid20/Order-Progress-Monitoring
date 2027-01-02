import type { Order } from "@/types/order";

/** Keep the API's creation sequence when projects share a creation timestamp. */
export function sortProjectsByCreation<T extends Pick<Order, "createdAt">>(orders: T[]): T[] {
  return [...orders].sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt));
}
