export interface Product {
  id: number;
  name: string;
  price: number;
  description: string;
  imageUrl: string;
}

export interface ApiProductDto {
  id: number;
  title: string;
  price: number;
  description: string;
  thumbnail: string;
}

export interface ProductResponse {
  products: ApiProductDto[];
  total: number;
  skip: number;
  limit: number;
}

export interface User {
  email: string;
  fullName: string;
  password: string;
  isLoggedIn: boolean;
}

export interface CartItem {
  id: number;
  productId: number;
  name: string;
  price: number;
  imageUrl: string;
  quantity: number;
}
